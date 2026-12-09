import {
  type AiConfig,
  type BotTower,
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
  PlayerActionSchema,
  HASH_EVERY_TICKS,
  PROTOCOL_VERSION,
  captureSnapshot,
  type ClientMessage,
  type RoomListing,
  type RoyaleProgress,
  type RoyaleRoomSave,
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
  /**
   * In duos, the lobby's team this person sits in (protocol 62): 0 to half the players less one,
   * the people's teams numbered from 0 in order (`compactTeams`). 0 in Solo, never read.
   */
  team: number;
  /**
   * In duos, the bot partner this person brings while alone (protocol 63): its name, or null for
   * one drawn as any bot's, and its tower — `drawn` from the seed until chosen, null for none.
   */
  partner: { name: string | null; tower: BotTower };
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
  /** Teams of two (BATTLE_ROYALE §8), chosen as the room is made and fixed for its life. */
  duos?: boolean;
  /**
   * The bots' workers for a game of this many players (BR7): none, or no option, keeps every bot
   * on the room's thread on `royale.planning`'s one budget.
   */
  botWorkers?: (players: number) => BotTransport[];
  /**
   * The room handed over to a successor's app as its host goes out (BATTLE_ROYALE §11, BRH3): the
   * Steam build's, where every person's app runs a server a page may reach by Steam ID. Off, the
   * room stays with its host to the end, as before.
   */
  handsOver?: boolean;
  /**
   * The most players its host may set, where a player's own machine hosts it (`hostPlayerLimit`,
   * 2026-12-09): below the config's `maxPlayers` where its cores carry fewer bots at full
   * strength. The config's alone elsewhere.
   */
  maxPlayers?: number;
  /**
   * Where the hand-over's steps are told (the Steam build's start.log): the bench and a session's
   * log read them, since nothing on a page shows a hand-over not made (BRH5, 2026-12-09).
   */
  log?: (message: string) => void;
}

/**
 * Where a hand-over stands (BATTLE_ROYALE §11.5): `due` from the resolution that leaves the host
 * out until the next tick has applied its releases, `offered` frozen while the successor's app
 * takes the save, `moved` once it runs the game — the room then only points latecomers to it.
 */
type Handover =
  | { phase: 'due'; successor: RoyaleSeat }
  | { phase: 'offered'; successor: RoyaleSeat; waitedMs: number }
  | { phase: 'moved'; host: string };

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
  /** Teams of two (BATTLE_ROYALE §8). */
  readonly duos: boolean;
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
  private seed: number;
  private idle = 0;
  private handover: Handover | null = null;
  /**
   * A room made from a save, before its clock starts (§11.5 step 5): the people still in who were
   * connected as the old room froze, by player, waited for up to `royale.handover.resumeWaitMs`.
   */
  private resuming: { awaited: number[]; waitedMs: number } | null = null;
  private over = false;

  private game: Royale | null = null;
  /** The message every page lays its boards out by; `you` set for each connection. */
  private gameMessage: Extract<ServerMessage, { type: 'royale' }> | null = null;
  /** Who thinks for the bots: the room's thread, or its workers. */
  private bots: RoyaleBots | null = null;
  /** Each player's bot: level and personality, the people's too, for a drop. */
  private setups: { level: number; personality: Personality }[] = [];
  private pending: { seat: RoyaleSeat; action: Action }[] = [];
  /**
   * The coordinator's own actions from the last step (the standings' releases, §9.3), applied on
   * the next tick after the bots' and sent in its commits as any action.
   */
  private own: ReadonlyMap<number, readonly Action[]> = new Map();
  /** The round each person's page last said it was ready for its battlefield in (protocol 60). */
  private readonly readyFor = new Map<number, number>();
  private accumulatorMs = 0;

  constructor(private readonly options: RoyaleRoomOptions) {
    this.code = options.code;
    this.duos = options.duos === true;
    this.rng = new Rng(options.seed ?? Math.floor(Math.random() * 0xffffffff));
    // Within what this machine may host, then in duos whole teams: an odd count rounded up.
    this.players = Math.min(options.royale.room.players, this.playerLimits.max);
    if (this.duos)
      this.players = Math.max(this.playerLimits.min, this.players + (this.players % 2));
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
   * out and spectating are not counted (the user's, 2026-12-07): they lose only their view. Nor is
   * the host, the person at the app being quit: a host left alone in their own game is not warned
   * that one person still plays in it (the users' test, 2026-12-09).
   */
  get playing(): number {
    const game = this.game;
    if (game === null || this.finished || this.over || this.moved) return 0;
    return this.seats.filter(
      (seat) =>
        seat.playerId !== this.hostId &&
        seat.connection !== null &&
        game.players[seat.playerId]?.out === null,
    ).length;
  }

  /** The game's round and players still in, bots too, for its host's menu (BRH1). */
  get progress(): RoyaleProgress {
    const game = this.game;
    if (game === null || this.finished || this.over || this.moved)
      return { running: false, round: 0, stillIn: 0 };
    return {
      running: true,
      round: game.round,
      stillIn: game.players.filter((p) => p.out === null).length,
    };
  }

  get ended(): boolean {
    return this.over;
  }

  /**
   * Handed over to a successor's app (§11.5): nothing runs here any more, and anyone joining is
   * told where the game went. Not ended, so that the server keeps it for them until it is retired.
   */
  get moved(): boolean {
    return this.handover?.phase === 'moved';
  }

  /** The host's player: after a hand-over, the successor's. */
  get host(): number {
    return this.hostId;
  }

  /** Frozen, the save offered to a successor's app and its answer awaited (§11.5). */
  get offering(): boolean {
    return this.handover?.phase === 'offered';
  }

  /** Made from a save and waiting for its people before starting its clock (§11.5). */
  get awaitingPeople(): boolean {
    return this.resuming !== null;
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
      teamSize: this.duos ? 2 : 1,
      towers: this.specials,
      mutators: [],
      pauses: false,
      tournament: null,
      royale: {
        levels: { ...this.levels },
        archnemesis: this.archnemesis !== null,
        duos: this.duos,
      },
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
    if (this.handover?.phase === 'moved') {
      // The game runs on elsewhere: one of its people is pointed there, nobody else let in.
      if (own === undefined) return null;
      connection.send({ type: 'royaleMoved', code: this.code, host: this.handover.host });
      return own.playerId;
    }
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
      team: this.duos ? this.teamFor() : 0,
      partner: { name: null, tower: 'drawn' },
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
    // The successor gone while its app takes the save: the room resumes as it was.
    if (this.handover?.phase === 'offered' && this.handover.successor === seat) this.resumeOwn();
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
      this.compactTeams();
      this.broadcastLobby();
      return;
    }
    // Mid-game: the seat held, and played by its bot once the grace has run out.
    seat.graceTicks = this.graceTicks();
  }

  private freeSeat(): number {
    let id = 0;
    while (this.seats.some((s) => s.playerId === id)) id++;
    return id;
  }

  /** The players a host may set: whole teams in duos, four at the least. */
  private get playerLimits(): { min: number; max: number } {
    const { minPlayers } = this.options.royale.room;
    const maxPlayers = Math.min(
      this.options.royale.room.maxPlayers,
      this.options.maxPlayers ?? Infinity,
    );
    if (!this.duos) return { min: minPlayers, max: maxPlayers };
    return { min: Math.max(4, minPlayers + (minPlayers % 2)), max: maxPlayers - (maxPlayers % 2) };
  }

  /** People in each lobby team, by team. */
  private teamCounts(except?: RoyaleSeat): number[] {
    const counts = new Array<number>(Math.floor(this.players / 2)).fill(0);
    for (const seat of this.seats) {
      if (seat !== except) counts[seat.team] = (counts[seat.team] ?? 0) + 1;
    }
    return counts;
  }

  /**
   * A newcomer's team in duos: one of their own while a team is free of people, else beside the
   * first person alone. A seat is free whenever the people are fewer than the players.
   */
  private teamFor(except?: RoyaleSeat): number {
    const counts = this.teamCounts(except);
    const empty = counts.indexOf(0);
    return empty >= 0 ? empty : counts.findIndex((n) => n < 2);
  }

  /**
   * The people's teams numbered from 0 in order, so that they stay below half the players
   * whatever the host sets, and a team left empty leaves no gap.
   */
  private compactTeams(): void {
    if (!this.duos) return;
    const used = [...new Set(this.seats.map((s) => s.team))].sort((a, b) => a - b);
    for (const seat of this.seats) seat.team = used.indexOf(seat.team);
  }

  /** A person's choice of team in duos: one with a place free, or null for one of their own. */
  private chooseTeam(seat: RoyaleSeat, team: number | null): void {
    const counts = this.teamCounts(seat);
    if (team === null) {
      // Alone already, nothing to do; else the first team free of people.
      if (counts[seat.team] === 0) return;
      const empty = counts.indexOf(0);
      if (empty < 0) return;
      seat.team = empty;
    } else {
      if (team >= counts.length || (counts[team] as number) >= 2) return;
      seat.team = team;
    }
    this.compactTeams();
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
      case 'royalePartner':
        if (!this.duos || this.game !== null) return;
        seat.partner = {
          name: message.name,
          // A tower the table does not offer is left to the draw.
          tower:
            message.tower === null ||
            message.tower === 'drawn' ||
            offeredVariants(this.options.ruleset.specials).includes(message.tower)
              ? message.tower
              : 'drawn',
        };
        this.broadcastLobby();
        return;
      case 'royaleTeam':
        if (!this.duos || this.game !== null) return;
        this.chooseTeam(seat, message.team);
        this.broadcastLobby();
        return;
      case 'royaleConfigure': {
        if (!host || this.game !== null) return;
        const { min, max } = this.playerLimits;
        const players = message.players;
        // In duos whole teams, and room for every people's team.
        const teams = new Set(this.seats.map((s) => s.team)).size;
        if (
          players !== undefined &&
          players >= Math.max(min, this.seats.length, this.duos ? 2 * teams : 0) &&
          players <= max &&
          (!this.duos || players % 2 === 0)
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
        const action = PlayerActionSchema.parse({ ...message.action, player: 0 });
        this.pending.push({ seat, action });
        return;
      }
      case 'royaleReady':
        if (this.game !== null) this.readyFor.set(seat.playerId, message.round);
        return;
      case 'follow':
        this.follow(seat, message.player);
        return;
      case 'handoverReady':
        if (this.handover?.phase !== 'offered' || this.handover.successor !== seat) return;
        if (message.ok) this.move(this.handover.successor);
        else {
          this.say(`${this.code}: refused by the successor's app, resumed`);
          this.resumeOwn();
        }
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
    // Duos (§8.1): each team's label. A person alone is given the next bot, at the range's top;
    // the bots left pair off in order, the archnemesis with the one before him, at the top too.
    const lone = this.duos ? this.loneSeats().length : 0;
    // The archnemesis, where there is one, is the last bot: a level above the range's top. In
    // duos only where a team of bots is left for him and his partner.
    const nemesis =
      this.archnemesis !== null && count > this.seats.length + lone + (this.duos ? 1 : 0)
        ? count - 1
        : null;
    const teams = this.duos ? this.dealTeams(count) : null;
    const top = new Set<number>();
    for (let i = 0; i < lone; i++) top.add(this.seats.length + i);
    if (teams !== null && nemesis !== null) top.add(nemesis - 1);
    this.setups = isBot.map((_, id) => ({
      // A person's level is their cover's, should they drop: the top of the host's range.
      level:
        id === nemesis
          ? Math.min(MAX_LEVEL, this.levels.max + 1)
          : id < this.seats.length || top.has(id)
            ? this.levels.max
            : this.levels.min + levelRng.nextInt(span),
      personality: personalities[id] as Personality,
    }));
    // In duos, the bot each person alone brings: named and its tower chosen by them (protocol 63).
    const lonePartners = this.duos ? this.loneSeats().map((s) => s.partner) : [];
    const entrants = isBot.map((bot, id) => {
      const seat = this.seats[id];
      const partner = lonePartners[id - this.seats.length];
      const tower = partner?.tower ?? 'drawn';
      return {
        name:
          id === nemesis
            ? (this.archnemesis as string)
            : (seat?.name ??
              partner?.name ??
              botName(seed, id - this.seats.length, this.options.ai.names, people)),
        isBot: bot,
        special: !ruleset.specials.enabled
          ? null
          : seat !== undefined
            ? seat.special
            : tower === 'drawn'
              ? drawnSpecial(seed, id, ruleset.specials)
              : tower,
        ...(teams === null ? {} : { team: teams[id] as number }),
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
      players: entrants.map((e, id) => ({
        name: e.name,
        isBot: e.isBot,
        ...(this.duos ? { team: game.players[id]?.team as number } : {}),
      })),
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

  /** In duos, the people with no person beside them, in seat order. */
  private loneSeats(): RoyaleSeat[] {
    return this.seats.filter((s) => !this.seats.some((o) => o !== s && o.team === s.team));
  }

  /**
   * Each player's team label in duos, the people sorted by their seats: a person's lobby team; a
   * person alone, the bot that follows the people in turn; the bots left in pairs after them.
   */
  private dealTeams(count: number): number[] {
    const labels = this.seats.map((s) => s.team);
    for (const seat of this.loneSeats()) labels.push(seat.team);
    let next = Math.max(-1, ...labels) + 1;
    while (labels.length < count) {
      labels.push(next);
      if (labels.length < count) labels.push(next);
      next++;
    }
    return labels;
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
    if (this.over || this.moved || game === null || game.finished) return;
    const { answerMs, resumeWaitMs } = this.options.royale.handover;
    if (this.resuming !== null) {
      // Its clock started once the people still in are back, or have had their time (§11.5).
      this.resuming.waitedMs += elapsedMs;
      const back = this.resuming.awaited.every((id) => this.seats[id]?.connection !== null);
      if (!back && this.resuming.waitedMs < resumeWaitMs) return;
      this.resuming = null;
      this.accumulatorMs = 0;
    }
    if (this.handover?.phase === 'offered') {
      // Frozen while the successor's app takes the game; no answer in time, the room resumes.
      this.handover.waitedMs += elapsedMs;
      if (this.handover.waitedMs < answerMs) return;
      this.say(`${this.code}: no answer in ${answerMs} ms, resumed`);
      this.resumeOwn();
    }
    if (this.offerIfDue(game)) return;
    const tickMs = 1000 / this.options.ruleset.tickRateHz;
    // At most a second owed: a room held up by its bots' workers catches up, but not for ever.
    this.accumulatorMs = Math.min(this.accumulatorMs + elapsedMs, 1000);
    while (this.accumulatorMs >= tickMs && !game.finished) {
      // A tick waits for its bots' actions from the workers, the time owed kept for it.
      if (this.bots?.ready() === false) break;
      this.accumulatorMs -= tickMs;
      this.tick(game);
      if (this.offerIfDue(game)) return;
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
    // After the bots, what the room applies itself: the coordinator's, then the people's. The
    // workers mirror both, in that order.
    game.applyOwn(this.own);
    const people = new Map<number, Action[]>([...this.own].map(([id, list]) => [id, [...list]]));
    this.own = new Map();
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
    this.own = result.actions;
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
    if (result.resolved !== null) this.considerHandover(game, result.resolved);
  }

  // ------------------------------------------------------------------ hand-over

  /**
   * At a resolution (§11.3): with the host out — now or before, a hand-over that failed tried
   * again at each hold — and the game not decided, the room is handed to the person still in and
   * connected who stands highest. Made as the next tick has applied the resolution's releases.
   */
  private considerHandover(game: Royale, round: number): void {
    if (this.options.handsOver !== true || this.handover !== null) return;
    if (game.finished || game.winner !== null) return;
    if (game.players[this.hostId]?.out === null) return;
    const successor = this.successor(game, round);
    if (successor !== null) this.handover = { phase: 'due', successor };
    this.say(
      successor !== null
        ? `${this.code}: the host out at round ${round}, handing over to player ${successor.playerId}`
        : `${this.code}: the host out at round ${round}, nobody to hand over to (${this.seats
            .filter((s) => s.playerId !== this.hostId)
            .map(
              (s) =>
                `${s.playerId}: ${game.players[s.playerId]?.out === null ? 'in' : 'out'}, ` +
                `${s.connection === null ? 'away' : 'here'}, ${s.steamId === null ? 'no Steam ID' : 'Steam'}`,
            )
            .join('; ')})`,
    );
  }

  private say(message: string): void {
    this.options.log?.(`battle royale ${message}`);
  }

  /**
   * Who takes the room over (§11.4): the first person in the leaderboard's order of those still
   * in — so never one out at this very resolution — connected, and reachable by Steam ID. A seat
   * played by its bot is never chosen, nor anyone's duo partner by preference (the user's).
   */
  private successor(game: Royale, round: number): RoyaleSeat | null {
    for (const id of game.ranking(round)) {
      const seat = this.seats[id];
      if (seat === undefined || seat.playerId === this.hostId) continue;
      if (seat.connection !== null && seat.steamId !== null) return seat;
    }
    return null;
  }

  /**
   * The freeze and the offer (§11.5 steps 1–3), once the coordinator's own actions are applied:
   * the room stops stepping and sends the successor's page the save, in parts small enough for
   * Steam's reliable messages. True once offered.
   */
  private offerIfDue(game: Royale): boolean {
    const due = this.handover;
    if (due?.phase !== 'due' || this.own.size > 0) return false;
    const successor = due.successor;
    // Gone, or out after all since it was chosen: no hand-over at this hold.
    if (successor.connection === null || game.players[successor.playerId]?.out !== null) {
      this.handover = null;
      this.say(`${this.code}: not offered, the successor gone or out`);
      return false;
    }
    const text = JSON.stringify(this.save(successor));
    // A character is at most three bytes on the wire inside a JSON string: a quote or backslash
    // escaped is two, a character beyond ASCII three in UTF-8; the envelope a few dozen more.
    const size = Math.floor((this.options.royale.handover.chunkBytes - 256) / 3);
    const parts = Math.max(1, Math.ceil(text.length / size));
    for (let part = 0; part < parts; part++) {
      const data = text.slice(part * size, (part + 1) * size);
      successor.connection.send({ type: 'royaleHandover', part, parts, data });
    }
    this.handover = { phase: 'offered', successor, waitedMs: 0 };
    this.say(
      `${this.code}: offered to player ${successor.playerId}, ${text.length} characters in ${parts} parts`,
    );
    return true;
  }

  /**
   * The move (§11.5 step 4): every page told the new host's Steam ID, to reconnect there by its
   * token; this room then runs nothing. The connections are not closed from here: a page closes
   * its own as it moves, and a reliable message is not dropped behind a close.
   */
  private move(successor: RoyaleSeat): void {
    const host = successor.steamId as string;
    this.handover = { phase: 'moved', host };
    this.say(`${this.code}: moved to ${host}`);
    this.disposeBots();
    for (const seat of this.seats) {
      seat.connection?.send({ type: 'royaleMoved', code: this.code, host });
      seat.connection = null;
    }
  }

  /** The fallback (§11.5 step 6): the room resumes as if nothing had been tried, its host kept. */
  private resumeOwn(): void {
    this.handover = null;
    this.accumulatorMs = 0;
  }

  /**
   * The room as plain data for its successor (§11.5 step 2): the game, and every seat with what
   * its person comes back by. The old host, out with nobody of theirs still in, follows the
   * successor, unless already following someone.
   */
  save(successor: RoyaleSeat): RoyaleRoomSave {
    const game = this.game;
    if (game === null || this.gameMessage === null) throw new Error('no game to save');
    if (this.own.size > 0) throw new Error("a room saved before its coordinator's actions");
    const teamOut = (seat: RoyaleSeat): boolean => {
      const team = game.players[seat.playerId]?.team;
      return team === undefined || game.teams[team]?.out !== null;
    };
    return {
      version: 1,
      code: this.code,
      duos: this.duos,
      players: this.players,
      levels: { ...this.levels },
      specials: this.specials,
      archnemesis: this.archnemesis,
      nemesis: this.gameMessage.nemesis,
      hostId: successor.playerId,
      seats: this.seats.map((seat) => ({
        playerId: seat.playerId,
        name: seat.name,
        token: seat.token,
        special: seat.special,
        browserId: seat.browserId,
        steamId: seat.steamId,
        graceTicks: seat.graceTicks,
        connected: seat.connection !== null,
        following:
          seat.playerId === this.hostId && seat.following === null && teamOut(seat)
            ? successor.playerId
            : seat.following,
        team: seat.team,
        partner: { ...seat.partner },
      })),
      setups: this.setups.map((s) => ({ level: s.level, personality: s.personality })),
      readyFor: [...this.readyFor],
      game: game.save(),
    };
  }

  /**
   * A room handed over, made again in the successor's app (§11.5 step 3): the game restored as it
   * froze, the seats waiting for their people, the bots made fresh from their setups — their plans
   * lost, which at the hold costs nothing, as no build phase is planned before the cannon phase.
   * Its rules, terrain and mode's config are the save's; the server's and the bots' this app's.
   */
  static fromSave(
    save: RoyaleRoomSave,
    options: Pick<RoyaleRoomOptions, 'server' | 'ai' | 'botWorkers' | 'handsOver' | 'log'>,
  ): RoyaleRoom {
    const { game: saved } = save;
    const room = new RoyaleRoom({
      ...options,
      code: save.code,
      ruleset: saved.ruleset,
      terrain: saved.terrain,
      royale: saved.royale,
      duos: save.duos,
      public: false,
    });
    const seats = [...save.seats].sort((a, b) => a.playerId - b.playerId);
    if (seats.some((seat, id) => seat.playerId !== id)) {
      throw new Error('a battle royale save whose seats are not its first players');
    }
    if (save.setups.length !== saved.entrants.length || seats[save.hostId] === undefined) {
      throw new Error('a battle royale save whose setups or host are not its players');
    }
    room.seed = saved.seed;
    room.players = save.players;
    room.levels = { ...save.levels };
    room.specials = save.specials;
    room.archnemesis = save.archnemesis;
    room.hostId = save.hostId;
    const grace = room.graceTicks();
    for (const seat of seats) {
      room.seats.push({
        playerId: seat.playerId,
        name: seat.name,
        connection: null,
        token: seat.token,
        ready: true,
        special: seat.special,
        browserId: seat.browserId,
        steamId: seat.steamId,
        // Connected as the old room froze: a whole grace from the resume, should they not come.
        graceTicks: seat.connected ? grace : seat.graceTicks,
        following: seat.following,
        team: seat.team,
        partner: { ...seat.partner },
      });
    }
    room.setups = save.setups.map((s) => ({ level: s.level, personality: s.personality }));
    for (const [id, round] of save.readyFor) room.readyFor.set(id, round);
    const game = Royale.restore(saved, {
      mayRegroup: (round, waitedTicks) => room.mayRegroup(round, waitedTicks),
    });
    room.game = game;
    room.gameMessage = {
      type: 'royale',
      seed: saved.seed,
      royale: saved.royale,
      players: saved.entrants.map((e, id) => ({
        name: e.name,
        isBot: e.isBot,
        ...(save.duos ? { team: game.players[id]?.team as number } : {}),
      })),
      you: 0,
      nemesis: save.nemesis,
    };
    room.bots = room.makeBots(game, room.gameMessage);
    room.resuming = {
      awaited: seats
        .filter((s) => s.connected && game.players[s.playerId]?.out === null)
        .map((s) => s.playerId),
      waitedMs: 0,
    };
    return room;
  }

  /** A dropped person's grace, in ticks, before their bot plays them. */
  private graceTicks(): number {
    const ms = this.options.server.reconnect.botTakeoverDelayMs;
    return Math.ceil((ms * this.options.ruleset.tickRateHz) / 1000);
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
    // In duos a partner out watches the other from the team's own boards until the team is out.
    const own = game.players[seat.playerId];
    if (own !== undefined && game.teams[own.team]?.out === null) return;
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
      release: game.release,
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
      ...(this.duos
        ? {
            team: seat.team,
            ...(seat.partner.name === null
              ? {}
              : { partner: { name: seat.partner.name, tower: seat.partner.tower } }),
          }
        : {}),
    }));
  }

  private broadcastLobby(): void {
    const { min, max } = this.playerLimits;
    this.broadcast({
      type: 'royaleRoom',
      code: this.code,
      duos: this.duos,
      seats: this.wireSeats(),
      players: Math.max(this.players, this.seats.length),
      levels: { ...this.levels },
      specials: this.specials,
      archnemesis: this.archnemesis,
      playerLimits: { min, max },
      hostId: this.hostId,
      started: this.started,
    });
  }

  /**
   * One message to the people among these players, and to whoever spectates one of them: encoded
   * once, however many (`Gateway`). A player is on one board, so a spectator is sent one board's.
   */
  private sendTo(players: readonly number[], message: ServerMessage): void {
    // A person watching another is sent that board alone: out, they may still sit on their own
    // until the standings' release takes it down (§9.3), and a page follows one board.
    for (const id of players) {
      const seat = this.seats[id];
      if (seat?.following === null) seat.connection?.send(message);
    }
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
