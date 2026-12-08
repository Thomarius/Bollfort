import {
  applySettings,
  defaultMutators,
  defaultSettings,
  defaultTeams,
  mergeSettings,
  offeredVariants,
  reshapeTable,
  teamsBalanced,
  type AiConfig,
  type BotSetup,
  type CampaignConfig,
  type BotTower,
  type MatchSettings,
  type MutatorsConfig,
  type Personality,
  type Ruleset,
  type ServerConfig,
  type TowerVariant,
  type TerrainConfig,
} from '@bollfort/config';
import { Bot, botName, botTowerOf, dealSeats, tableSlots } from '@bollfort/ai';
import { campaignRuleset, parseCampaignSave, recordingTag } from '@bollfort/campaign';
import {
  PlayerActionSchema,
  MatchRecorder,
  PROTOCOL_VERSION,
  recordingId,
  type RecordingLine,
  type RoomListing,
  type CampaignSetup,
  type ClientMessage,
  type ServerMessage,
  type Seat as WireSeat,
  type TournamentTable,
} from '@bollfort/protocol';
import { MatchRunner } from './matchRunner.js';
import { Rng, createMatch } from '@bollfort/sim';

/**
 * A client, abstracted away from WebSockets so a room can be driven directly in
 * tests. The integration suite runs a whole match between in-process clients with no
 * sockets and no timers at all.
 */
export interface Connection {
  readonly id: string;
  send(message: ServerMessage): void;
  close(reason: string): void;
}

export interface Seat {
  playerId: number;
  name: string;
  /** Null while nobody is holding the seat: a bot plays it until someone returns. */
  connection: Connection | null;
  token: string;
  ready: boolean;
  /** True for a seat that was never claimed by a person. */
  bot: boolean;
  /** Ticks remaining before a dropped player is handed to a bot. */
  graceTicks: number;
  /**
   * In the lobby, milliseconds the seat is still held for a person whose connection dropped,
   * or 0: the seat goes once it runs out, free for anyone (`reconnect.lobbyHoldMs`).
   */
  heldMs: number;
  /** The special tower the person here chose, or null; a bot's seat brings its draw. */
  special: TowerVariant | null;
  /**
   * In a campaign's room, the person's colour, a slot of the players' palette: each seat's its
   * own, the lowest free as they join, then theirs to choose (protocol 45).
   */
  colour: number;
  /** The ID the person's browser sent, or null; kept to refuse them once removed. */
  browserId: string | null;
  /**
   * The Steam ID the person came by under the Steam build (STEAM.md §7.3), or null: who they
   * are, by which they take their seat back after an outage or a restart, and are refused
   * once removed.
   */
  steamId: string | null;
}

/** Why a room ended under its players: its host gone (the Steam build), or its server stopping. */
export type RoomEnd = 'host_left' | 'server_closed';

/** Where a person stands in a room, as `Room.standing` tells it. */
export interface RoomStanding {
  seated: boolean;
  started: boolean;
  finished: boolean;
  /** The match's round, 0 for the opening or before a match. */
  round: number;
  maxRounds: number | null;
}

export interface RoomOptions {
  code: string;
  playerCount: number;
  ruleset: Ruleset;
  terrain: TerrainConfig;
  server: ServerConfig;
  ai: AiConfig;
  seed?: number;
  /** Listed in the open games browser; false for a room joined by its code alone. */
  public?: boolean;
  /**
   * Where the lines of this room's match recording go, if anywhere. The room builds
   * them; the process decides whether and where to keep them, so the room stays free of
   * files and its tests of disks.
   */
  record?: (line: RecordingLine) => void;
  /** The server's public address while its port is open to the internet (PLAN 11.21). */
  publicUrl?: () => string | null;
  /**
   * The room ends as its host leaves it (STEAM.md §7.3): under the Steam build the server is the
   * host's own app, and a match there outliving its host lasts only until they close the app,
   * then leaves its guests reconnecting to nobody (the two-person test, 2026-11-11). A server
   * of its own keeps the room, the host's seat handed on as anyone's.
   */
  endsWithHost?: boolean;
  /**
   * A campaign's room (docs/CAMPAIGN.md §13), with the campaign config its levels' rules are
   * built from: its seats are people's alone, and it plays the levels its host sends.
   */
  campaign?: CampaignConfig;
  /** The mutators a table may choose (docs/MUTATORS.md); the shipped ones when absent. */
  mutators?: MutatorsConfig;
}

/**
 * One match and its players.
 *
 * The server is the only authority: clients send intents, the server validates them
 * against the same rules everyone runs, and broadcasts what it actually applied. It
 * never sends board state during play — only the actions and the tick they landed on,
 * which every client replays into its own simulation. That is only safe because the
 * simulation is deterministic, so the periodic hash is not a nicety: it is the check
 * that the assumption still holds.
 */
export class Room {
  readonly code: string;
  private readonly seats: Seat[] = [];
  private readonly options: RoomOptions;
  private readonly rng: Rng;

  /** The match once it has started, until a rematch brings the table back. */
  private match: MatchRunner | null = null;
  private hostId = 0;
  /** Skill of the bot in each seat, which the host may change before the match starts. */
  private readonly botLevels: number[];
  /** The tower of the bot in each seat, which the host may choose; drawn until they do. */
  private readonly botTowers: BotTower[];
  /** Whether a seat's tower is one the rules offer: none and the draw always are. */
  private offered(tower: BotTower | null): boolean {
    return (
      tower === null ||
      tower === 'drawn' ||
      offeredVariants(this.options.ruleset.specials).includes(tower)
    );
  }
  /** Settings the host may change before the match starts, within the server's bounds. */
  private settings: MatchSettings;
  /** The mutators this room's tables may choose. */
  private readonly mutators: MutatorsConfig;
  /** Seats at the table, which the host may change while the table is being set. */
  private playerCount: number;
  /** Each seat's team, by seat. Free-for-all is every seat on its own. */
  private teams: number[];
  /**
   * The match seed, drawn with the room rather than at the start, so the lobby shows the
   * map everyone will play and which island each seat will get. The host may draw
   * another, or set one.
   */
  private seed: number;
  /** A bot the host has put in their own seat, to watch rather than play. */
  private hostBot: number | null = null;
  /**
   * The host's pause switch (the user's, 2026-12-04): on, anyone may pause and anyone resume, as
   * the test sessions had it; off, the default, a match of two people or more is never paused —
   * a menu opened there is that person's alone, and the match goes on. One person at the table
   * may always pause (`pausable`). The room's, not the rules': it is kept through rematches and
   * a tournament's or a campaign's every match, and touches no ruleset or hash.
   */
  private pauses = false;
  private idle = 0;
  /**
   * Where each person sat in the lobby, by token, as the match started: the start deals
   * seats onto islands and renumbers them, and a rematch puts everyone back.
   */
  private lobbySeats = new Map<string, number>();
  private lobbyHost = 0;
  /**
   * The tournament's match the host has set the room for (ARCHIVE 12zj), or null.
   * While set, the table is the tournament's: people may take only its open seats — the
   * host's team's — and the host may only move them between those.
   */
  private tournament: TournamentTable | null = null;
  /** The host's tournament as it stands, as JSON, for the teammates' pages; never read here. */
  private tournamentSave: string | null = null;
  /** A campaign's room: the level its host has set it for, and that level's rules, or null. */
  private campaignLevel: { setup: CampaignSetup; ruleset: Ruleset } | null = null;
  /** The host's campaign as it stands, as JSON, for the teammates' pages; never read here. */
  private campaignSave: string | null = null;
  /**
   * Whom the host has removed, for the room's life (STEAM.md §5): by their browser's ID, which
   * outlasts a tab, and by their seat's token, for a page that sent no ID.
   */
  private readonly removed = new Set<string>();

  constructor(options: RoomOptions) {
    this.mutators = options.mutators ?? defaultMutators;
    this.options = options;
    this.code = options.code;
    this.rng = new Rng(options.seed ?? Math.floor(Math.random() * 0xffffffff));
    this.botLevels = new Array<number>(options.playerCount).fill(options.server.botLevel);
    this.botTowers = new Array<BotTower>(options.playerCount).fill('drawn');
    this.settings = defaultSettings(options.ruleset, options.server.lobbySettings);
    this.playerCount = options.playerCount;
    // A campaign's players are one team (CAMPAIGN §6.1).
    this.teams =
      options.campaign === undefined
        ? defaultTeams(this.playerCount, this.settings.teamSize)
        : new Array<number>(this.playerCount).fill(0);
    this.seed = this.rng.nextU32();
  }

  /** A campaign's room: people only, playing the levels its host sends. */
  get isCampaign(): boolean {
    return this.options.campaign !== undefined;
  }

  get started(): boolean {
    return this.match !== null;
  }

  /** Ended with its host gone (`endsWithHost`): nobody joins it, and it is retired. */
  get ended(): boolean {
    return this.over;
  }
  private over = false;

  /**
   * Ends the room: everyone still here told why, their links closed — the host gone under the
   * Steam build (`host_left`), or the server stopping (`server_closed`), where a page told
   * nothing took it for a dropped network and kept trying (the two-person test, 2026-11-11).
   */
  end(why: RoomEnd = 'host_left'): void {
    if (this.over) return;
    this.over = true;
    const message = why === 'host_left' ? 'the host has left' : 'the server has closed';
    for (const seat of this.seats) {
      const connection = seat.connection;
      if (connection === null) continue;
      seat.connection = null;
      connection.send({ type: 'error', code: why, message });
      connection.close(message);
    }
  }

  get finished(): boolean {
    return this.match?.finished === true;
  }

  get paused(): boolean {
    return (this.match?.pausedBy ?? null) !== null;
  }

  /**
   * Whether a pause asked for now is taken: always with the switch on, and otherwise while one
   * person is at the table — counted as the pause is asked for, so a match whose others have
   * left for good, their seats their bots', may be paused again (the user's, 2026-12-04). A
   * person counts while connected — the host watching their bot among them — or dropped and
   * still within the grace before their bot takes over: leaving cannot make a pause possible
   * a moment later.
   */
  get pausable(): boolean {
    if (this.pauses) return true;
    const people = this.seats.filter(
      (seat) => seat.connection !== null || (!seat.bot && seat.graceTicks > 0),
    );
    return people.length <= 1;
  }

  /**
   * How the games browser lists this room, or null when it should not: private, under
   * way, or with no seat left. Whoever has the lowest seat among the people is named as
   * the host, as the lobby does.
   */
  listing(): RoomListing | null {
    if (this.options.public === false || this.match !== null) return null;
    if (this.seats.length === 0 || this.freeSeat() >= this.playerCount) return null;
    const host = this.seats.find((s) => s.playerId === this.hostId) ?? this.seats[0]!;
    // A host gone is a room nobody should be sent to: their seat is held a while for a blip
    // (S3.6), and a leave is a closed socket like any drop, so a lobby left — alone, or for a
    // new one — had stayed in the games browser for the hold (the test session, 2026-11-14).
    if (host.connection === null) return null;
    return {
      code: this.code,
      host: host.name,
      people: this.seats.length,
      playerCount: this.playerCount,
      teamSize: this.settings.teamSize,
      towers: this.settings.specials,
      mutators: this.settings.mutators ?? [],
      pauses: this.pauses,
      tournament: this.tournament?.teamNames[this.tournament.seats[this.hostId]?.team ?? 0] ?? null,
      ...(this.isCampaign ? { campaign: this.campaignListing() } : {}),
    };
  }

  /** A campaign's room as the games browser lists it: its difficulty and level, once sent. */
  private campaignListing(): NonNullable<RoomListing['campaign']> {
    const setup = this.campaignLevel?.setup;
    return { difficulty: setup?.difficulty ?? 'normal', level: setup?.level ?? null };
  }

  /**
   * Where the person with this Steam ID stands in the room, for the host's answer to a player
   * asking after their game (STEAM.md §7.3, S3.6): whether they hold a seat, and whether its
   * match is running and at which round — so a restarted guest is offered only a match that
   * is still theirs to go back to.
   */
  standing(steamId: string): RoomStanding {
    const state = this.match?.state ?? null;
    return {
      seated: this.seats.some((s) => s.steamId === steamId),
      started: this.match !== null,
      finished: this.match?.finished === true,
      round: state?.round ?? 0,
      maxRounds: state?.ruleset.scoring.maxRounds ?? null,
    };
  }

  /**
   * Whether every guest has said they are ready, so the host may start. The host's own
   * Start is their ready, and the bots are always ready.
   */
  get everyoneReady(): boolean {
    // A campaign's every seat a person's, here and ready: no bot ever fills one (CAMPAIGN §13).
    if (this.isCampaign) {
      return (
        this.campaignLevel !== null &&
        this.seats.length === this.playerCount &&
        this.seats.every(
          (seat) => seat.connection !== null && (seat.playerId === this.hostId || seat.ready),
        )
      );
    }
    // A seat held for a guest who dropped (S3.6) does not hold the start up: it goes at it.
    return this.seats.every(
      (seat) => seat.playerId === this.hostId || seat.bot || seat.ready || seat.connection === null,
    );
  }

  get empty(): boolean {
    return this.seats.every((seat) => seat.connection === null);
  }

  /** Milliseconds this room has had nobody connected. */
  get idleMs(): number {
    return this.idle;
  }

  // ---------------------------------------------------------------- membership

  /** Whether the host has removed whoever joins with this browser ID, token or Steam ID. */
  refuses(browserId?: string, token?: string, steamId?: string): boolean {
    return (
      (steamId !== undefined && this.removed.has(`steam:${steamId}`)) ||
      (browserId !== undefined && this.removed.has(`id:${browserId}`)) ||
      (token !== undefined && this.removed.has(`token:${token}`))
    );
  }

  join(
    connection: Connection,
    name: string,
    token?: string,
    browserId?: string,
    steamId?: string,
  ): number | null {
    // Under Steam a person is known by their Steam ID, so their seat is theirs again without
    // the token, which a restarted app lost with its page (STEAM.md §7.3).
    const own =
      (steamId === undefined ? undefined : this.seats.find((s) => s.steamId === steamId)) ??
      (token === undefined ? undefined : this.seats.find((s) => s.token === token));
    if (own) {
      const seat = own;
      // A link the seat still holds is one the server has not yet heard go — a restarted
      // guest's old one, or one an outage outlasted: the new link takes over, the old closed.
      const old = seat.connection;
      // Reclaiming a seat a bot has been holding — unless it is the seat the host
      // gave to a bot on purpose, which stays the bot's: they came back to watch.
      seat.connection = connection;
      if (old !== null && old.id !== connection.id) old.close('your seat was taken up again');
      const watching =
        this.match !== null && seat.playerId === this.hostId && this.hostBot !== null;
      seat.bot = watching;
      seat.graceTicks = 0;
      seat.heldMs = 0;
      this.sendWelcome(seat);
      this.match?.sendSnapshot(seat);
      const pausedBy = this.match?.pausedBy ?? null;
      if (pausedBy !== null) connection.send({ type: 'paused', paused: true, by: pausedBy });
      this.broadcastRoom();
      return seat.playerId;
    }

    if (this.match !== null) return null; // no new seats once a match is running
    if (this.freeSeat() >= this.playerCount) return null;

    const seat: Seat = {
      // The lowest seat nobody holds: once the host has moved people about, the count of
      // people is no longer the next free seat.
      playerId: this.freeSeat(),
      name,
      connection,
      token: this.newToken(),
      ready: false,
      bot: false,
      graceTicks: 0,
      heldMs: 0,
      special: null,
      colour: this.freeColour(),
      browserId: browserId ?? null,
      steamId: steamId ?? null,
    };
    this.seats.push(seat);
    if (this.seats.length === 1) this.hostId = seat.playerId;
    this.sendWelcome(seat);
    this.broadcastRoom();
    return seat.playerId;
  }

  leave(connection: Connection): void {
    const seat = this.seats.find((s) => s.connection?.id === connection.id);
    if (!seat) return;
    seat.connection = null;
    if (this.options.endsWithHost === true && seat.playerId === this.hostId) {
      this.end();
      return;
    }
    if (this.isCampaign && (this.match === null || this.match.finished)) {
      // A campaign's table between levels (co-op session, 2026-12-05): a teammate's seat is
      // theirs until the host frees it (CAMPAIGN §13), for them to come back to from the menu;
      // the host's is held for a blip, and then the room ends (`releaseHeld`), since the
      // campaign is the host's save and theirs alone to go on with.
      seat.heldMs = this.heldFor(seat);
    } else if (this.match === null) {
      // Nothing has started: the seat held a while for a blip to come back to (S3.6), then
      // free for anyone.
      seat.heldMs = this.options.server.reconnect.lobbyHoldMs;
      if (seat.heldMs <= 0) this.free(seat);
    } else {
      // Mid-match: hold the seat open, and let a bot play it in the meantime so the
      // match does not stall for everyone else.
      seat.graceTicks = this.ticksFor(this.options.server.reconnect.botTakeoverDelayMs);
    }
    this.broadcastRoom();
  }

  /**
   * A lobby's seat given up: dropped, and everybody else left where they sit — the host may
   * have put them there. It used to renumber everyone, which undid the seating and never
   * told the renumbered who they had become.
   */
  private free(seat: Seat): void {
    const at = this.seats.indexOf(seat);
    if (at < 0) return;
    this.seats.splice(at, 1);
    if (seat.playerId === this.hostId && this.seats.length > 0) {
      this.hostId = Math.min(...this.seats.map((s) => s.playerId));
    }
  }

  /**
   * How long a campaign's seat is held between levels for whoever left it: a teammate's for good,
   * until the host removes them; the host's for a blip.
   */
  private heldFor(seat: Seat): number {
    return seat.playerId === this.hostId
      ? Math.max(1, this.options.server.reconnect.lobbyHoldMs)
      : Number.POSITIVE_INFINITY;
  }

  /**
   * Lobby seats whose hold ran out freed; whether any was. A campaign's host gone for good ends
   * the room instead, everyone told: the host's page keeps the only save (CAMPAIGN §13), and a
   * teammate made host had gone on writing it into their own (co-op session, 2026-12-05).
   */
  private releaseHeld(elapsedMs: number): boolean {
    let freed = false;
    for (const seat of [...this.seats]) {
      if (seat.connection !== null || seat.heldMs <= 0) continue;
      seat.heldMs -= elapsedMs;
      if (seat.heldMs <= 0) {
        if (this.isCampaign && seat.playerId === this.hostId) {
          this.end('host_left');
          return false;
        }
        this.free(seat);
        freed = true;
      }
    }
    return freed;
  }

  handle(connection: Connection, message: ClientMessage): void {
    const seat = this.seats.find((s) => s.connection?.id === connection.id);
    if (!seat) return;

    switch (message.type) {
      case 'ready':
        seat.ready = message.ready;
        this.broadcastRoom();
        return;
      case 'special':
        // Each person their own, while the table is being set; kept whether or not the
        // match plays towers, so switching them on does not lose the choice.
        if (this.match !== null || this.isCampaign) return;
        // A tower the rules do not offer (the Rapid Cannon, retired 2026-11-20) is none: every
        // lobby would fail to describe it.
        seat.special = this.offered(message.special) ? message.special : null;
        this.broadcastRoom();
        return;
      case 'colour':
        // A campaign's room, between levels, and only a colour no other seat holds.
        if (!this.isCampaign || this.match !== null) return;
        if (this.seats.some((s) => s !== seat && s.colour === message.colour)) return;
        seat.colour = message.colour;
        this.broadcastRoom();
        return;
      case 'start':
        // At a tournament's table, only from the seat whose tournament it is: a guest left
        // as host has no tournament to record the match in.
        if (seat.playerId !== this.hostId) return;
        if (this.tournament !== null && this.tournament.seats[seat.playerId]?.level !== null)
          return;
        // The host's button stays off until then; this turns away a page that sends anyway.
        if (!this.everyoneReady) return;
        this.start();
        return;
      case 'remove': {
        // The host, in the lobby only — a lobby after a match too, never a match under way —
        // and never themselves (STEAM.md §5). The seat left is a bot's, as a guest leaving.
        if (seat.playerId !== this.hostId || this.match !== null) return;
        const guest = this.seats.find((s) => s.playerId === message.seat);
        if (guest === undefined || guest === seat) return;
        // A campaign's teammate away, their seat held for them (CAMPAIGN §13): freed for someone
        // else, and they not turned away — the host's Free the seat, not a removal.
        if (this.isCampaign && guest.connection === null) {
          this.seats.splice(this.seats.indexOf(guest), 1);
          this.broadcastRoom();
          return;
        }
        this.removed.add(`token:${guest.token}`);
        if (guest.browserId !== null) this.removed.add(`id:${guest.browserId}`);
        if (guest.steamId !== null) this.removed.add(`steam:${guest.steamId}`);
        this.seats.splice(this.seats.indexOf(guest), 1);
        guest.connection?.send({ type: 'removed' });
        this.broadcastRoom();
        return;
      }
      case 'rematch':
        // A tournament's next match is its host's to send, not this one again, and so is a
        // campaign's next level.
        if (seat.playerId === this.hostId && this.tournament === null && !this.isCampaign)
          this.rematch();
        return;
      case 'campaign':
        if (seat.playerId === this.hostId && this.isCampaign)
          this.setCampaign(message.level, message.save);
        return;
      case 'towerChoice':
      case 'upgrade': {
        // Between a campaign's levels only. The player is the seat's place in seat order, as the
        // level's match deals them (`startCampaign`); the host's page, which keeps the save,
        // checks the choice against that player's offer (CAMPAIGN §10).
        if (!this.isCampaign || (this.match !== null && !this.match.finished)) return;
        const player = [...this.seats]
          .sort((a, b) => a.playerId - b.playerId)
          .findIndex((s) => s === seat);
        this.broadcast(
          message.type === 'upgrade'
            ? { type: 'upgradeChosen', player, upgrade: message.upgrade }
            : { type: 'towerChosen', player, tower: message.tower },
        );
        return;
      }
      case 'tournament':
        if (seat.playerId === this.hostId && !this.isCampaign)
          this.setTournament(message.table, message.save);
        return;
      case 'tournamentEnd':
        // Only at a tournament's table, and not while its match is under way.
        if (seat.playerId !== this.hostId || this.tournament === null) return;
        if (this.match !== null && !this.match.finished) return;
        this.tournamentSave = message.save;
        this.broadcast({ type: 'tournamentSave', save: message.save });
        return;
      case 'configure': {
        // Only the host, and only while the table is still being set.
        if (seat.playerId !== this.hostId || this.match !== null) return;
        // The room's switch, at every kind of table: a tournament's and a campaign's too.
        if (message.pauses !== undefined) this.pauses = message.pauses;
        if (this.tournament !== null || this.isCampaign) {
          // The tournament's table is fixed: only who sits in which open seat may change.
          if (message.move !== undefined) this.moveSeat(message.move.from, message.move.to);
          this.broadcastRoom();
          return;
        }
        for (let i = 0; i < this.botLevels.length; i++) {
          const wanted = message.bots?.[i];
          if (wanted !== undefined) this.botLevels[i] = wanted;
          const tower = message.botTowers?.[i];
          if (tower !== undefined) this.botTowers[i] = this.offered(tower) ? tower : 'drawn';
        }
        let settings = this.settings;
        if (message.settings !== undefined) {
          // Only the fields actually sent: absent ones keep their current value.
          const change = Object.fromEntries(
            Object.entries(message.settings).filter(([, v]) => v !== undefined),
          ) as Partial<MatchSettings>;
          settings =
            mergeSettings(
              this.settings,
              change,
              this.options.server.lobbySettings,
              this.mutators,
            ) ?? settings;
        }
        this.configureTable(settings, message.playerCount ?? this.playerCount, message.teams);
        if (message.seed !== undefined) this.seed = message.seed;
        if (message.move !== undefined) this.moveSeat(message.move.from, message.move.to);
        if (message.hostBot !== undefined) this.hostBot = message.hostBot;
        this.broadcastRoom();
        return;
      }
      case 'pause': {
        // Anyone at the table, watching or playing, and without limit, where the host switched
        // pauses on or one person plays (`pausable`); a resume from anyone, always. Only a
        // match under way can be paused.
        if (this.match === null || this.match.finished) return;
        if (message.paused && !this.pausable) return;
        if (!this.match.setPaused(message.paused ? seat.playerId : null)) return; // already so
        this.broadcast({ type: 'paused', paused: message.paused, by: seat.playerId });
        return;
      }
      case 'action': {
        // A seat its bot is playing — the host who chose to watch — acts only through it.
        if (seat.bot || this.match === null) return;
        // Nothing moves while paused, and a move queued now would land on resuming,
        // planned with the board frozen: dropped instead.
        if (this.match.pausedBy !== null) return;
        // The seat decides who acted, never the message: otherwise a client could
        // move on another player's behalf simply by writing a different id.
        const action = PlayerActionSchema.parse({ ...message.action, player: seat.playerId });
        this.match.queue(seat, action);
        return;
      }
      case 'ping':
        connection.send({ type: 'pong', t: message.t, serverTick: this.match?.state.tick ?? 0 });
        return;
      default:
        return;
    }
  }

  /**
   * The table's shape: team size, seats, and who is on which team — changed together,
   * since each constrains the others. A team size needs a player count that makes at
   * least two equal teams; if the current count does not, the smallest that does and
   * seats everyone who has joined is taken. Changing either resets the teams to seat
   * order. An assignment the host sends is taken only if it makes equal teams.
   */
  private configureTable(
    settings: MatchSettings,
    playerCount: number,
    teams: readonly number[] | undefined,
  ): void {
    const table = reshapeTable(
      { settings: this.settings, playerCount: this.playerCount, teams: this.teams },
      { settings, playerCount, ...(teams === undefined ? {} : { teams }) },
      this.options.ruleset.players,
      this.seats.length,
    );
    this.settings = table.settings;
    this.teams = table.teams;
    if (table.playerCount !== this.playerCount) {
      // Seats kept keep their bot's skill; new ones take the server's default.
      this.playerCount = table.playerCount;
      this.botLevels.length = table.playerCount;
      this.botTowers.length = table.playerCount;
      for (let i = 0; i < table.playerCount; i++) {
        this.botLevels[i] ??= this.options.server.botLevel;
        this.botTowers[i] = botTowerOf(this.botTowers, i);
      }
      // Anybody seated beyond a shrunken table moves to the lowest free seat; there is
      // always one, since a table never shrinks below the people at it.
      for (const seat of this.seats) {
        if (seat.playerId < this.playerCount) continue;
        const wasHost = seat.playerId === this.hostId;
        seat.playerId = this.freeSeat();
        if (wasHost) this.hostId = seat.playerId;
        this.sendWelcome(seat);
      }
    }
  }

  /**
   * The lowest seat nobody holds, or the table's size when there is none — at a
   * tournament's table, the lowest of its open seats.
   */
  private freeSeat(): number {
    let seat = 0;
    while (
      seat < this.playerCount &&
      (this.seats.some((s) => s.playerId === seat) ||
        (this.tournament !== null && this.tournament.seats[seat]?.open !== true))
    ) {
      seat++;
    }
    return seat;
  }

  /**
   * Sets the room for a tournament's match (ARCHIVE 12zj): the table as the host's
   * tournament has it, the host in their own seat, everyone else who is here in an open
   * seat — the one they had, while it stays open. Sent once a match is over, it brings the
   * room back to its lobby first, as a rematch does. Refused while a match is under way.
   */
  /**
   * What the recording of a campaign's level says of its campaign (CA12), read from the host's
   * save — only ever to label the file, so a save that does not parse labels nothing.
   */
  private campaignTag(): { campaign?: ReturnType<typeof recordingTag> } {
    if (this.campaignSave === null) return {};
    try {
      const parsed = parseCampaignSave(JSON.parse(this.campaignSave));
      return parsed.ok ? { campaign: recordingTag(parsed.save) } : {};
    } catch {
      return {};
    }
  }

  private setCampaign(setup: CampaignSetup | null, save: string): void {
    if (this.match !== null && !this.match.finished) return;
    let level: { setup: CampaignSetup; ruleset: Ruleset } | null = null;
    if (setup !== null) {
      // The level's rules are the server's own, from its campaign config; a setup they cannot be
      // built from, or for another count of people, is turned away.
      if (setup.players !== this.playerCount) return;
      try {
        level = {
          setup,
          ruleset: campaignRuleset(this.options.campaign!, this.options.ruleset, setup),
        };
      } catch {
        return;
      }
    }
    if (this.match !== null) this.backToLobby();
    // Everyone says again that they are ready only for another level. The host's page sends the
    // campaign again after every upgrade or tower chosen, to keep its save here, and clearing the
    // flags then had every guest un-ready at the host's choice (co-op session, 2026-12-05).
    // The setup carries the upgrades and towers, so the level is named by the rest.
    const named = (setup: CampaignSetup | undefined): string | null =>
      setup === undefined
        ? null
        : `${setup.difficulty}:${setup.level}:${setup.players}:${setup.seed}`;
    const another = named(this.campaignLevel?.setup) !== named(level?.setup);
    this.campaignLevel = level;
    this.campaignSave = save;
    if (level !== null) this.seed = level.setup.seed;
    for (const seat of this.seats) {
      if (another) seat.ready = false;
      this.sendWelcome(seat);
    }
    this.broadcastRoom();
  }

  private setTournament(table: TournamentTable, save: string): void {
    if (this.match !== null && !this.match.finished) return;
    const hostSeat = table.seats.findIndex((seat) => seat.level === null);
    const open = table.seats.flatMap((seat, index) => (seat.open ? [index] : []));
    if (hostSeat < 0 || table.seats[hostSeat]?.open === true) return;
    if (this.match !== null) this.backToLobby();
    this.tournament = table;
    this.tournamentSave = save;
    this.playerCount = table.seats.length;
    this.teams = table.seats.map((seat) => seat.team);
    this.settings = { ...table.settings };
    this.seed = table.seed;
    this.hostBot = null;
    this.botLevels.length = 0;
    for (const seat of table.seats) this.botLevels.push(seat.level ?? this.options.server.botLevel);
    // A tournament's bots bring the towers it fixed for them, the same in every match of it.
    this.botTowers.length = 0;
    for (const seat of table.seats)
      this.botTowers.push(
        seat.tower === undefined || !this.offered(seat.tower) ? 'drawn' : seat.tower,
      );
    // The host first, then everyone else into the open seats, keeping theirs where it is.
    const host = this.seats.find((s) => s.playerId === this.hostId);
    const guests = this.seats.filter((s) => s !== host);
    const kept = new Set<number>();
    for (const guest of guests) {
      if (open.includes(guest.playerId) && !kept.has(guest.playerId)) kept.add(guest.playerId);
    }
    const free = open.filter((seat) => !kept.has(seat));
    for (const guest of guests) {
      if (kept.has(guest.playerId) && open.includes(guest.playerId)) continue;
      const seat = free.shift();
      if (seat === undefined) {
        // More people than open seats: only a table sent wrongly; the latest are let go.
        guest.connection?.close('the table has no seat for you');
        this.seats.splice(this.seats.indexOf(guest), 1);
        continue;
      }
      guest.playerId = seat;
      kept.add(seat);
    }
    if (host !== undefined) host.playerId = hostSeat;
    this.hostId = hostSeat;
    for (const seat of this.seats) {
      seat.ready = false;
      this.sendWelcome(seat);
    }
    this.broadcastRoom();
  }

  /**
   * Moves a person to another seat, swapping with whoever sits there. A bot swapped out
   * takes the person's old seat and keeps its skill; the host stays host wherever they
   * go. Everyone moved is told their new seat, as the start tells them their player.
   */
  private moveSeat(from: number, to: number): void {
    if (from === to || to >= this.playerCount) return;
    const mover = this.seats.find((s) => s.playerId === from);
    if (mover === undefined) return;
    if (this.tournament !== null) {
      // Between open seats only, and the bots stay with their seats: the tournament's bot
      // in a seat a person takes is the one that sits the match out.
      const open = (seat: number): boolean => this.tournament?.seats[seat]?.open === true;
      if (!open(from) || !open(to)) return;
      const other = this.seats.find((s) => s.playerId === to);
      mover.playerId = to;
      if (other !== undefined) other.playerId = from;
      this.unready(mover, other);
      this.sendWelcome(mover);
      if (other !== undefined) this.sendWelcome(other);
      return;
    }
    const other = this.seats.find((s) => s.playerId === to);
    const hostWas = this.hostId;
    mover.playerId = to;
    if (other !== undefined) other.playerId = from;
    if (hostWas === from) this.hostId = to;
    else if (hostWas === to && other !== undefined) this.hostId = from;
    this.unready(mover, other);
    const fromLevel = this.botLevels[from] as number;
    this.botLevels[from] = this.botLevels[to] as number;
    this.botLevels[to] = fromLevel;
    const fromTower = this.botTowers[from] as BotTower;
    this.botTowers[from] = this.botTowers[to] as BotTower;
    this.botTowers[to] = fromTower;
    this.sendWelcome(mover);
    if (other !== undefined) this.sendWelcome(other);
  }

  /**
   * Whoever was moved says again that they are ready: what they agreed to was their seat,
   * and with it their team. A change of settings keeps everyone ready, or the host trying
   * a few would have every guest clicking again after each.
   */
  private unready(...moved: (Seat | undefined)[]): void {
    for (const seat of moved) if (seat !== undefined) seat.ready = false;
  }

  // --------------------------------------------------------------------- match

  start(): void {
    if (this.match !== null) return;
    if (this.isCampaign) {
      this.startCampaign();
      return;
    }
    // Unequal teams cannot start. The host's controls never produce them, so this only
    // turns away a crafted message.
    if (!teamsBalanced(this.teams, this.settings.teamSize)) return;
    // A seat still held for a guest who dropped in the lobby (S3.6) is a bot's from here.
    for (const seat of this.seats.filter((s) => s.connection === null && !s.bot)) this.free(seat);
    // Fill the rest of the table with bots so a match can start under-subscribed — in the
    // seats nobody holds, which after the host's moves need not be the last ones.
    const people = this.seats.map((s) => s.name);
    for (let i = 0; i < this.playerCount; i++) {
      if (this.seats.some((s) => s.playerId === i)) continue;
      this.seats.push({
        playerId: i,
        // Named by the seed and the seat, as the lobby shows them (`botName`); a tournament's
        // from its own pool.
        name:
          this.tournament?.seats[i]?.name ?? botName(this.seed, i, this.options.ai.names, people),
        connection: null,
        token: this.newToken(),
        ready: true,
        bot: true,
        graceTicks: 0,
        heldMs: 0,
        special: null,
        colour: this.freeColour(),
        browserId: null,
        steamId: null,
      });
    }

    // Where the people sit in the lobby, for a rematch to put them back.
    this.lobbySeats = new Map(
      this.seats.filter((s) => !s.bot).map((s) => [s.token, s.playerId] as const),
    );
    this.lobbyHost = this.hostId;

    // In seat order, so a seat's index here is its place at the table: its team, its bot's
    // skill, and what the shuffle deals it are all by seat.
    this.seats.sort((a, b) => a.playerId - b.playerId);

    // Which player, and so which island, each seat becomes — shuffled, so no seat is
    // always the one with the awkward neighbours.
    const seed = this.seed;
    const players = new Array<{
      name: string;
      isBot: boolean;
      team: number;
      special: TowerVariant | null;
    }>(this.seats.length);
    const levels = this.seats.map(
      (_, index) => this.botLevels[index] ?? this.options.server.botLevel,
    );
    const hostSeat = this.seats.findIndex((seat) => seat.playerId === this.hostId);
    // The host chose to watch: their seat is played by the bot they picked, and they stay
    // connected to see it. With nobody else at the table, it is a match of bots alone.
    const hosting = this.seats[hostSeat];
    if (this.hostBot !== null && hosting !== undefined) {
      hosting.bot = true;
      levels[hostSeat] = this.hostBot;
    }
    // Each seat's bot, by player once the seats are dealt their islands (PLAN 11.6) — a
    // person's seat gets one too, for the bot that covers them if they drop. For the
    // recording, a person is nulls.
    const { playerOfSeat, setups, specials } = dealSeats(
      seed,
      this.seats.map((seat, index) => ({
        level: levels[index] as number,
        bot: seat.bot,
        // A tournament's bots keep theirs; a person's seat is covered by the seat's bot.
        personality: this.tournament?.seats[index]?.personality ?? null,
        team: this.teams[index] ?? index,
        // A person's own choice; a seat a bot plays — the host's, watching — brings the bot's,
        // as the host set it.
        special: seat.special,
        botTower: botTowerOf(this.botTowers, index),
      })),
      this.options.terrain,
      this.options.ruleset.specials,
    );
    const recorded = new Array<{ level: number | null; personality: Personality | null }>(
      this.seats.length,
    );
    this.seats.forEach((seat, index) => {
      const player = playerOfSeat[index] as number;
      players[player] = {
        name: seat.name,
        isBot: seat.bot,
        team: this.teams[index] ?? index,
        special: specials[player] ?? null,
      };
      recorded[player] = seat.bot
        ? (setups[player] as BotSetup)
        : { level: null, personality: null };
      seat.playerId = player;
    });
    this.hostId = this.seats[hostSeat]?.playerId ?? 0;

    // The server's rules with the host's settings over them. It travels in the snapshot
    // like any ruleset, so every client runs exactly these.
    const ruleset = applySettings(this.options.ruleset, this.settings, this.mutators);
    const state = createMatch({
      seed,
      ruleset,
      terrainConfig: this.options.terrain,
      players,
      ...(this.tournament === null ? {} : { teamNames: this.tournament.teamNames }),
    });

    let recorder: MatchRecorder | null = null;
    if (this.options.record !== undefined) {
      const startedAt = new Date();
      recorder = new MatchRecorder(this.options.record, {
        id: recordingId('server', startedAt, this.code),
        source: 'server',
        startedAt: startedAt.toISOString(),
        code: this.code,
        seed,
        ruleset,
        terrain: this.options.terrain,
        players: players.map((p, id) => ({
          ...p,
          ...(recorded[id] ?? { level: null, personality: null }),
        })),
        ...(this.tournament === null ? {} : { tournament: this.tournament.tournament }),
      });
    }

    // The plans the bots may make on one tick between them, a fresh set each match. A seat
    // a person holds still gets a bot, ready to cover them if they drop.
    const slots = tableSlots(this.options.ai);
    const bots = new Map<number, Bot>();
    for (const seat of this.seats) {
      const setup = setups[seat.playerId] as BotSetup;
      bots.set(seat.playerId, new Bot(seat.playerId, setup, this.options.ai, slots));
    }
    const match = new MatchRunner(state, bots, recorder, this.rng, this.seats, (message) =>
      this.broadcast(message),
    );
    this.match = match;

    // Every connection learns the player it has become before the match reaches it.
    for (const seat of this.seats) this.sendWelcome(seat);
    this.broadcastRoom();
    for (const seat of this.seats) match.sendSnapshot(seat);
  }

  /**
   * A campaign's level (CAMPAIGN §13): every seat a person's, in seat order — one island, so
   * nothing to deal — one team, the level's rules, and no bots, not even to cover a person who
   * drops: their seat waits for them, their guns silent, their castle choice and cannons made
   * for them as the phase closes, as for anyone who does not choose.
   */
  private startCampaign(): void {
    const level = this.campaignLevel;
    if (level === null || !this.everyoneReady) return;
    this.lobbySeats = new Map(this.seats.map((s) => [s.token, s.playerId] as const));
    this.lobbyHost = this.hostId;
    this.seats.sort((a, b) => a.playerId - b.playerId);
    const players = this.seats.map((seat) => ({
      name: seat.name,
      isBot: false,
      team: 0,
      special: null,
    }));
    const { seed } = level.setup;
    const state = createMatch({
      seed,
      ruleset: level.ruleset,
      terrainConfig: this.options.terrain,
      players,
    });
    let recorder: MatchRecorder | null = null;
    if (this.options.record !== undefined) {
      const startedAt = new Date();
      recorder = new MatchRecorder(this.options.record, {
        id: recordingId('server', startedAt, this.code),
        source: 'server',
        startedAt: startedAt.toISOString(),
        code: this.code,
        seed,
        ruleset: level.ruleset,
        terrain: this.options.terrain,
        players: players.map((p) => ({ ...p, level: null, personality: null })),
        ...this.campaignTag(),
      });
    }
    const match = new MatchRunner(state, new Map(), recorder, this.rng, this.seats, (message) =>
      this.broadcast(message),
    );
    this.match = match;
    for (const seat of this.seats) this.sendWelcome(seat);
    this.broadcastRoom();
    for (const seat of this.seats) match.sendSnapshot(seat);
  }

  /**
   * Back to the lobby once a match is over (PLAN 11.18 Y6): everyone still connected in the
   * seat they had before the start, the table — levels, teams, settings — as it was, the
   * bots that filled the empty seats gone, and a new map. Each person is told their seat
   * again, then the room, which their page reads as the lobby; the host starts as ever.
   */
  rematch(): void {
    if (this.match === null || !this.match.finished) return;
    this.backToLobby();
    this.seed = this.rng.nextU32();
    for (const seat of this.seats) this.sendWelcome(seat);
    this.broadcastRoom();
  }

  /** The finished match gone, and everyone still here back in their lobby seats. */
  private backToLobby(): void {
    this.match = null;
    // A campaign's teammate away keeps their seat, as between levels (CAMPAIGN §13); a single
    // match's is given up with the match.
    this.seats.splice(
      0,
      this.seats.length,
      ...this.seats.filter(
        (s) => (s.connection !== null || this.isCampaign) && this.lobbySeats.has(s.token),
      ),
    );
    for (const seat of this.seats) {
      seat.playerId = this.lobbySeats.get(seat.token) as number;
      seat.bot = false;
      seat.ready = false;
      seat.graceTicks = 0;
      seat.heldMs = seat.connection === null ? Number.POSITIVE_INFINITY : 0;
    }
    // The host came back in their own seat, or — had they left — whoever sits lowest.
    this.hostId = this.seats.some((s) => s.playerId === this.lobbyHost)
      ? this.lobbyHost
      : Math.min(...this.seats.map((s) => s.playerId));
  }

  /** Advances the match by elapsed real time. Called by the host loop, or by tests. */
  update(elapsedMs: number): void {
    if (this.empty) this.idle += elapsedMs;
    else this.idle = 0;
    // A campaign's host still away as its level ends is held from then, as between levels.
    const between = this.match === null || (this.isCampaign && this.match.finished);
    if (between && this.isCampaign) {
      const host = this.seats.find((s) => s.playerId === this.hostId);
      if (host !== undefined && host.connection === null && host.heldMs <= 0) {
        host.heldMs = this.heldFor(host);
      }
    }
    if (between && this.releaseHeld(elapsedMs)) this.broadcastRoom();
    if (this.over) return;
    this.match?.update(elapsedMs);
  }

  // ------------------------------------------------------------------ plumbing

  private ticksFor(ms: number): number {
    return Math.ceil((ms * this.options.ruleset.tickRateHz) / 1000);
  }

  private newToken(): string {
    return this.rng.nextU32().toString(36) + this.rng.nextU32().toString(36);
  }

  private wireSeats(): WireSeat[] {
    return this.seats.map((seat) => ({
      playerId: seat.playerId,
      name: seat.name,
      isBot: seat.bot,
      connected: seat.connection !== null,
      ready: seat.ready,
      special: seat.special,
      ...(this.isCampaign ? { colour: seat.colour } : {}),
      steamId: seat.steamId,
    }));
  }

  /** The lowest palette slot no seat holds, for a person joining (`Seat.colour`). */
  private freeColour(): number {
    const taken = new Set(this.seats.map((s) => s.colour));
    let colour = 0;
    while (taken.has(colour)) colour++;
    return colour;
  }

  private sendWelcome(seat: Seat): void {
    seat.connection?.send({
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      code: this.code,
      playerId: seat.playerId,
      token: seat.token,
      hostId: this.hostId,
    });
    // Every welcome — a join, a return, a new tournament's table — brings the tournament.
    if (this.tournamentSave !== null) {
      seat.connection?.send({ type: 'tournamentSave', save: this.tournamentSave });
    }
    // And a campaign's room its campaign, as the host's page last sent it.
    if (this.campaignSave !== null) {
      seat.connection?.send({ type: 'campaignSave', save: this.campaignSave });
    }
  }

  private broadcastRoom(): void {
    this.broadcast({
      type: 'room',
      code: this.code,
      seats: this.wireSeats(),
      playerCount: this.playerCount,
      bots: [...this.botLevels],
      botTowers: [...this.botTowers],
      settings: { ...this.settings },
      settingBounds: this.options.server.lobbySettings,
      teams: [...this.teams],
      seed: this.seed,
      hostBot: this.hostBot,
      pauses: this.pauses,
      playerLimits: { ...this.options.ruleset.players },
      hostId: this.hostId,
      started: this.started,
      internet: this.options.publicUrl?.() ?? null,
      tournament: this.tournament,
      ...(this.isCampaign ? { campaign: { level: this.campaignLevel?.setup ?? null } } : {}),
    });
  }

  /** The lobby told again, while it is one: the public address came or went. */
  refreshLobby(): void {
    if (!this.started) this.broadcastRoom();
  }

  private broadcast(message: ServerMessage): void {
    for (const seat of this.seats) seat.connection?.send(message);
  }
}
