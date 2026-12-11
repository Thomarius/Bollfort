import type { RoyaleConfig, Ruleset, TerrainConfig, TowerVariant } from '@bollfort/config';
import { applySnapshot, captureSnapshot, type RoyaleSave } from '@bollfort/protocol';
import {
  applyAction,
  buildBoard,
  carryOut,
  dealOrientations,
  drainEvents,
  generateIsland,
  hashMatchState,
  inFlight,
  step,
  type Action,
  type BoardSeat,
  type GeneratedIsland,
  type MatchEvent,
  type MatchState,
  type Orientation,
  type PlayerCarry,
} from '@bollfort/sim';

import { cutTarget, group, rank, type Opponents, type Ranked } from './rules.js';

/**
 * A battle royale's coordinator (docs/BATTLE_ROYALE.md §3): the boards it plays at once — each
 * an ordinary match — and the moves between them. Each player plays the build and cannon phases on
 * a board of their own island, and every battle on a battlefield of up to `battlefieldMax`, put
 * together for that battle and taken apart once its last shot is down. The boards never end the
 * game themselves (`ruleset.royale`): who is out — by failing to seal, or by the cut — and who
 * wins is decided here. Deterministic from the seed and the actions applied to the boards.
 */

export interface RoyaleEntrant {
  name: string;
  isBot: boolean;
  /** The tower this player brings, where the rules play them. */
  special: TowerVariant | null;
  /**
   * Duos (docs/BATTLE_ROYALE.md §8): the entrant's team, any label, two entrants to each. Given
   * for every entrant or for none; none is Solo, each player a team of their own.
   */
  team?: number;
}

export interface RoyaleOptions {
  seed: number;
  /** The game's rules as a table sets them; made a board's rules here (`boardRuleset`). */
  ruleset: Ruleset;
  terrainConfig: TerrainConfig;
  royale: RoyaleConfig;
  entrants: readonly RoyaleEntrant[];
  /**
   * Whether the next battle's battlefields may be formed now, every own board through its cannon
   * phase: a room's, as every person's page has said it is ready for its battlefield, or once it
   * has waited `waitedTicks` long enough (BR7). Absent, at once — bots' games.
   */
  mayRegroup?: (round: number, waitedTicks: number) => boolean;
  /**
   * Checks every move by carrying each player out of the board just built and building it again:
   * the carries and the board's hash must come out the same (BR2). For tests and soaks.
   */
  checkMoves?: boolean;
}

/** How a player went out. */
export type OutBy = 'failed' | 'cut';

export interface RoyalePlayer {
  id: number;
  name: string;
  isBot: boolean;
  /** Their team's id; in Solo their own id. */
  team: number;
  orientation: Orientation;
  /** Points over the whole game, as of the last resolution. */
  score: number;
  lastPoints: number;
  out: { round: number; by: OutBy } | null;
  /**
   * Place at the end, 1 the winner; set as a player's team goes out and at the end — so in Duos
   * a partner out alone has none until the other is out too, and then the team's.
   */
  place: number | null;
}

/**
 * A team: in Solo each player alone, in Duos a pair (§8). It is in while a member is; it ranks by
 * the sum of its members' points, an out partner's kept, and it goes out, is cut and places whole.
 */
export interface RoyaleTeam {
  id: number;
  /** Its players, by id, in the order they sit on every board. */
  members: number[];
  out: { round: number; by: OutBy } | null;
  place: number | null;
}

export type BoardKind = 'home' | 'battlefield';

export interface Board {
  id: number;
  kind: BoardKind;
  state: MatchState;
  /** The game's player in each of the board's seats, by the board's player id. */
  members: number[];
}

/** What a step changed, for whoever drives the boards: their bots, their connections. */
export interface RoyaleStep {
  /** Each board's events this tick, by board id. */
  events: Map<number, MatchEvent[]>;
  /** Boards taken down this tick, by id, and the boards that took their players. */
  removed: number[];
  added: Board[];
  /** Players who went out this tick. */
  out: number[];
  /** The round whose resolutions were all made this tick, its outs among `out`; else null. */
  resolved: number | null;
  /**
   * The coordinator's own actions, by board id, for whoever drives the boards to apply before the
   * next step and send in that tick's commit as any action (the standings' releases, §9.3).
   */
  actions: Map<number, Action[]>;
  /** Whether the outs of the last resolution took effect this tick, the boards released (§9.3). */
  released: boolean;
}

/**
 * A game's rules made a board's: one life, no round cap, no end of its own, one player or more;
 * in Duos a partner who fails goes out alone, the other playing on (§8.1).
 */
export function boardRuleset(ruleset: Ruleset, duos = false, hold = false): Ruleset {
  return {
    ...ruleset,
    players: { min: 1, max: 8 },
    elimination: {
      ...ruleset.elimination,
      continues: 0,
      ...(duos ? { teamOutTogether: false } : {}),
    },
    scoring: { ...ruleset.scoring, maxRounds: null },
    royale: true,
    // Each own board held after its resolution for the standings (§9.3).
    ...(hold ? { royaleHold: true as const } : {}),
  };
}

/** FNV-1a over a string: the game's fingerprint folds each board's hash in as it is taken down. */
function fold(hash: number, text: string): number {
  let h = hash;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export class Royale {
  readonly seed: number;
  readonly ruleset: Ruleset;
  readonly players: RoyalePlayer[];
  readonly teams: RoyaleTeam[];
  /** Teams of two (§8), else Solo. */
  readonly duos: boolean;
  boards: Board[] = [];
  /**
   * The player who won, once the game is over: in Duos the winning team's first member still in,
   * or its first, every member placed first (`winningTeam`).
   */
  winner: number | null = null;
  winningTeam: number | null = null;
  finished = false;
  /** The round whose resolutions are awaited on the home boards, or null between. */
  private resolving: number | null = null;
  /** The teams who began the round being resolved. */
  private began: number[] = [];
  /** Who met whom in the last battle, by team. */
  private met: Opponents = new Map();
  /** The next battle's battlefields, decided at the resolution before it; null once over. */
  private next: number[][] | null = null;
  private nextBoardId = 0;
  private digest = 0x811c9dc5;
  /**
   * Walls a Haunted Tower's ghost took on a board its owner was not on, by the game's player,
   * waiting to be added to their count as they are next carried (the user's, 2026-12-11: a ghost
   * always scores). Every battlefield fights on one clock, so a ghost's strike, in combat, comes
   * before its owner's own battle is down and they are carried home, where their build phase's
   * resolution scores it.
   */
  private credits = new Map<number, number>();
  private readonly island: GeneratedIsland;

  constructor(private readonly options: RoyaleOptions) {
    this.seed = options.seed;
    const labels = options.entrants.map((e) => e.team);
    this.duos = labels.some((label) => label !== undefined);
    if (this.duos && labels.some((label) => label === undefined)) {
      throw new Error('royale: every entrant has a team, or none');
    }
    this.ruleset = boardRuleset(options.ruleset, this.duos, options.royale.standings !== null);
    this.island = generateIsland(options.terrainConfig, options.seed);
    const orientations = dealOrientations(options.seed, options.entrants.length);
    // Teams by their labels in the order they first come; Solo's a player each, their id.
    const teamOf = new Map<number, number>();
    const teamIds = labels.map((label, id) => {
      if (label === undefined) return id;
      if (!teamOf.has(label)) teamOf.set(label, teamOf.size);
      return teamOf.get(label) as number;
    });
    this.players = options.entrants.map((entrant, id) => ({
      id,
      name: entrant.name,
      isBot: entrant.isBot,
      team: teamIds[id] as number,
      orientation: orientations[id] as Orientation,
      score: 0,
      lastPoints: 0,
      out: null,
      place: null,
    }));
    this.teams = Array.from({ length: Math.max(0, ...teamIds) + 1 }, (_, id) => ({
      id,
      members: this.players.filter((p) => p.team === id).map((p) => p.id),
      out: null,
      place: null,
    }));
    if (this.duos && this.teams.some((t) => t.members.length !== 2)) {
      throw new Error('royale: a duo is two players');
    }
    if (this.teams.length < 2) throw new Error('royale: a game needs two teams or more');
    if (this.duos && options.royale.battlefieldMax < 6) {
      throw new Error('royale: duos need three teams a battlefield, never one left alone');
    }
    // The opening: each team chooses its castles and places the opening guns on its own board.
    this.boards = this.teams.map((team) =>
      this.board(
        'home',
        [...team.members],
        team.members.map(() => null),
        { tick: 0, round: 0, phase: 'intermission' },
      ),
    );
    this.planNext(0);
  }

  /**
   * The battlefields the next battle is fought on, each the game's players by seat: decided as
   * the round before it is resolved, the standings final then, so that a page knows its next board
   * a whole cannon phase ahead and can make its looks in good time (docs/BATTLE_ROYALE.md §6.2).
   * Null once the game is over.
   */
  get nextBattlefields(): readonly (readonly number[])[] | null {
    return this.next;
  }

  /**
   * A board of these players as it will be laid out — its terrain and islands, nothing on them —
   * for a page to make the next board's looks before it exists. Touches nothing of the game.
   */
  preview(members: readonly number[]): MatchState {
    const teams = this.boardTeams(members);
    return buildBoard({
      seed: this.seed,
      ruleset: this.ruleset,
      terrainConfig: this.options.terrainConfig,
      royale: this.options.royale,
      island: this.island,
      duos: this.duos,
      seats: members.map((id, i) => ({
        orientation: (this.players[id] as RoyalePlayer).orientation,
        carry: null,
        name: (this.options.entrants[id] as RoyaleEntrant).name,
        isBot: (this.options.entrants[id] as RoyaleEntrant).isBot,
        special: null,
        team: teams[i] as number,
      })),
      tick: 0,
      round: 0,
      phase: 'intermission',
      pendingPhase: null,
      phaseEndTick: 0,
    });
  }

  /**
   * The next battle's battlefields, from the standings after `round`'s resolution: dealt in
   * teams, a team's members side by side in their order (§8.2).
   */
  private planNext(round: number): void {
    const ranked = rank(this.seed, round, this.standings(this.aliveTeams)).map((t) => t.id);
    const size = this.duos ? 2 : 1;
    const groups = group(
      this.seed,
      round + 1,
      this.options.royale.grouping,
      Math.floor(this.options.royale.battlefieldMax / size),
      ranked,
      this.met,
    );
    this.next = groups.map((g) => g.flatMap((team) => (this.teams[team] as RoyaleTeam).members));
  }

  /** Teams as the ranking reads them: their members' points summed, an out partner's kept. */
  private standings(teams: readonly RoyaleTeam[]): (Ranked & { team: RoyaleTeam })[] {
    return teams.map((team) => {
      let score = 0;
      let lastPoints = 0;
      for (const id of team.members) {
        const player = this.players[id] as RoyalePlayer;
        score += player.score;
        lastPoints += player.lastPoints;
      }
      return { id: team.id, score, lastPoints, team };
    });
  }

  /** Each seat's team on a board of these players, counted from 0 as the teams first sit. */
  private boardTeams(members: readonly number[]): number[] {
    const order: number[] = [];
    return members.map((id) => {
      const team = (this.players[id] as RoyalePlayer).team;
      if (!order.includes(team)) order.push(team);
      return order.indexOf(team);
    });
  }

  /** The game's clock: its boards', or where it stood as the game ended. */
  get tick(): number {
    return this.boards[0]?.state.tick ?? this.ended.tick;
  }

  get round(): number {
    return this.boards[0]?.state.round ?? this.ended.round;
  }

  private ended = { tick: 0, round: 0 };

  private ticks(ms: number): number {
    return Math.ceil((ms * this.ruleset.tickRateHz) / 1000);
  }

  /** The tick every own board was through its cannon phase, waiting for its battle; else null. */
  private heldSince: number | null = null;

  /**
   * The tick the last resolution's outs take effect and the own boards are released, from that
   * resolution until then; else null (§9.3). Always null without the standings.
   */
  private releaseAt: number | null = null;
  /** The boards of those out, kept through the standings and taken down at the release. */
  private doomed: Board[] = [];
  /** The game decided at the last resolution, ended at the release. */
  private finishing = false;

  /** The tick the last resolution's outs take effect (`standings.release`); null between. */
  get release(): number | null {
    return this.releaseAt;
  }

  /** The players still in. */
  get alive(): RoyalePlayer[] {
    return this.players.filter((p) => p.out === null);
  }

  /** The teams still in: a member still in. */
  get aliveTeams(): RoyaleTeam[] {
    return this.teams.filter((t) => t.out === null);
  }

  /**
   * The players still in, best first, as the leaderboard of `round` orders them: their teams
   * ranked as the cut ranks them, a team's members together in its order. For a room choosing who
   * takes it over (BATTLE_ROYALE §11.4): anyone out at that round's resolution is not among them.
   */
  ranking(round: number): number[] {
    return rank(this.seed, round, this.standings(this.aliveTeams)).flatMap(({ team }) =>
      team.members.filter((id) => (this.players[id] as RoyalePlayer).out === null),
    );
  }

  /** A fingerprint of the game so far: every board taken down, and the standings. */
  get hash(): string {
    let h = this.digest;
    for (const board of this.boards) h = fold(h, hashMatchState(board.state));
    for (const p of this.players) h = fold(h, `${p.score}:${p.out?.round ?? -1}:${p.place ?? 0}`);
    return h.toString(16).padStart(8, '0');
  }

  /** The board a player is on, and their seat there. */
  seatOf(player: number): { board: Board; seat: number } | null {
    for (const board of this.boards) {
      const seat = board.members.indexOf(player);
      if (seat >= 0) return { board, seat };
    }
    return null;
  }

  private board(
    kind: BoardKind,
    members: number[],
    carries: (PlayerCarry | null)[],
    clock: {
      tick: number;
      round: number;
      phase: MatchState['phase'];
      pendingPhase?: MatchState['pendingPhase'];
      phaseEndTick?: number;
    },
  ): Board {
    const options = this.options;
    const teams = this.boardTeams(members);
    const seats: BoardSeat[] = members.map((id, i) => {
      const entrant = options.entrants[id] as RoyaleEntrant;
      return {
        orientation: (this.players[id] as RoyalePlayer).orientation,
        carry: carries[i] ?? null,
        name: entrant.name,
        isBot: entrant.isBot,
        special: entrant.special,
        team: teams[i] as number,
        gameId: id,
      };
    });
    const build = (from: BoardSeat[]): MatchState =>
      buildBoard({
        seed: this.seed,
        ruleset: this.ruleset,
        terrainConfig: options.terrainConfig,
        royale: options.royale,
        island: this.island,
        duos: this.duos,
        seats: from,
        tick: clock.tick,
        round: clock.round,
        phase: clock.phase,
        pendingPhase: clock.pendingPhase ?? null,
        phaseEndTick: clock.phaseEndTick ?? 0,
      });
    const state = build(seats);
    if (options.checkMoves === true && carries.some((c) => c !== null)) {
      const again = build(
        seats.map((seat, i) => ({ ...seat, carry: carryOut(state, i, members) })),
      );
      if (hashMatchState(again) !== hashMatchState(state)) {
        throw new Error(`royale: a move did not carry its players whole (tick ${clock.tick})`);
      }
      seats.forEach((seat, i) => {
        if (
          seat.carry !== null &&
          JSON.stringify(carryOut(state, i, members)) !== JSON.stringify(seat.carry)
        ) {
          throw new Error(`royale: player ${members[i]} came out of a move changed`);
        }
      });
    }
    return { id: this.nextBoardId++, kind, state, members };
  }

  /**
   * The whole game as plain data (docs/BATTLE_ROYALE.md §11.5, BRH2), for a successor's app to
   * run on from where it stands: `Royale.restore` of it steps on exactly as this game would, fed
   * the same actions. Taken between steps, the coordinator's own actions of the last step applied.
   */
  save(): RoyaleSave {
    const options = this.options;
    const out = (o: RoyalePlayer['out']): RoyalePlayer['out'] => (o === null ? null : { ...o });
    return {
      version: 1,
      seed: this.seed,
      ruleset: options.ruleset,
      terrain: options.terrainConfig,
      royale: options.royale,
      entrants: options.entrants.map((e) => ({
        name: e.name,
        isBot: e.isBot,
        special: e.special,
        ...(e.team === undefined ? {} : { team: e.team }),
      })),
      players: this.players.map((p) => ({
        score: p.score,
        lastPoints: p.lastPoints,
        out: out(p.out),
        place: p.place,
      })),
      teams: this.teams.map((t) => ({ out: out(t.out), place: t.place })),
      boards: this.boards.map((b) => ({
        id: b.id,
        kind: b.kind,
        members: [...b.members],
        snapshot: captureSnapshot(b.state),
      })),
      winner: this.winner,
      winningTeam: this.winningTeam,
      finished: this.finished,
      resolving: this.resolving,
      began: [...this.began],
      met: [...this.met].map(([team, opponents]) => [team, [...opponents]]),
      next: this.next?.map((g) => [...g]) ?? null,
      nextBoardId: this.nextBoardId,
      digest: this.digest,
      ended: { ...this.ended },
      heldSince: this.heldSince,
      releaseAt: this.releaseAt,
      doomed: this.doomed.map((b) => b.id),
      finishing: this.finishing,
      ...(this.credits.size === 0 ? {} : { credits: [...this.credits] }),
    };
  }

  /**
   * A game saved by `save`, as it stood (BRH2): the players, teams and island made again from the
   * entrants and the seed as the game first made them, each board laid out from its members as a
   * page lays one out and its snapshot put over it, then the coordinator's fields. What only the
   * driver knows — when to regroup, whether moves are checked — is given afresh.
   */
  static restore(
    save: RoyaleSave,
    options: Pick<RoyaleOptions, 'mayRegroup' | 'checkMoves'> = {},
  ): Royale {
    const royale = new Royale({
      seed: save.seed,
      ruleset: save.ruleset,
      terrainConfig: save.terrain,
      royale: save.royale,
      entrants: save.entrants.map(({ team, ...e }) => ({
        ...e,
        ...(team === undefined ? {} : { team }),
      })),
      ...options,
    });
    if (royale.players.length !== save.players.length) {
      throw new Error('royale: a save whose players are not its entrants');
    }
    save.players.forEach((saved, id) => {
      const player = royale.players[id] as RoyalePlayer;
      player.score = saved.score;
      player.lastPoints = saved.lastPoints;
      player.out = saved.out === null ? null : { ...saved.out };
      player.place = saved.place;
    });
    save.teams.forEach((saved, id) => {
      const team = royale.teams[id];
      if (team === undefined) throw new Error('royale: a save whose teams are not its entrants');
      team.out = saved.out === null ? null : { ...saved.out };
      team.place = saved.place;
    });
    royale.boards = save.boards.map((saved) => {
      const board = royale.board(
        saved.kind,
        [...saved.members],
        saved.members.map(() => null),
        { tick: 0, round: 0, phase: 'intermission' },
      );
      applySnapshot(board.state, saved.snapshot);
      return { ...board, id: saved.id };
    });
    royale.winner = save.winner;
    royale.winningTeam = save.winningTeam;
    royale.finished = save.finished;
    royale.resolving = save.resolving;
    royale.began = [...save.began];
    royale.met = new Map(save.met.map(([team, opponents]) => [team, new Set(opponents)]));
    royale.next = save.next?.map((g) => [...g]) ?? null;
    royale.nextBoardId = save.nextBoardId;
    royale.digest = save.digest;
    royale.ended = { ...save.ended };
    royale.heldSince = save.heldSince;
    royale.releaseAt = save.releaseAt;
    royale.doomed = save.doomed.map((id) => {
      const board = royale.boards.find((b) => b.id === id);
      if (board === undefined) throw new Error(`royale: a save dooming board ${id}, not in it`);
      return board;
    });
    royale.finishing = save.finishing;
    royale.credits = new Map(save.credits ?? []);
    return royale;
  }

  /** Advances every board one tick, then makes whatever moves are due. */
  step(): RoyaleStep {
    const result: RoyaleStep = {
      events: new Map(),
      removed: [],
      added: [],
      out: [],
      resolved: null,
      actions: new Map(),
      released: false,
    };
    if (this.finished) return result;
    for (const board of this.boards) {
      step(board.state);
      const events = drainEvents(board.state);
      result.events.set(board.id, events);
      for (const event of events) {
        if (event.kind !== 'ghost_struck' || event.ghost.owner >= 0) continue;
        const owner = event.ghost.ownerGame;
        if (owner === undefined || event.destroyed.length === 0) continue;
        this.credits.set(owner, (this.credits.get(owner) ?? 0) + event.destroyed.length);
      }
    }
    // Kept for when the last boards are taken down.
    const clock = this.boards[0]?.state;
    if (clock !== undefined) this.ended = { tick: clock.tick, round: clock.round };
    if (this.releaseAt !== null && this.tick >= this.releaseAt) this.takeEffect(result);
    if (this.finished) return result;
    this.splitBattlefields(result);
    this.resolve(result);
    if (!this.finished) this.regroup(result);
    return result;
  }

  /**
   * The coordinator's own actions from a step (`RoyaleStep.actions`), applied to their boards: by
   * whoever drives them, before the next step, as that tick's along with the people's. Never
   * refused: one that is would leave a board held for good.
   */
  applyOwn(actions: ReadonlyMap<number, readonly Action[]>): void {
    for (const [id, list] of actions) {
      const board = this.boards.find((b) => b.id === id);
      if (board === undefined)
        throw new Error(`royale: an action for board ${id}, not in the game`);
      for (const action of list) {
        const rejection = applyAction(board.state, action);
        if (rejection !== null) {
          throw new Error(`royale: board ${id} refused ${action.kind}: ${rejection}`);
        }
      }
    }
  }

  /**
   * The standings shown (§9.3): the outs of the last resolution take effect, their boards taken
   * down, and the game ends if it was decided there. The other boards were released at that
   * resolution already, to end their hold now.
   */
  private takeEffect(result: RoyaleStep): void {
    this.releaseAt = null;
    result.released = true;
    for (const board of this.doomed) if (this.boards.includes(board)) this.take(result, board);
    this.doomed = [];
    if (this.finishing) {
      this.finishing = false;
      for (const board of [...this.boards]) this.take(result, board);
      this.finished = true;
    }
  }

  /** A board of players out: taken down now, or at the release where the standings are shown. */
  private takeDown(result: RoyaleStep, board: Board): void {
    if (this.options.royale.standings === null) this.take(result, board);
    else if (!this.doomed.includes(board)) this.doomed.push(board);
  }

  /** A player carried out of a board, with the walls ghosts took for them elsewhere added. */
  private carry(state: MatchState, seat: number, members: readonly number[]): PlayerCarry {
    const carry = carryOut(state, seat, members);
    const id = members[seat] as number;
    const credit = this.credits.get(id);
    if (credit === undefined) return carry;
    this.credits.delete(id);
    return { ...carry, wallsDestroyed: carry.wallsDestroyed + credit };
  }

  private take(result: RoyaleStep, board: Board): void {
    this.digest = fold(this.digest, hashMatchState(board.state));
    this.boards = this.boards.filter((b) => b !== board);
    result.removed.push(board.id);
  }

  /**
   * A battlefield whose battle is over and its last shot down: each team home to its islands, a
   * player to theirs in Solo.
   */
  private splitBattlefields(result: RoyaleStep): void {
    for (const board of [...this.boards]) {
      const s = board.state;
      if (board.kind !== 'battlefield') continue;
      if (s.phase !== 'intermission' || s.pendingPhase !== 'build' || inFlight(s)) continue;
      const here: number[] = [];
      for (const id of board.members) {
        const team = (this.players[id] as RoyalePlayer).team;
        if (!here.includes(team)) here.push(team);
      }
      const opponents = new Map<number, Set<number>>(this.met as Map<number, Set<number>>);
      for (const team of here) opponents.set(team, new Set(here.filter((t) => t !== team)));
      this.met = opponents;
      if (this.resolving === null) {
        this.resolving = s.round;
        this.began = this.aliveTeams.map((t) => t.id);
      }
      for (const team of here) {
        const seats = board.members.flatMap((id, seat) =>
          (this.players[id] as RoyalePlayer).team === team ? [seat] : [],
        );
        const home = this.board(
          'home',
          seats.map((seat) => board.members[seat] as number),
          seats.map((seat) => this.carry(s, seat, board.members)),
          {
            tick: s.tick,
            round: s.round,
            phase: 'intermission',
            pendingPhase: 'build',
            // The build phase after the preparation pause.
            phaseEndTick: s.phaseEndTick + this.ticks(this.options.royale.homePauseMs),
          },
        );
        this.boards.push(home);
        result.added.push(home);
      }
      this.take(result, board);
    }
  }

  /**
   * Once every home board has resolved the round's build phase: who failed to seal is out, then
   * the cut leaves at most its target, lowest points first; one left, or none, ends the game. In
   * Duos a partner who failed is out alone, the team out once both are, and the cut and the end
   * count teams (§8.1).
   */
  private resolve(result: RoyaleStep): void {
    const round = this.resolving;
    if (round === null) return;
    // Every player of the round on a home board, past its build phase.
    if (this.boards.some((b) => b.kind === 'battlefield')) return;
    const pending = this.boards.some(
      (b) =>
        b.state.phase === 'build' ||
        (b.state.phase === 'intermission' && b.state.pendingPhase === 'build'),
    );
    if (pending) return;
    this.resolving = null;
    result.resolved = round;

    const failed = new Set<number>();
    for (const board of [...this.boards]) {
      board.members.forEach((id, seatId) => {
        const seat = board.state.players[seatId];
        const player = this.players[id] as RoyalePlayer;
        if (seat === undefined) return;
        // A partner out before, their island along with the team's: nothing more to count.
        if (player.out !== null) {
          player.lastPoints = 0;
          return;
        }
        player.lastPoints = seat.score - player.score;
        player.score = seat.score;
        if (seat.eliminated) failed.add(id);
      });
    }
    const teamOf = (id: number): RoyaleTeam =>
      this.teams[(this.players[id] as RoyalePlayer).team] as RoyaleTeam;
    // Teams with nobody left in: every member failed now or out before.
    const failing = this.aliveTeams.filter((team) =>
      team.members.every((id) => failed.has(id) || (this.players[id] as RoyalePlayer).out !== null),
    );
    // A partner out alone, the other playing on (Duos).
    for (const id of failed) {
      if (!failing.includes(teamOf(id))) this.playerOut(result, id, round, 'failed');
    }
    // Worst first, so the places they take run down from the last.
    for (const { team } of rank(this.seed, round, this.standings(failing)).reverse()) {
      this.teamOut(result, team, round, 'failed');
    }

    const target = cutTarget(this.options.royale, round, this.began.length);
    const survivors = rank(this.seed, round, this.standings(this.aliveTeams));
    for (const { team } of survivors.slice(Math.max(1, target)).reverse()) {
      this.teamOut(result, team, round, 'cut');
    }

    const left = this.aliveTeams;
    if (left.length <= 1) {
      // One left wins; none left, the best of those who began the round.
      const winner =
        left[0] ??
        (
          rank(
            this.seed,
            round,
            this.standings(this.began.map((id) => this.teams[id] as RoyaleTeam)),
          )[0] as { team: RoyaleTeam }
        ).team;
      this.finish(result, winner);
      this.hold(result, round);
      return;
    }
    this.planNext(round);
    this.hold(result, round);
  }

  /**
   * The standings after the last resolution (§9.2): `leadMs`, then the leaderboard, the short one
   * in the rounds before the first cut; at its end the outs take effect, and every board staying
   * is released with its intermission's banner after it (§9.6). Released at once, for every page
   * to know the tick from the resolution's commit.
   */
  private hold(result: RoyaleStep, round: number): void {
    const { standings, graceRounds } = this.options.royale;
    if (standings === null) return;
    const showMs = round <= graceRounds ? standings.graceShowMs : standings.showMs;
    this.releaseAt = this.tick + Math.max(1, this.ticks(standings.leadMs + showMs));
    if (this.finishing) return;
    const phaseEndTick = this.releaseAt + this.ticks(this.ruleset.phases.transitionBannerMs);
    for (const board of this.boards) {
      if (this.doomed.includes(board) || !board.state.royaleHeld) continue;
      result.actions.set(board.id, [{ kind: 'royale_release', player: 0, phaseEndTick }]);
    }
  }

  /** A player out while their partner plays on: placed only when the team goes out. */
  private playerOut(result: RoyaleStep, id: number, round: number, by: OutBy): void {
    const player = this.players[id] as RoyalePlayer;
    if (player.out !== null) return;
    player.out = { round, by };
    result.out.push(id);
  }

  /** A team out: its members still in with it, all of them placed, its board taken down. */
  private teamOut(result: RoyaleStep, team: RoyaleTeam, round: number, by: OutBy): void {
    if (team.out !== null) return;
    team.out = { round, by };
    team.place = this.aliveTeams.length + 1;
    for (const id of team.members) {
      this.playerOut(result, id, round, by);
      (this.players[id] as RoyalePlayer).place = team.place;
    }
    const seat = this.seatOf(team.members[0] as number);
    if (seat !== null) this.takeDown(result, seat.board);
  }

  private finish(result: RoyaleStep, team: RoyaleTeam): void {
    // A winner who went out with the rest in the same round is still the winner.
    team.place = 1;
    for (const id of team.members) (this.players[id] as RoyalePlayer).place = 1;
    const first = team.members.find((id) => (this.players[id] as RoyalePlayer).out === null);
    this.winner = first ?? (team.members[0] as number);
    this.winningTeam = team.id;
    this.next = null;
    // With the standings the boards are kept through them and the game ends at the release.
    if (this.options.royale.standings !== null) {
      this.finishing = true;
      return;
    }
    for (const board of [...this.boards]) this.take(result, board);
    this.finished = true;
  }

  /** Every home board through its cannon phase: the survivors dealt onto the next battlefields. */
  private regroup(result: RoyaleStep): void {
    if (this.resolving !== null || this.releaseAt !== null || this.boards.length === 0) return;
    const ready = this.boards.every(
      (b) =>
        b.kind === 'home' && b.state.phase === 'intermission' && b.state.pendingPhase === 'combat',
    );
    if (!ready) return;
    const clock = this.boards[0]?.state as MatchState;
    // Every page ready for its battlefield, or waited for long enough (`royale.battle`).
    this.heldSince ??= clock.tick;
    const waited = clock.tick - this.heldSince;
    if (this.options.mayRegroup?.(clock.round, waited) === false) return;
    this.heldSince = null;
    // The battle begins as the last of them would have begun it, and no sooner than the camera's
    // pull out onto the battlefield before its banner allows.
    const { battle } = this.options.royale;
    const phaseEndTick = Math.max(
      clock.tick + 1,
      clock.tick + this.ticks(battle.leadMs + this.ruleset.phases.transitionBannerMs),
      ...this.boards.map((b) => b.state.phaseEndTick),
    );
    // Decided at the resolution before (`planNext`): the same draw, the standings unchanged since.
    const groups = this.next ?? [];
    const homes = [...this.boards];
    const carries = new Map<number, PlayerCarry>();
    for (const home of homes) {
      home.members.forEach((id, seat) =>
        carries.set(id, this.carry(home.state, seat, home.members)),
      );
    }
    for (const home of homes) this.take(result, home);
    for (const members of groups) {
      const field = this.board(
        'battlefield',
        members,
        members.map((id) => carries.get(id) as PlayerCarry),
        {
          tick: clock.tick,
          round: clock.round,
          phase: 'intermission',
          pendingPhase: 'combat',
          phaseEndTick,
        },
      );
      this.boards.push(field);
      result.added.push(field);
    }
  }
}
