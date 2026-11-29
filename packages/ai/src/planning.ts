import { type AiConfig, type BotProfile } from '@bollfort/config';
import { type MatchState } from '@bollfort/sim';

import type { ChosenPlan, TeamMember } from './buildPlanning.js';
import type { Strategy } from './building.js';

/**
 * A co-op team's bots planning as one (the user's, 2026-11-29): in a campaign, where every player
 * builds on one island, a bot planning alone is undone by its teammates' pieces, which no
 * rollout of its own foresees. So the team's first bot plays the build phase out with every
 * member's builder (`PlanSearch`, `RolloutRun.startTeam`) and posts the plan here; each member lays
 * its own pieces of it on their ticks, and when any piece fails to come true, every member leaves
 * the plan at once for its strategy's walls planned live.
 *
 * Only a team of bots alone, all of one table: a person's pieces no plan can foresee.
 */
export class TeamBoard {
  private readonly profiles = new Map<number, BotProfile>();

  /** The round whose plan the team's first bot is searching for, while it searches. */
  searching = -1;

  /** The team's plan for a round, once chosen. */
  plan: {
    round: number;
    chosen: ChosenPlan;
    seed: number;
    /** False once any member's piece went otherwise than the rollout said. */
    onPlan: boolean;
    strategy: Strategy | null;
  } | null = null;

  join(playerId: number, profile: BotProfile): void {
    this.profiles.set(playerId, profile);
  }

  /**
   * The co-op team this player plans with, by id, its first bot first: in a campaign, every
   * player of its team still in, when there are several and all are bots of this table; null
   * otherwise, the bot planning alone as in versus play.
   */
  teamOf(state: MatchState, playerId: number): TeamMember[] | null {
    if (state.campaign === null) return null;
    const team = state.players[playerId]?.team;
    const members = state.players.filter((p) => p.team === team && !p.eliminated);
    if (members.length < 2) return null;
    const out: TeamMember[] = [];
    for (const p of members) {
      const profile = this.profiles.get(p.id);
      if (profile === undefined || !p.isBot) return null;
      out.push({ id: p.id, profile });
    }
    return out;
  }
}

/**
 * The plans a table's bots may make on one tick, shared between them.
 *
 * A plan — a wall's minimum cuts, or a castle's choice — costs a bot about 5 ms, and a
 * room cannot send a tick before every bot has thought on it. Every player is dealt the
 * same pieces, so bots of one level take the same time over each and fall due to replan
 * on the same ticks, all phase long: eight Level 8 bots planned together every 40–49
 * ticks, 40 to 90 ms where a tick is 33 (2026-10-05). With a limit, a bot finding no plan
 * left waits a tick, and the bots fall out of step for the rest of the phase, since they
 * keep the same pace from different starts.
 *
 * Counted in plans, never in time, so a match plays the same on any machine.
 */
export class PlanningSlots {
  /** A co-op team's shared plan, for the bots of this table (`TeamBoard`). */
  readonly team = new TeamBoard();

  private tick = -1;
  private used = 0;
  private stepsTick = -1;
  private stepsUsed = 0;

  constructor(
    readonly perTick: number = Number.POSITIVE_INFINITY,
    /**
     * The simulated pieces the table's bots may play out a tick between them, searching for
     * their build phases' plans (ARCHIVE 13zf): a search's cost spread over the ticks
     * before the phase, bounded on each, so the game never waits for it.
     */
    readonly stepsPerTick: number = Number.POSITIVE_INFINITY,
  ) {}

  private startTick = -1;

  /**
   * Whether a bot may begin its build search on this tick: one a tick at a table, since
   * weighing the walls a search starts from costs what a dozen simulated pieces do, and
   * eight bots beginning on one tick took 130-180 ms (Level 8, 2026-10-12).
   */
  takeStart(tick: number): boolean {
    if (this.stepsPerTick === Number.POSITIVE_INFINITY) return true;
    if (tick === this.startTick) return false;
    this.startTick = tick;
    return true;
  }

  /** Up to `wanted` simulated pieces on this tick, as many as are left. */
  takeSteps(tick: number, wanted: number): number {
    if (tick !== this.stepsTick) {
      this.stepsTick = tick;
      this.stepsUsed = 0;
    }
    const granted = Math.max(0, Math.min(wanted, this.stepsPerTick - this.stepsUsed));
    this.stepsUsed += granted;
    return granted;
  }

  /** Takes a plan on this tick, or says there is none left. */
  take(tick: number): boolean {
    if (tick !== this.tick) {
      this.tick = tick;
      this.used = 0;
    }
    if (this.used >= this.perTick) return false;
    this.used++;
    return true;
  }
}

/**
 * The slots a table's bots share, as the rules for bots set them: every driver of bots — a
 * room, a local match's worker or thread, the harness — makes its table's with this.
 */
export function tableSlots(ai: AiConfig): PlanningSlots {
  return new PlanningSlots(ai.plansPerTick, ai.planning.stepsPerTick);
}

/**
 * The order bots take their turns in on a tick: the players rotated by the round, so the
 * ones who wait for a plan as a phase opens, when every bot plans, are not the same ones
 * every round.
 */
export function turnOrder<T>(players: readonly T[], round: number): T[] {
  const n = players.length;
  if (n === 0) return [];
  const start = ((round % n) + n) % n;
  return [...players.slice(start), ...players.slice(0, start)];
}
