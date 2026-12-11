import {
  applyAction,
  copyCampaign,
  copyRaid,
  inFlight,
  step,
  type MatchState,
  type Rng,
  type RoundResult,
} from '@bollfort/sim';

import { type Builder, type Strategy } from './building.js';
import { turnOrder } from './planning.js';

/**
 * A build phase played out before it is played (ARCHIVE 13zf, step 1).
 *
 * A bot's build phase depends on nothing but its own island, its pieces and its pace: no
 * shot lands in it (the intermission before it waits for the last), the pieces are a pure
 * function of the seed, and nobody else builds on a bot's island unless a person teammate
 * does. So a copy of the match, stepped with this bot's actions alone, ends the phase as the
 * match will — and the rules' own resolution scores it, so the outcome cannot disagree with
 * the game.
 *
 * A co-op team of bots on one island (the user's, 2026-11-29) plays out as one: every member's
 * builder in the copy, each laying its own pieces at its own pace, in the order the bots take
 * their turns on a tick, so the team's plan comes true piece for piece as a bot's alone does.
 */

/** A piece laid in a rollout: where, and on which tick. */
export interface Placement {
  /** Whose piece it is: in a team's rollout, the member laying it. */
  player: number;
  tick: number;
  x: number;
  y: number;
  rotation: number;
}

export interface Rollout {
  /** The pieces laid, in order. */
  placements: Placement[];
  /** This player's resolution of the round, or null if the match ended without one. */
  result: RoundResult | null;
  /** Every member's resolution, by member in the order given: the player's alone if solo. */
  results: (RoundResult | null)[];
  /** The copy of the match after the resolution: the wall swept, the guns rewarded. */
  board: MatchState;
}

/**
 * Plays `builder` through the coming or current build phase on a copy of `state`, from its
 * first tick or from the intermission before it, once no shot is left in the air.
 */
export function rollOutBuild(
  state: MatchState,
  playerId: number,
  builder: Builder,
  rng: Rng,
): Rollout | null {
  const run = RolloutRun.start(state, playerId, builder, rng);
  if (run === null) return null;
  for (let at = run.advance(); at === 'placed' || at === 'tried'; at = run.advance());
  return run.outcome();
}

/** A builder in a rollout: the player it builds for and its own stream. */
export interface RolloutMember {
  id: number;
  builder: Builder;
  rng: Rng;
}

/**
 * A rollout that can be advanced a piece at a time, so its work can be spread over ticks,
 * and branched where its builder halts (`Builder.halted`), so strategies sharing a start
 * play it once.
 *
 * Every player but its members is out of the match in the copy: they lay nothing in it, so a
 * teammate would fail there who will not in the match, and spend the team's life this player's
 * failure would have spent. Out, they share nothing with this player's outcome.
 */
export class RolloutRun {
  /** The member next to take its turn on the board's tick: past those who took it already. */
  private turn = 0;

  private constructor(
    private readonly board: MatchState,
    private readonly members: readonly RolloutMember[],
    readonly placements: Placement[],
  ) {}

  /** The first member's builder: the player's own, solo. */
  get builder(): Builder {
    return (this.members[0] as RolloutMember).builder;
  }

  static start(state: MatchState, playerId: number, builder: Builder, rng: Rng): RolloutRun | null {
    return RolloutRun.startTeam(state, [{ id: playerId, builder, rng }]);
  }

  /** A rollout of several players' builders together, the first's outcome its `result`. */
  static startTeam(state: MatchState, members: readonly RolloutMember[]): RolloutRun | null {
    const before = state.phase === 'intermission' && state.pendingPhase === 'build';
    if (!before && state.phase !== 'build') return null;
    if (inFlight(state)) return null;
    const board = copyOf(state);
    for (const player of board.players) {
      if (!members.some((m) => m.id === player.id)) player.eliminated = true;
    }
    while (board.phase === 'intermission') step(board);
    return new RolloutRun(board, members, []);
  }

  /** The members in the order the bots take their turns on this round's ticks. */
  private order(): readonly RolloutMember[] {
    if (this.members.length === 1) return this.members;
    return turnOrder(this.board.players, this.board.round)
      .map((p) => this.members.find((m) => m.id === p.id))
      .filter((m): m is RolloutMember => m !== undefined);
  }

  /**
   * Plays on until a piece is laid or a builder has looked at the board and laid nothing,
   * a builder halts — on the tick it halted, not yet
   * stepped, for a branch to take it from there — or the phase is over.
   */
  advance(): 'placed' | 'tried' | 'halted' | 'done' {
    const { board } = this;
    while (board.phase === 'build') {
      const order = this.order();
      let placed = false;
      let tried = false;
      for (; this.turn < order.length; this.turn++) {
        const { id, builder, rng } = order[this.turn] as RolloutMember;
        const attempts = builder.attempts;
        const action = builder.build(board, rng);
        if (builder.halted) return 'halted';
        if (action?.kind === 'place_piece' && applyAction(board, action) === null) {
          this.placements.push({
            player: id,
            tick: board.tick,
            x: action.x,
            y: action.y,
            rotation: action.rotation,
          });
          placed = true;
        }
        if (builder.attempts !== attempts) tried = true;
      }
      this.turn = 0;
      step(board);
      if (placed) return 'placed';
      // A look that laid nothing — nothing fitted, and the builder stands down a while — is
      // a step too: a builder with nothing left to lay would otherwise plan again every
      // quarter second to the phase's end inside one step, up to 260 ms (2026-10-12).
      if (tried) return 'tried';
    }
    return 'done';
  }

  /** A run going on from here as this one would, with its builders following `strategy`. */
  fork(strategy: Strategy | null): RolloutRun {
    const run = new RolloutRun(
      copyOf(this.board, this.board.events),
      this.members.map((m) => ({
        id: m.id,
        builder: m.builder.fork(strategy),
        rng: m.rng.clone(),
      })),
      [...this.placements],
    );
    run.turn = this.turn;
    return run;
  }

  /** The pieces laid and, once the phase is over, how the round ended for each member. */
  outcome(): Rollout {
    const results: (RoundResult | null)[] = this.members.map(() => null);
    for (const event of this.board.events) {
      if (event.kind !== 'round_resolved') continue;
      this.members.forEach((m, k) => {
        results[k] = event.results.find((r) => r.player === m.id) ?? null;
      });
    }
    return {
      placements: this.placements,
      result: results[0] ?? null,
      results,
      board: this.board,
    };
  }
}

/**
 * A copy of the match a rollout may change: what a build phase and its resolution write,
 * copied; the terrain and the rules, which nothing writes, shared.
 */
/** The board as it stands, for a search to play every strategy from (`PlanSearch`). */
export function snapshot(state: MatchState): MatchState {
  return copyOf(state);
}

function copyOf(state: MatchState, events: MatchState['events'] = []): MatchState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p })),
    teams: state.teams.map((t) => ({ ...t })),
    structure: state.structure.slice(),
    owner: state.owner.slice(),
    territory: state.territory.slice(),
    castles: state.castles.map((c) => ({ ...c })),
    cannons: state.cannons.map((c) => ({ ...c })),
    shots: state.shots.map((s) => ({ ...s })),
    // Replaced rather than changed by the sim, but copied all the same: a rollout opening its
    // build phase gives each freeze its thaw tick, which must not reach the match it copies.
    frozen: state.frozen.map((f) => ({ ...f })),
    waves: state.waves.map((w) => ({ ...w, lanes: w.lanes.map((l) => ({ ...l })) })),
    fireRings: state.fireRings.map((r) => ({ ...r, doomed: [...r.doomed] })),
    // Ghosts are replaced, never changed in place (`hauntWalls`, `strikeGhosts`): the list shared.
    ghosts: state.ghosts,
    // A campaign's fleet and grunts move as a rollout steps, so they are its own (CAMPAIGN CA5).
    campaign: state.campaign === null ? null : copyCampaign(state.campaign),
    // The Grunts mutator's grunts walk and land as a rollout steps, so they are its own too.
    raid: state.raid === null ? null : copyRaid(state.raid),
    winners: [...state.winners],
    events: [...events],
  };
}
