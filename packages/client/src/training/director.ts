import { leadOnShip } from '@bollfort/ai';
import type { TextKey } from '@bollfort/config';
import {
  Structure,
  canPlaceAnyCannon,
  currentPieceId,
  pieceCells,
  type Action,
  type MatchEvent,
  type MatchState,
  type Ship,
} from '@bollfort/sim';

import type { TutorialCard } from '../tutorial/director.js';
import type { MatchDirector } from '../tutorial/session.js';
import { YOU, castleAt, tileIndex } from './board.js';
import { TRAINING_LAYOUT, TRAINING_TIMING, type Tile, type TrainingLayout } from './layout.js';

/**
 * The campaign's training's script (docs/CAMPAIGN_TUTORIAL.md §4–5): which step it is at, what its
 * card says, what is pointed at, and which of your moves are let through. Pure — the match in,
 * cards out — so the whole training is played through in a test (`director.test.ts`) with no page.
 * The fleet is played by the level's own script, in the simulation; the director only holds the
 * clocks and lets them go.
 *
 * As the tutorial's (`tutorial/director.ts`): a **note** holds the match still until Continue; a
 * **task** lets it run until done, its phase's clock held well ahead and let go once it is; a move
 * other than the task's is refused before it reaches the rules; no task is interrupted by a note.
 */

export type TrainingStep =
  // Round 1's battle, as the training opens: three ships, your wall broken and frozen.
  | 'welcome'
  | 'fleet'
  | 'threat'
  | 'sink'
  // Round 1's build phase: the two gaps; two transports landing; one group walled in.
  | 'repair'
  | 'ice'
  | 'ashore'
  | 'landing'
  | 'wallIn'
  | 'walledIn'
  | 'settle'
  // Every cannon phase.
  | 'cannons'
  // Round 2's battle: the lone castle taken, watched close; then the rest beaten.
  | 'siege'
  | 'fallen'
  | 'clear'
  // The level cleared: the retreat, and what is only told.
  | 'retreat'
  | 'won'
  | 'outlast'
  | 'continues'
  | 'upgrades'
  // Between steps: the phase let run to its end.
  | 'between'
  | 'done';

/** Where the camera should be: the whole board, or close on a tile. */
export type TrainingCamera = 'board' | (Tile & { zoom: number });

interface StepSpec {
  kind: 'note' | 'task' | 'none';
  /** Whether the phase's clock is held while the step lasts: every task's, and some waits. */
  hold: boolean;
  /** Whether the card has a hint line. */
  hint?: boolean;
  /** Close on the lone castle, for what befalls it. */
  close?: boolean;
}

const STEPS: Record<TrainingStep, StepSpec> = {
  welcome: { kind: 'note', hold: true },
  fleet: { kind: 'note', hold: true },
  threat: { kind: 'note', hold: true },
  sink: { kind: 'task', hold: true, hint: true },
  repair: { kind: 'task', hold: true },
  ice: { kind: 'task', hold: true },
  ashore: { kind: 'none', hold: true },
  landing: { kind: 'note', hold: true },
  wallIn: { kind: 'task', hold: true },
  walledIn: { kind: 'note', hold: true },
  settle: { kind: 'none', hold: true },
  cannons: { kind: 'task', hold: true },
  siege: { kind: 'none', hold: true, close: true },
  fallen: { kind: 'note', hold: true, close: true },
  clear: { kind: 'task', hold: true, hint: true },
  retreat: { kind: 'none', hold: false },
  won: { kind: 'note', hold: false },
  outlast: { kind: 'note', hold: false },
  continues: { kind: 'note', hold: false },
  upgrades: { kind: 'note', hold: false },
  between: { kind: 'none', hold: false },
  done: { kind: 'none', hold: false },
};

/** Where each note leads once read. */
const AFTER: Partial<Record<TrainingStep, TrainingStep>> = {
  welcome: 'fleet',
  fleet: 'threat',
  threat: 'sink',
  landing: 'wallIn',
  walledIn: 'settle',
  fallen: 'clear',
  won: 'outlast',
  outlast: 'continues',
  continues: 'upgrades',
  upgrades: 'done',
};

/** The placement tasks, each by the tiles its piece must cover. */
type Placing = 'repair' | 'ice' | 'wallIn';

/** The tasks in which a piece is placed and turned, for the hint by the cursor. */
const PLACING: ReadonlySet<TrainingStep> = new Set<Placing>(['repair', 'ice', 'wallIn']);

/** The tasks of firing, for the lead's help. */
const FIRING: ReadonlySet<TrainingStep> = new Set(['sink', 'clear']);

/** The steps once the level is cleared. */
const ENDING: ReadonlySet<TrainingStep> = new Set([
  'retreat',
  'won',
  'outlast',
  'continues',
  'upgrades',
  'done',
]);

/** How close the camera comes onto the lone castle as it falls. */
const CLOSE_ZOOM = 2.6;

/** How far ahead of the match the clocks are held. */
const HELD_SECONDS = 60;

/** The four ways a grunt faces, clockwise from north (`FACINGS` in the simulation). */
const AHEAD = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

export class TrainingDirector implements MatchDirector {
  /** The step the training is at. */
  step: TrainingStep = 'welcome';
  /** The battle under way, 1 or 2. */
  private battle: number;
  /** Your shots this task that struck no ship, for the lead's help. */
  private misses = 0;
  /** The tick the lone castle fell, for the camera's look at it before its card. */
  private fellAt: number | null = null;
  /** Ships sunk this battle, for the first task's count. */
  private sunk = 0;
  /** What the last task is against: the ships and grunts left as it opened. */
  private enemies = 0;
  /** Guns to place as the cannon phase opened, for its count. */
  private toPlace = 0;
  private readonly tickRate: number;

  constructor(
    state: MatchState,
    private readonly layout: TrainingLayout = TRAINING_LAYOUT,
    private readonly timing: typeof TRAINING_TIMING = TRAINING_TIMING,
  ) {
    this.tickRate = state.ruleset.tickRateHz;
    // The board opens inside round 1's battle, its opening long drained.
    this.battle = state.phase === 'combat' ? state.round : 0;
  }

  private go(step: TrainingStep): void {
    this.step = step;
    this.misses = 0;
  }

  /** Whether the training has played through, its last window due. */
  get finished(): boolean {
    return this.step === 'done';
  }

  /** Whether the match is held still for a note to be read. */
  get holding(): boolean {
    return STEPS[this.step].kind === 'note';
  }

  /** Whether the person's moves are open: only in a task, so no ghost hangs under a note. */
  get inputOpen(): boolean {
    return STEPS[this.step].kind === 'task';
  }

  /** Whether the cursor shows how a piece is turned, by mouse or controller. */
  get turnHint(): boolean {
    return PLACING.has(this.step);
  }

  /** Whether the end's celebration may come: only once the level is cleared. */
  get celebrating(): boolean {
    return ENDING.has(this.step);
  }

  /** A note read: on to what follows it. */
  continue(state: MatchState): void {
    if (!this.holding) return;
    const next = AFTER[this.step];
    if (next === undefined) return;
    this.go(next);
    if (next === 'clear') this.enemies = this.enemiesLeft(state);
    // A note read may leave a task already done: nothing to wait for.
    this.settled(state);
  }

  /**
   * The retreat played out on the screen, the match over: why it was won, the threat bar again, and
   * then what is only told.
   */
  retreated(): void {
    if (this.step === 'retreat') this.go('won');
  }

  /**
   * Whether the HUD's threat bar is pointed at: as it is first explained, and as the win is put down
   * to it (the user's, 2026-12-02: the bar was never explained).
   */
  get pointsAtThreat(): boolean {
    return this.step === 'threat' || this.step === 'won';
  }

  /** Before each tick the match takes: the phase's clock held, or let go. */
  before(state: MatchState): Action[] {
    // Never an intermission's: a task's last move may have ended its phase inside the action
    // (the last gun placed), and the pause and banner run their own length.
    if (STEPS[this.step].hold && state.phase !== 'intermission') {
      state.phaseEndTick = Math.max(state.phaseEndTick, state.tick + HELD_SECONDS * this.tickRate);
      return [];
    }
    if (this.step !== 'between') return [];
    if (state.phase === 'combat' && state.phaseEndTick > state.tick)
      state.phaseEndTick = state.tick;
    if (state.phase === 'build' && state.phaseEndTick > state.tick) {
      // The overtime is for a clock run out, and none ran: the round resolves now.
      state.overtime = true;
      state.phaseEndTick = state.tick;
    }
    return [];
  }

  /** After each tick, with its events: what they finish, and what follows. */
  after(state: MatchState, events: readonly MatchEvent[]): void {
    let impacts = 0;
    let hits = 0;
    for (const event of events) {
      switch (event.kind) {
        case 'phase_changed':
          this.phaseChanged(state, event.phase);
          break;
        case 'shot_impact':
          impacts++;
          break;
        case 'ship_hit':
          hits++;
          break;
        case 'ship_sunk':
          this.sunk++;
          break;
        case 'castle_taken':
          this.fellAt = state.tick;
          break;
        case 'piece_placed':
          if (event.player === YOU && this.step === 'wallIn') this.go('walledIn');
          break;
        case 'game_over':
          this.go('retreat');
          break;
        default:
          break;
      }
    }
    if (FIRING.has(this.step)) this.misses += Math.max(0, impacts - hits);
    this.settled(state);
  }

  /** A phase opening: the task it brings. */
  private phaseChanged(state: MatchState, phase: MatchState['phase']): void {
    if (phase === 'cannon_place') {
      this.toPlace = state.players[YOU]!.cannonsToPlace;
      this.go('cannons');
    } else if (phase === 'combat') {
      this.battle++;
      this.sunk = 0;
      this.go(this.battle === 2 ? 'siege' : 'between');
    } else if (phase === 'build') {
      this.go(this.battle === 1 ? 'repair' : 'between');
    }
  }

  /** Whatever the board now says is done, moved on from. */
  private settled(state: MatchState): void {
    const fleet = state.campaign;
    if (fleet === null) return;
    switch (this.step) {
      case 'sink':
        if (fleet.ships.length === 0) this.go('between');
        break;
      case 'repair':
        if (this.layout.breaks.every((t) => this.wallAt(state, t))) this.go('ice');
        break;
      case 'ice':
        if (castleAt(state, this.layout.mainCastle)?.enclosed === true) this.go('ashore');
        break;
      case 'ashore':
        // Every soldier ashore, the old ring's inside it at its castle and clear of its gap.
        if (
          fleet.gruntsLeft <= 0 &&
          fleet.grunts.length > 0 &&
          !fleet.grunts.some((g) => this.inGap(g.x, g.y)) &&
          this.facingCastle(state, this.layout.ringCastle)
        ) {
          this.go('landing');
        }
        break;
      case 'settle':
        // One stands facing the lone castle, its blow to come in the next battle.
        if (this.facingCastle(state, this.layout.loneCastle)) this.go('between');
        break;
      case 'cannons':
        if (
          state.players[YOU]!.cannonsToPlace === 0 ||
          !canPlaceAnyCannon(state, YOU) ||
          state.phase !== 'cannon_place'
        ) {
          this.go('between');
        }
        break;
      case 'siege':
        // The castle seen to fall, and a moment more, before it is explained.
        if (
          this.fellAt !== null &&
          state.tick - this.fellAt >= Math.ceil((this.timing.lookMs * this.tickRate) / 1000)
        ) {
          this.go('fallen');
        }
        break;
      default:
        break;
    }
  }

  private wallAt(state: MatchState, tile: Tile): boolean {
    return state.structure[tileIndex(state, tile)] === Structure.Wall;
  }

  private inGap(x: number, y: number): boolean {
    return this.layout.openGap.some((t) => t.x === x && t.y === y);
  }

  /** Whether a grunt stands beside the castle at `at`, facing it. */
  private facingCastle(state: MatchState, at: Tile): boolean {
    const castle = castleAt(state, at);
    if (castle === undefined || state.campaign === null) return false;
    return state.campaign.grunts.some((g) => {
      const [dx, dy] = AHEAD[g.facing] ?? [0, 0];
      const x = g.x + dx;
      const y = g.y + dy;
      return x >= castle.x && x < castle.x + castle.w && y >= castle.y && y < castle.y + castle.h;
    });
  }

  /** Ships afloat and grunts ashore. */
  private enemiesLeft(state: MatchState): number {
    return (state.campaign?.ships.length ?? 0) + (state.campaign?.grunts.length ?? 0);
  }

  /** The tiles each placement task's piece must cover, any one of them where there are several. */
  private placements(step: Placing): readonly (readonly Tile[])[] {
    if (step === 'repair') return [this.layout.breaks];
    if (step === 'wallIn') return [this.layout.openGap];
    return this.layout.aroundIce;
  }

  /**
   * Whether one of your moves is let through to the rules: only the task's, and nothing while a
   * note is up. A gun in a cannon phase; a shot anywhere in a battle — at the ships, at the
   * soldiers on your own land; a piece only on the placement of the moment, exactly, so none is laid
   * where more pieces would be needed to close the gap (the user's play-through, 2026-12-02).
   */
  allows(state: MatchState, action: Action): boolean {
    if (!this.inputOpen) return false;
    switch (action.kind) {
      case 'place_cannon':
        return this.step === 'cannons' && action.special !== true;
      case 'fire':
        return state.phase === 'combat' && FIRING.has(this.step);
      case 'place_piece': {
        if (!PLACING.has(this.step)) return false;
        const cells = pieceCells(currentPieceId(state, action.player), action.rotation).map(
          ([dx, dy]) => (action.y + dy) * state.width + action.x + dx,
        );
        return this.placements(this.step as Placing).some(
          (tiles) =>
            tiles.length === cells.length &&
            tiles.every((tile) => cells.includes(tileIndex(state, tile))),
        );
      }
      default:
        return false;
    }
  }

  /** The ship nearest sinking, the lowest id first, for the lead's help. */
  private target(state: MatchState): Ship | null {
    if (state.campaign === null) return null;
    const ships = [...state.campaign.ships];
    ships.sort((a, b) => b.hits - a.hits || a.id - b.id);
    return ships[0] ?? null;
  }

  /**
   * What the board points at: the placement to make, or — once three shots have missed — where to
   * aim for the next to meet a ship, as a bot would lead it.
   */
  marks(state: MatchState): readonly Tile[] {
    if (PLACING.has(this.step)) {
      const [first] = this.placements(this.step as Placing);
      return (first ?? []).filter((tile) => !this.wallAt(state, tile));
    }
    if (!FIRING.has(this.step) || this.misses < this.timing.missesBeforeHelp) return [];
    const ship = this.target(state);
    if (ship === null) return [];
    const lead = leadOnShip(state, YOU, ship);
    return lead === null ? [] : [{ x: lead.x, y: lead.y }];
  }

  /** The card for the moment, or none: while a phase's banner has the screen, or between. */
  card(state: MatchState): TutorialCard | null {
    const spec = STEPS[this.step];
    if (spec.kind === 'none') return null;
    if (spec.kind === 'task' && state.phase === 'intermission') return null;
    const key = `training.${this.step}`;
    const progress = this.progress(state);
    return {
      kind: spec.kind,
      title: `${key}.title` as TextKey,
      body: `${key}.body` as TextKey,
      ...(spec.hint === true ? { hint: `${key}.hint` as TextKey } : {}),
      ...(progress === null ? {} : { progress }),
    };
  }

  private progress(state: MatchState): { done: number; of: number } | null {
    if (this.step === 'cannons') {
      const of = Math.max(1, this.toPlace);
      return { done: Math.min(of, of - state.players[YOU]!.cannonsToPlace), of };
    }
    if (this.step === 'sink') {
      const of = this.layout.script.ships.filter((s) => s.round === 0).length;
      return { done: Math.min(of, this.sunk), of };
    }
    if (this.step === 'clear') {
      const of = Math.max(1, this.enemies);
      return { done: Math.min(of, of - this.enemiesLeft(state)), of };
    }
    return null;
  }

  /** Where the camera should be for the moment: close on the lone castle for its fall. */
  camera(): TrainingCamera {
    if (STEPS[this.step].close !== true) return 'board';
    const { x, y } = this.layout.loneCastle;
    // Closer than the tutorial's look at an island: the one scene the player must not miss.
    return { x: x + 1, y: y + 1, zoom: CLOSE_ZOOM };
  }
}
