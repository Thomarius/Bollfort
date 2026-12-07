import type { RoyaleConfig, Ruleset, TerrainConfig, TowerVariant } from '@bollfort/config';
import {
  buildBoard,
  carryOut,
  dealOrientations,
  drainEvents,
  generateIsland,
  hashMatchState,
  inFlight,
  step,
  type BoardSeat,
  type GeneratedIsland,
  type MatchEvent,
  type MatchState,
  type Orientation,
  type PlayerCarry,
} from '@bollfort/sim';

import { cutTarget, group, rank, type Opponents } from './rules.js';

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
  orientation: Orientation;
  /** Points over the whole game, as of the last resolution. */
  score: number;
  lastPoints: number;
  out: { round: number; by: OutBy } | null;
  /** Place at the end, 1 the winner; set as a player goes out and at the end. */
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
}

/** A game's rules made a board's: one life, no round cap, no end of its own, one player or more. */
export function boardRuleset(ruleset: Ruleset): Ruleset {
  return {
    ...ruleset,
    players: { min: 1, max: 8 },
    elimination: { ...ruleset.elimination, continues: 0 },
    scoring: { ...ruleset.scoring, maxRounds: null },
    royale: true,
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
  boards: Board[] = [];
  /** The players who won, once the game is over; more than one never. */
  winner: number | null = null;
  finished = false;
  /** The round whose resolutions are awaited on the home boards, or null between. */
  private resolving: number | null = null;
  /** Who began the round being resolved. */
  private began: number[] = [];
  private met: Opponents = new Map();
  /** The next battle's battlefields, decided at the resolution before it; null once over. */
  private next: number[][] | null = null;
  private nextBoardId = 0;
  private digest = 0x811c9dc5;
  private readonly island: GeneratedIsland;

  constructor(private readonly options: RoyaleOptions) {
    this.seed = options.seed;
    this.ruleset = boardRuleset(options.ruleset);
    this.island = generateIsland(options.terrainConfig, options.seed);
    const orientations = dealOrientations(options.seed, options.entrants.length);
    this.players = options.entrants.map((entrant, id) => ({
      id,
      name: entrant.name,
      isBot: entrant.isBot,
      orientation: orientations[id] as Orientation,
      score: 0,
      lastPoints: 0,
      out: null,
      place: null,
    }));
    if (this.players.length < 2) throw new Error('royale: a game needs two players or more');
    // The opening: each player chooses a castle and places the opening guns on their own board.
    this.boards = this.players.map((player) =>
      this.board('home', [player.id], [null], { tick: 0, round: 0, phase: 'intermission' }),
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
    return buildBoard({
      seed: this.seed,
      ruleset: this.ruleset,
      terrainConfig: this.options.terrainConfig,
      royale: this.options.royale,
      island: this.island,
      seats: members.map((id) => ({
        orientation: (this.players[id] as RoyalePlayer).orientation,
        carry: null,
        name: (this.options.entrants[id] as RoyaleEntrant).name,
        isBot: (this.options.entrants[id] as RoyaleEntrant).isBot,
        special: null,
      })),
      tick: 0,
      round: 0,
      phase: 'intermission',
      pendingPhase: null,
      phaseEndTick: 0,
    });
  }

  /** The next battle's battlefields, from the standings after `round`'s resolution. */
  private planNext(round: number): void {
    const ranked = rank(this.seed, round, this.alive).map((p) => p.id);
    this.next = group(
      this.seed,
      round + 1,
      this.options.royale.grouping,
      this.options.royale.battlefieldMax,
      ranked,
      this.met,
    );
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

  /** The players still in. */
  get alive(): RoyalePlayer[] {
    return this.players.filter((p) => p.out === null);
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
    const seats: BoardSeat[] = members.map((id, i) => {
      const entrant = options.entrants[id] as RoyaleEntrant;
      return {
        orientation: (this.players[id] as RoyalePlayer).orientation,
        carry: carries[i] ?? null,
        name: entrant.name,
        isBot: entrant.isBot,
        special: entrant.special,
      };
    });
    const build = (from: BoardSeat[]): MatchState =>
      buildBoard({
        seed: this.seed,
        ruleset: this.ruleset,
        terrainConfig: options.terrainConfig,
        royale: options.royale,
        island: this.island,
        seats: from,
        tick: clock.tick,
        round: clock.round,
        phase: clock.phase,
        pendingPhase: clock.pendingPhase ?? null,
        phaseEndTick: clock.phaseEndTick ?? 0,
      });
    const state = build(seats);
    if (options.checkMoves === true && carries.some((c) => c !== null)) {
      const again = build(seats.map((seat, i) => ({ ...seat, carry: carryOut(state, i) })));
      if (hashMatchState(again) !== hashMatchState(state)) {
        throw new Error(`royale: a move did not carry its players whole (tick ${clock.tick})`);
      }
      seats.forEach((seat, i) => {
        if (
          seat.carry !== null &&
          JSON.stringify(carryOut(state, i)) !== JSON.stringify(seat.carry)
        ) {
          throw new Error(`royale: player ${members[i]} came out of a move changed`);
        }
      });
    }
    return { id: this.nextBoardId++, kind, state, members };
  }

  /** Advances every board one tick, then makes whatever moves are due. */
  step(): RoyaleStep {
    const result: RoyaleStep = {
      events: new Map(),
      removed: [],
      added: [],
      out: [],
      resolved: null,
    };
    if (this.finished) return result;
    for (const board of this.boards) {
      step(board.state);
      result.events.set(board.id, drainEvents(board.state));
    }
    // Kept for when the last boards are taken down.
    const clock = this.boards[0]?.state;
    if (clock !== undefined) this.ended = { tick: clock.tick, round: clock.round };
    this.splitBattlefields(result);
    this.resolve(result);
    if (!this.finished) this.regroup(result);
    return result;
  }

  private take(result: RoyaleStep, board: Board): void {
    this.digest = fold(this.digest, hashMatchState(board.state));
    this.boards = this.boards.filter((b) => b !== board);
    result.removed.push(board.id);
  }

  /** A battlefield whose battle is over and its last shot down: each player home to their island. */
  private splitBattlefields(result: RoyaleStep): void {
    for (const board of [...this.boards]) {
      const s = board.state;
      if (board.kind !== 'battlefield') continue;
      if (s.phase !== 'intermission' || s.pendingPhase !== 'build' || inFlight(s)) continue;
      const opponents = new Map<number, Set<number>>(this.met as Map<number, Set<number>>);
      for (const id of board.members)
        opponents.set(id, new Set(board.members.filter((m) => m !== id)));
      this.met = opponents;
      if (this.resolving === null) {
        this.resolving = s.round;
        this.began = this.alive.map((p) => p.id);
      }
      board.members.forEach((id, seat) => {
        const home = this.board('home', [id], [carryOut(s, seat)], {
          tick: s.tick,
          round: s.round,
          phase: 'intermission',
          pendingPhase: 'build',
          // The build phase after the preparation pause.
          phaseEndTick: s.phaseEndTick + this.ticks(this.options.royale.homePauseMs),
        });
        this.boards.push(home);
        result.added.push(home);
      });
      this.take(result, board);
    }
  }

  /**
   * Once every home board has resolved the round's build phase: who failed to seal is out, then
   * the cut leaves at most its target, lowest points first; one left, or none, ends the game.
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

    const failed: number[] = [];
    for (const board of [...this.boards]) {
      const id = board.members[0] as number;
      const seat = board.state.players[0];
      const player = this.players[id] as RoyalePlayer;
      if (seat === undefined) continue;
      player.lastPoints = seat.score - player.score;
      player.score = seat.score;
      if (seat.eliminated) failed.push(id);
    }
    // Worst first, so the places they take run down from the last.
    const failing = rank(
      this.seed,
      round,
      failed.map((id) => this.players[id] as RoyalePlayer),
    ).reverse();
    for (const player of failing) this.out(result, player.id, round, 'failed');

    const target = cutTarget(this.options.royale, round, this.began.length);
    const survivors = rank(this.seed, round, this.alive);
    for (const player of survivors.slice(Math.max(1, target)).reverse()) {
      this.out(result, player.id, round, 'cut');
    }

    const left = this.alive;
    if (left.length <= 1) {
      // One left wins; none left, the best of those who began the round.
      const winner =
        left[0] ??
        (rank(
          this.seed,
          round,
          this.began.map((id) => this.players[id] as RoyalePlayer),
        )[0] as RoyalePlayer);
      this.finish(result, winner.id);
      return;
    }
    this.planNext(round);
  }

  private out(result: RoyaleStep, id: number, round: number, by: OutBy): void {
    const player = this.players[id] as RoyalePlayer;
    if (player.out !== null) return;
    player.out = { round, by };
    player.place = this.alive.length + 1;
    result.out.push(id);
    const seat = this.seatOf(id);
    if (seat !== null) this.take(result, seat.board);
  }

  private finish(result: RoyaleStep, winner: number): void {
    const player = this.players[winner] as RoyalePlayer;
    player.place = 1;
    // A winner who went out with the rest in the same round is still the winner.
    for (const board of [...this.boards]) this.take(result, board);
    this.winner = winner;
    this.finished = true;
    this.next = null;
  }

  /** Every home board through its cannon phase: the survivors dealt onto the next battlefields. */
  private regroup(result: RoyaleStep): void {
    if (this.resolving !== null || this.boards.length === 0) return;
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
    for (const home of homes) carries.set(home.members[0] as number, carryOut(home.state, 0));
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
