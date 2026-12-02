import {
  applyAction,
  drainEvents,
  step,
  type Action,
  type MatchEvent,
  type MatchState,
} from '@bollfort/sim';

import { TutorialDirector } from './director.js';
import { YOU } from './board.js';

/**
 * What a guided match's script does to it (the tutorial's, docs/TUTORIAL.md §5, and the campaign's
 * training's, docs/CAMPAIGN_TUTORIAL.md §5): holds it still for a note, lets your moves through
 * or not, makes the other side's before each tick, and reads what each tick brought.
 */
export interface MatchDirector {
  /** Whether the match is held still for a note to be read. */
  readonly holding: boolean;
  allows(state: MatchState, action: Action): boolean;
  before(state: MatchState): Action[];
  after(state: MatchState, events: readonly MatchEvent[]): void;
  /** A note read: on to what follows it. */
  continue(state: MatchState): void;
}

/**
 * A guided match, ticked as a local match is but with no bots: the director plays the other side
 * and holds the clocks, and stands between you and the rules. Never recorded, and no achievement
 * but its own is counted from it (docs/TUTORIAL.md §6): it is a lesson, not a match anyone played.
 */
export class DirectedMatch<D extends MatchDirector> {
  readonly humanPlayer = YOU;
  halted = false;
  private accumulator = 0;
  private readonly tickMs: number;
  private events: MatchEvent[] = [];

  constructor(
    readonly state: MatchState,
    readonly director: D,
  ) {
    this.tickMs = 1000 / state.ruleset.tickRateHz;
  }

  get tickFraction(): number {
    return Math.min(1, this.accumulator / this.tickMs);
  }

  get finished(): boolean {
    return this.state.phase === 'game_over';
  }

  /** Your move, if the script lets it through: refused ones never reach the rules. */
  submit(action: Action): void {
    if (this.halted || !this.director.allows(this.state, action)) return;
    applyAction(this.state, action);
  }

  /**
   * By real time, in the match's ticks; capped, as a local match's is, so a window left in the
   * background does not come back to a rush. A note stops it on the tick that brought it.
   */
  advance(elapsedMs: number): MatchEvent[] {
    // Held still while paused, or while a note is read.
    if (this.halted || this.director.holding) return [];
    this.accumulator += Math.min(elapsedMs, 250);
    while (this.accumulator >= this.tickMs && !this.director.holding) {
      this.accumulator -= this.tickMs;
      this.tick();
    }
    const events = this.events;
    this.events = [];
    return events;
  }

  /** A note read: the match goes on. */
  continue(): void {
    this.director.continue(this.state);
  }

  /** One tick: the other side's moves and the clocks, the step, and what it brought. */
  tick(): void {
    if (this.finished) return;
    for (const action of this.director.before(this.state)) applyAction(this.state, action);
    step(this.state);
    const fresh = drainEvents(this.state);
    this.events.push(...fresh);
    this.director.after(this.state, fresh);
  }
}

/** The tutorial's match (docs/TUTORIAL.md §5): its director plays the rival. */
export class TutorialMatch extends DirectedMatch<TutorialDirector> {
  constructor(state: MatchState) {
    super(state, new TutorialDirector(state));
  }
}
