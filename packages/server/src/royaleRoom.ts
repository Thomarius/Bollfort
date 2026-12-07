import {
  type AiConfig,
  type Personality,
  type RoyaleConfig,
  type Ruleset,
  type ServerConfig,
  type TerrainConfig,
  type TowerVariant,
  MAX_LEVEL,
  offeredVariants,
} from '@bollfort/config';
import { botName, dealPersonalities, drawnSpecial } from '@bollfort/ai';
import {
  ActionSchema,
  HASH_EVERY_TICKS,
  PROTOCOL_VERSION,
  captureSnapshot,
  type ClientMessage,
  type RoomListing,
  type ServerMessage,
  type Seat as WireSeat,
} from '@bollfort/protocol';
import { Royale, type Board } from '@bollfort/royale';
import { Rng, applyAction, hashMatchState, streamFor, type Action } from '@bollfort/sim';

import type { Connection, RoomEnd, RoomStanding } from './room.js';
import { LocalBots, PooledBots, type BotTransport, type RoyaleBots } from './royaleBots/driver.js';

/**
 * A person at a battle royale's table. Bots have no seat: they are the game's entrants beyond the
 * people, made as it starts.
 */
interface RoyaleSeat {
  /** The lobby's seat, then from the start the player's number in the game. */
  playerId: number;
  name: string;
  connection: Connection | null;
  token: string;
  ready: boolean;
  special: TowerVariant | null;
  browserId: string | null;
  steamId: string | null;
  /** Ticks left before a bot plays a person who dropped, as in a versus match. */
  graceTicks: number;
  /**
   * Out, the player of the game this person spectates (protocol 61): sent that player's board and
   * its commits as though one of its members, no more. Null while in, or before choosing.
   */
  following: number | null;
}

export interface RoyaleRoomOptions {
  code: string;
  ruleset: Ruleset;
  terrain: TerrainConfig;
  server: ServerConfig;
  ai: AiConfig;
  royale: RoyaleConfig;
  seed?: number;
  public?: boolean;
  /**
   * The bots' workers for a game of this many players (BR7): none, or no option, keeps every bot
   * on the room's thread on `royale.planning`'s one budget.
   */
  botWorkers?: (players: number) => BotTransport[];
}

/**
 * A battle royale's room (docs/BATTLE_ROYALE.md §4, BR4): a lobby of people, the table filled with
 * bots at the start, then one game of many boards — every player's own island between battles,
 * battlefields of up to eight for them — run by the coordinator (`Royale`) and broadcast board by
 * board. Each connection is sent only its own board: its snapshot as the player is moved onto it
 * (`board`), then its commits, the same deterministic replay as a versus match's; and to everyone
 * the standings as each round is resolved.
 *
 * Dropped as gameplay does not need it (the user's): recordings, a match's statistics file, pause,
 * a rematch. A versus room is not touched by any of it: this is a class of its own, reached only
 * by a `create` in the `royale` mode.
 */
export class RoyaleRoom {
  readonly code: string;
  private readonly seats: RoyaleSeat[] = [];
  private readonly rng: Rng;
  private hostId = 0;
  private players: number;
  private levels: { min: number; max: number };
  private specials: boolean;
  /**
   * The archnemesis's name, or null (protocol 59): one bot a level above the range's top, as a
   * tournament's (TOURNAMENT §1.2), the range's top kept a level below the last for him.
   */
  private archnemesis: string | null = null;
  private readonly seed: number;
  private idle = 0;
  private over = false;

  private game: Royale | null = null;
  /** The message every page lays its boards out by; `you` set for each connection. */
  private gameMessage: Extract<ServerMessage, { type: 'royale' }> | null = null;
  /** Who thinks for the bots: the room's thread, or its workers. */
  private bots: RoyaleBots | null = null;
  /** Each player's bot: level and personality, the people's too, for a drop. */
  private setups: { level: number; personality: Personality }[] = [];
  private pending: { seat: RoyaleSeat; action: Action }[] = [];
  /** The round each person's page last said it was ready for its battlefield in (protocol 60). */
  private readonly readyFor = new Map<number, number>();
  private accumulatorMs = 0;

  constructor(private readonly options: RoyaleRoomOptions) {
    this.code = options.code;
    this.rng = new Rng(options.seed ?? Math.floor(Math.random() * 0xffffffff));
    this.players = options.royale.room.players;
    this.levels = { ...options.royale.room.levels };
    this.specials = options.ruleset.specials.enabled;
    this.seed = this.rng.nextU32();
  }

  get started(): boolean {
    return this.game !== null;
  }

  get finished(): boolean {
    return this.game?.finished === true;
  }

  /**
   * People still in a game under way, and connected: what a quitting host's app warns of. Those
   * out and spectating are not counted (the user's, 2026-12-07): they lose only their view.
   */
  get playing(): number {
    const game = this.game;
    if (game === null || this.finished || this.over) return 0;
    return this.seats.filter(
      (seat) => seat.connection !== null && game.players[seat.playerId]?.out === null,
    ).length;
  }

  get ended(): boolean {
    return this.over;
  }

  get empty(): boolean {
    return this.seats.every((seat) => seat.connection === null);
  }

  get idleMs(): number {
    return this.idle;
  }

  /** What went wrong with the bots' workers, their boards' bots taken onto the room's thread. */
  get botFailures(): readonly string[] {
    return this.bots?.failures ?? this.failuresKept;
  }

  /** The failures, kept once the bots are let go at the game's end. */
  private failuresKept: readonly string[] = [];

  /** The coordinator, for tests. */
  get royale(): Royale | null {
    return this.game;
  }

  end(why: RoomEnd = 'host_left'): void {
    if (this.over) return;
    this.over = true;
    this.disposeBots();
    const message = why === 'host_left' ? 'the host has left' : 'the server has closed';
    for (const seat of this.seats) {
      const connection = seat.connection;
      if (connection === null) continue;
      seat.connection = null;
      connection.send({ type: 'error', code: why, message });
      connection.close(message);
    }
  }

  /** In Find a game while public, not begun and with room for a person, its host here. */
  listing(): RoomListing | null {
    if (this.options.public === false || this.game !== null) return null;
    if (this.seats.length === 0 || this.seats.length >= this.players) return null;
    const host = this.seats.find((s) => s.playerId === this.hostId) ?? this.seats[0];
    if (host === undefined || host.connection === null) return null;
    return {
      code: this.code,
      host: host.name,
      people: this.seats.length,
      playerCount: this.players,
      teamSize: 1,
      towers: this.specials,
      mutators: [],
      pauses: false,
      tournament: null,
      royale: { levels: { ...this.levels }, archnemesis: this.archnemesis !== null },
    };
  }

  standing(steamId: string): RoomStanding {
    return {
      seated: this.seats.some((s) => s.steamId === steamId),
      started: this.started,
      finished: this.finished,
      round: this.game?.round ?? 0,
      maxRounds: null,
    };
  }

  /** Nobody is removed from a battle royale's room yet: the host's Remove is a versus lobby's. */
  refuses(): boolean {
    return false;
  }

  refreshLobby(): void {
    if (!this.started) this.broadcastLobby();
  }

  // ---------------------------------------------------------------- membership

  join(
    connection: Connection,
    name: string,
    token?: string,
    browserId?: string,
    steamId?: string,
  ): number | null {
    const own =
      (steamId === undefined ? undefined : this.seats.find((s) => s.steamId === steamId)) ??
      (token === undefined ? undefined : this.seats.find((s) => s.token === token));
    if (own !== undefined) {
      const old = own.connection;
      own.connection = connection;
      if (old !== null && old.id !== connection.id) old.close('your seat was taken up again');
      own.graceTicks = 0;
      this.welcome(own);
      if (this.game === null) this.broadcastLobby();
      else this.catchUp(own);
      return own.playerId;
    }
    if (this.game !== null || this.seats.length >= this.players) return null;
    const seat: RoyaleSeat = {
      playerId: this.freeSeat(),
      name,
      connection,
      token: this.rng.nextU32().toString(36) + this.rng.nextU32().toString(36),
      ready: false,
      special: null,
      browserId: browserId ?? null,
      steamId: steamId ?? null,
      graceTicks: 0,
      following: null,
    };
    this.seats.push(seat);
    if (this.seats.length === 1) this.hostId = seat.playerId;
    this.welcome(seat);
    this.broadcastLobby();
    return seat.playerId;
  }

  leave(connection: Connection): void {
    const seat = this.seats.find((s) => s.connection?.id === connection.id);
    if (seat === undefined) return;
    seat.connection = null;
    // Never ended with its host, not even under the Steam build, where a versus room is (`Room`):
    // a host out early, or off to another game, must not end it for everyone else (the test,
    // 2026-12-07). It lives as long as the host's app runs; quitting that asks first
    // (`playingRoyale`).
    if (this.game === null) {
      // The lobby's seat is free at once; the host's passes to whoever sits lowest.
      this.seats.splice(this.seats.indexOf(seat), 1);
      if (seat.playerId === this.hostId && this.seats.length > 0) {
        this.hostId = Math.min(...this.seats.map((s) => s.playerId));
      }
      this.broadcastLobby();
      return;
    }
    // Mid-game: the seat held, and played by its bot once the grace has run out.
    const ms = this.options.server.reconnect.botTakeoverDelayMs;
    seat.graceTicks = Math.ceil((ms * this.options.ruleset.tickRateHz) / 1000);
  }

  private freeSeat(): number {
    let id = 0;
    while (this.seats.some((s) => s.playerId === id)) id++;
    return id;
  }

  handle(connection: Connection, message: ClientMessage): void {
    const seat = this.seats.find((s) => s.connection?.id === connection.id);
    if (seat === undefined) return;
    const host = seat.playerId === this.hostId;
    switch (message.type) {
      case 'ready':
        if (this.game !== null) return;
        seat.ready = message.ready;
        this.broadcastLobby();
        return;
      case 'special':
        if (this.game !== null) return;
        seat.special =
          message.special === null ||
          offeredVariants(this.options.ruleset.specials).includes(message.special)
            ? message.special
            : null;
        this.broadcastLobby();
        return;
      case 'royaleConfigure': {
        if (!host || this.game !== null) return;
        const { minPlayers, maxPlayers } = this.options.royale.room;
        const players = message.players;
        if (
          players !== undefined &&
          players >= Math.max(minPlayers, this.seats.length) &&
          players <= maxPlayers
        ) {
          this.players = players;
        }
        if (message.archnemesis !== undefined) this.archnemesis = message.archnemesis;
        if (message.levels !== undefined && message.levels.min <= message.levels.max) {
          this.levels = { ...message.levels };
        }
        // The archnemesis a level above the range's top, so the top a level below the last.
        const top = this.archnemesis === null ? MAX_LEVEL : MAX_LEVEL - 1;
        this.levels = {
          min: Math.min(this.levels.min, top),
          max: Math.min(this.levels.max, top),
        };
        if (message.specials !== undefined) this.specials = message.specials;
        this.broadcastLobby();
        return;
      }
      case 'start':
        if (!host || this.game !== null) return;
        if (!this.seats.every((s) => s === seat || s.ready)) return;
        this.start();
        return;
      case 'action': {
        if (this.game === null || this.game.finished) return;
        // The seat on the board is filled in at the tick, from where the player is then.
        const action = ActionSchema.parse({ ...message.action, player: 0 });
        this.pending.push({ seat, action });
        return;
      }
      case 'royaleReady':
        if (this.game !== null) this.readyFor.set(seat.playerId, message.round);
        return;
      case 'follow':
        this.follow(seat, message.player);
        return;
      case 'ping':
        connection.send({ type: 'pong', t: message.t, serverTick: this.game?.tick ?? 0 });
        return;
      default:
        // No pause in a battle royale (the user's), and nothing of a versus table's.
        return;
    }
  }

  // ---------------------------------------------------------------------- game

  /** The table filled with bots, and the game begun: everyone on their own island. */
  start(): void {
    if (this.game !== null) return;
    this.seats.sort((a, b) => a.playerId - b.playerId);
    const seed = this.seed;
    const count = Math.max(this.players, this.seats.length);
    const people = this.seats.map((s) => s.name);
    const ruleset: Ruleset = {
      ...this.options.ruleset,
      specials: { ...this.options.ruleset.specials, enabled: this.specials },
    };
    // The people first, in their lobby's order, then the bots; each player's mirroring and
    // battlefields are drawn from the seed whatever their number.
    const isBot = Array.from({ length: count }, (_, id) => id >= this.seats.length);
    const personalities = dealPersonalities(seed, isBot);
    const levelRng = streamFor(seed, 'royale-levels');
    const span = this.levels.max - this.levels.min + 1;
    // The archnemesis, where there is one, is the last bot: a level above the range's top.
    const nemesis = this.archnemesis !== null && count > this.seats.length ? count - 1 : null;
    this.setups = isBot.map((_, id) => ({
      // A person's level is their cover's, should they drop: the top of the host's range.
      level:
        id === nemesis
          ? Math.min(MAX_LEVEL, this.levels.max + 1)
          : id < this.seats.length
            ? this.levels.max
            : this.levels.min + levelRng.nextInt(span),
      personality: personalities[id] as Personality,
    }));
    const entrants = isBot.map((bot, id) => {
      const seat = this.seats[id];
      return {
        name:
          id === nemesis
            ? (this.archnemesis as string)
            : (seat?.name ?? botName(seed, id - this.seats.length, this.options.ai.names, people)),
        isBot: bot,
        special: !ruleset.specials.enabled
          ? null
          : seat !== undefined
            ? seat.special
            : drawnSpecial(seed, id, ruleset.specials),
      };
    });
    const hostAt = this.seats.findIndex((s) => s.playerId === this.hostId);
    this.seats.forEach((seat, id) => {
      seat.playerId = id;
    });
    this.hostId = Math.max(0, hostAt);

    const game = new Royale({
      seed,
      ruleset,
      terrainConfig: this.options.terrain,
      royale: this.options.royale,
      entrants,
      mayRegroup: (round, waitedTicks) => this.mayRegroup(round, waitedTicks),
    });
    this.game = game;
    this.gameMessage = {
      type: 'royale',
      seed,
      royale: this.options.royale,
      players: entrants.map((e) => ({ name: e.name, isBot: e.isBot })),
      you: 0,
      nemesis,
    };
    this.bots = this.makeBots(game, this.gameMessage);

    this.broadcastLobby();
    for (const seat of this.seats) {
      this.welcome(seat);
      this.catchUp(seat);
    }
  }

  /**
   * Whether the next battlefields may be formed (BR7): every person still in, whose page plays
   * their seat, has said it is ready for this round's battle — or the wait has run out.
   */
  private mayRegroup(round: number, waitedTicks: number): boolean {
    const { readyWaitMs } = this.options.royale.battle;
    const most = Math.ceil((readyWaitMs * this.options.ruleset.tickRateHz) / 1000);
    if (waitedTicks >= most) return true;
    const game = this.game;
    return this.seats.every(
      (seat) =>
        game?.players[seat.playerId]?.out !== null ||
        this.botPlays(seat.playerId) ||
        (this.readyFor.get(seat.playerId) ?? -1) >= round,
    );
  }

  /** A board's bots, every seat's (a bot covers a person who drops), and who thinks for them. */
  private makeBots(game: Royale, message: Extract<ServerMessage, { type: 'royale' }>): RoyaleBots {
    const botsGame = { seed: this.seed, ai: this.options.ai, setups: this.setups };
    const budget = this.options.royale.planning;
    const transports = this.options.botWorkers?.(game.players.length) ?? [];
    if (transports.length > 0) {
      return new PooledBots(game, {
        gameMessage: message,
        botsGame,
        budget: { worker: budget, room: budget },
        transports,
        botPlayed: this.botPlayed(),
        waits: this.options.royale.workers,
        log: (line) => console.warn(`room ${this.code}: ${line}`),
      });
    }
    const bots = new LocalBots(botsGame, budget, this.botPlayed());
    for (const board of game.boards) bots.hold(board);
    return bots;
  }

  /** The players bots play on the coming tick. */
  private botPlayed(): Set<number> {
    const played = new Set<number>();
    const count = this.game?.players.length ?? 0;
    for (let id = 0; id < count; id++) if (this.botPlays(id)) played.add(id);
    return played;
  }

  /** Who plays a game's player: their person while here, or within the grace; else their bot. */
  private botPlays(id: number): boolean {
    const seat = this.seats[id];
    return seat === undefined || (seat.connection === null && seat.graceTicks === 0);
  }

  update(elapsedMs: number): void {
    if (this.empty) this.idle += elapsedMs;
    else this.idle = 0;
    const game = this.game;
    if (this.over || game === null || game.finished) return;
    const tickMs = 1000 / this.options.ruleset.tickRateHz;
    // At most a second owed: a room held up by its bots' workers catches up, but not for ever.
    this.accumulatorMs = Math.min(this.accumulatorMs + elapsedMs, 1000);
    while (this.accumulatorMs >= tickMs && !game.finished) {
      // A tick waits for its bots' actions from the workers, the time owed kept for it.
      if (this.bots?.ready() === false) break;
      this.accumulatorMs -= tickMs;
      this.tick(game);
    }
    if (game.finished) this.disposeBots();
  }

  /** Let go by the server, abandoned: its bots' workers ended, as an ended room's are. */
  release(): void {
    this.disposeBots();
  }

  private disposeBots(): void {
    if (this.bots !== null) this.failuresKept = [...this.bots.failures];
    this.bots?.dispose();
    this.bots = null;
  }

  private tick(game: Royale): void {
    const bots = this.bots as RoyaleBots;
    // The bots first, as they were told whom they play on this tick; then the people.
    const applied = bots.take(game);
    const people = new Map<number, Action[]>();
    for (const { seat, action } of this.pending) {
      const where = game.seatOf(seat.playerId);
      if (where === null || seat.connection === null) continue;
      const own = { ...action, player: where.seat };
      const rejection = applyAction(where.board.state, own);
      if (rejection === null) {
        const id = where.board.id;
        people.set(id, [...(people.get(id) ?? []), own]);
      } else seat.connection.send({ type: 'rejected', action: own, reason: rejection });
    }
    this.pending = [];

    const boards = [...game.boards];
    const tick = game.tick;
    const result = game.step();
    for (const board of boards) {
      const commit: ServerMessage = {
        type: 'commit',
        tick,
        actions: [...(applied.get(board.id) ?? []), ...(people.get(board.id) ?? [])],
      };
      if (tick % HASH_EVERY_TICKS === 0) commit.hash = hashMatchState(board.state);
      this.sendTo(board.members, commit);
    }
    for (const board of result.added) this.sendTo(board.members, this.boardMessage(board));
    // The grace counted down here rather than as the next tick begins, for whom the bots play on
    // it to be fixed now, the workers thinking on it before it comes.
    for (const seat of this.seats) {
      if (seat.connection === null && seat.graceTicks > 0) seat.graceTicks--;
    }
    bots.stepped(game, people, result, this.botPlayed());
    if (result.resolved !== null || game.finished) this.broadcast(this.standings());
  }

  /**
   * A person who is out spectating a player still in (BATTLE_ROYALE §8, protocol 61): sent that
   * player's board as it stands at once, then its commits with its members. Nobody else is sent
   * anything, so a spectator's choosing never touches the game. Refused while still in.
   */
  private follow(seat: RoyaleSeat, player: number): void {
    const game = this.game;
    if (game === null || game.finished || seat.connection === null) return;
    if (game.players[seat.playerId]?.out === null) return;
    if (game.players[player]?.out !== null) return;
    seat.following = player;
    const where = game.seatOf(player);
    if (where !== null) seat.connection.send(this.boardMessage(where.board));
  }

  // ------------------------------------------------------------------ plumbing

  private boardMessage(board: Board): ServerMessage {
    return {
      type: 'board',
      board: board.id,
      kind: board.kind,
      members: [...board.members],
      snapshot: captureSnapshot(board.state),
    };
  }

  private standings(): ServerMessage {
    const game = this.game as Royale;
    return {
      type: 'standings',
      round: game.round,
      players: game.players.map((p) => ({
        score: p.score,
        lastPoints: p.lastPoints,
        out: p.out === null ? null : { ...p.out },
        place: p.place,
      })),
      winner: game.winner,
      next: game.nextBattlefields?.map((g) => [...g]) ?? null,
    };
  }

  /** A person joining the game or coming back to it: the game, where it stands, their board. */
  private catchUp(seat: RoyaleSeat): void {
    const game = this.game;
    const connection = seat.connection;
    if (game === null || connection === null || this.gameMessage === null) return;
    connection.send({ ...this.gameMessage, you: seat.playerId });
    connection.send(this.standings());
    // Out and spectating, the board of the player followed.
    const where = game.seatOf(seat.following ?? seat.playerId);
    if (where !== null) connection.send(this.boardMessage(where.board));
  }

  private welcome(seat: RoyaleSeat): void {
    seat.connection?.send({
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      code: this.code,
      playerId: seat.playerId,
      token: seat.token,
      hostId: this.hostId,
    });
  }

  private wireSeats(): WireSeat[] {
    return this.seats.map((seat) => ({
      playerId: seat.playerId,
      name: seat.name,
      isBot: false,
      connected: seat.connection !== null,
      ready: seat.ready,
      special: seat.special,
      steamId: seat.steamId,
    }));
  }

  private broadcastLobby(): void {
    const { minPlayers, maxPlayers } = this.options.royale.room;
    this.broadcast({
      type: 'royaleRoom',
      code: this.code,
      seats: this.wireSeats(),
      players: Math.max(this.players, this.seats.length),
      levels: { ...this.levels },
      specials: this.specials,
      archnemesis: this.archnemesis,
      playerLimits: { min: minPlayers, max: maxPlayers },
      hostId: this.hostId,
      started: this.started,
    });
  }

  /**
   * One message to the people among these players, and to whoever spectates one of them: encoded
   * once, however many (`Gateway`). A player is on one board, so a spectator is sent one board's.
   */
  private sendTo(players: readonly number[], message: ServerMessage): void {
    for (const id of players) this.seats[id]?.connection?.send(message);
    for (const seat of this.seats) {
      if (seat.following !== null && players.includes(seat.following)) {
        seat.connection?.send(message);
      }
    }
  }

  private broadcast(message: ServerMessage): void {
    for (const seat of this.seats) seat.connection?.send(message);
  }
}
