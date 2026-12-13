import {
  BALANCED,
  botProfile,
  defaultAiConfig,
  type AiConfig,
  type BotProfile,
  type BotSetup,
} from '@bollfort/config';
import {
  Rng,
  Structure,
  canPlacePiece,
  currentPieceId,
  hazardsPending,
  inFlight,
  pieceAt,
  pieceById,
  type Action,
  type MatchState,
} from '@bollfort/sim';

import { Builder } from './building.js';
import {
  PlanSearch,
  inOrder,
  pick,
  strategiesFor,
  type ChosenPlan,
  type PlanWeights,
} from './buildPlanning.js';
import { IslandCentres, ticksFor } from './botTurn.js';
import { Gunner } from './combat.js';
import { PlanningSlots } from './planning.js';
import { type Placement } from './rollout.js';
import { Siting } from './siting.js';

/** How a bot spends its build phases beyond its level and personality. */
export interface BotOptions {
  /**
   * Plays each build phase out in advance for several strategies and keeps the best; as
   * `ai.planning.enabled` says when absent.
   */
  plansAhead?: boolean;
  planWeights?: PlanWeights;
  /** Only these strategies weighed, by name in this order; when absent, every one offered. */
  planStrategies?: readonly string[];
  /** The strategies tried first, most promising first, when time may run short. */
  planOrder?: readonly string[];
}

/**
 * Whether no bot acts on this tick, whatever it thinks: the intermission, in which a bot only
 * plans its coming build phase (`Bot.think`). A local match's page steps such ticks without
 * waiting for its bots' worker, sure of their answer, so the banner crossing the board as they
 * plan never waits on them (ARCHIVE 17n). A bot that acted here would desync that page.
 */
export function botsSilent(state: Pick<MatchState, 'phase'>): boolean {
  return state.phase === 'intermission';
}

/**
 * A bot.
 *
 * It plays through the same validated action API as a person, so it cannot cheat by
 * construction, and it acts at a human pace rather than a machine one: placement and
 * firing are limited by time in milliseconds, not by a per-tick probability.
 *
 * Within a build phase it works down a ladder — stay alive, then make room, then take
 * more ground, then thicken what it has — which is roughly the order a person's
 * attention goes.
 */
export class Bot {
  private readonly profile: BotProfile;
  private readonly gunner: Gunner;
  private readonly builder: Builder;
  private readonly siting: Siting;

  /** How well and how it plays: a level's skill under a personality (PLAN 11.6). */
  readonly setup: BotSetup;

  /**
   * @param slots shared by every bot at the table, so they do not all plan on one tick;
   * a bot alone, as in tests, is never held back.
   */
  constructor(
    readonly playerId: number,
    setup: BotSetup = { level: 5, personality: BALANCED },
    ai: AiConfig = defaultAiConfig,
    slots: PlanningSlots = new PlanningSlots(),
    private readonly options: BotOptions = {},
  ) {
    this.setup = setup;
    this.profile = botProfile(ai, setup);
    this.planning = ai.planning;
    const islands = new IslandCentres();
    this.gunner = new Gunner(playerId, this.profile, islands);
    this.slots = slots;
    slots.team.join(playerId, this.profile);
    this.builder = new Builder(playerId, this.profile, slots, ai.planning.weights.gun);
    this.siting = new Siting(
      playerId,
      this.profile,
      slots,
      islands,
      this.builder,
      ai.planning.minGuns,
    );
  }

  private readonly slots: PlanningSlots;
  private readonly planning: AiConfig['planning'];

  /** The search for the coming build phase's plan, while it runs, and its round. */
  private search: {
    round: number;
    search: PlanSearch;
    seed: number;
    /** The tick its first piece of the phase is due, from its pace: the search's end. */
    deadline: number;
    /** Wall on its island as the search found it. */
    walls: number;
    /** The co-op team it searches for, by members; 0 alone. */
    team: number;
  } | null = null;

  /** The plan chosen for the current or coming build phase, and its round. */
  private chosen: {
    round: number;
    plan: ChosenPlan;
    next: number;
    rng: Rng;
    /** False once the board has gone otherwise than the rollout said. */
    onPlan: boolean;
    /** Its own pieces of the plan: all of them solo, its share of a team's. */
    own: Placement[];
    /** Wall on its island as the rollout has it before the next piece. */
    walls: number;
  } | null = null;
  /** The plan this phase follows, for the harness to report. */
  get lastPlan(): ChosenPlan | null {
    return this.chosen?.plan ?? null;
  }

  think(state: MatchState, rng: Rng): Action | null {
    const player = state.players[this.playerId];
    if (!player || player.eliminated) return null;
    this.gunner.noteShots(state);
    if (botsSilent(state)) {
      // In a co-op team of bots, its first plans for all (`TeamBoard`).
      if ((this.options.plansAhead ?? this.planning.enabled) && !this.follows(state)) {
        this.planAhead(state, rng);
      }
      return null;
    }

    switch (state.phase) {
      case 'castle_select':
        return this.siting.chooseCastle(state, rng);
      case 'combat':
        return this.gunner.shoot(state, rng);
      case 'build':
        if (this.follows(state)) return this.followTeam(state, rng);
        if (this.search?.round === state.round && !this.planAhead(state, rng)) return null;
        if (this.chosen?.round !== state.round) return this.builder.build(state, rng);
        return this.chosen.onPlan
          ? this.playPlan(state)
          : this.builder.build(state, this.chosen.rng);
      case 'cannon_place':
        // A bot that has just spent a continue owes a castle before it owes anything
        // else: without one it has no territory, so no gun has anywhere to stand.
        if (state.players[this.playerId]?.startingCastleId === null) {
          return this.siting.chooseCastle(state, rng);
        }
        return this.siting.placeCannon(state, rng);
      default:
        return null;
    }
  }

  /** Whether it is a co-op team's bot but not its first, laying its share of the team's plan. */
  private follows(state: MatchState): boolean {
    const team = this.slots.team.teamOf(state, this.playerId);
    return team !== null && team[0]?.id !== this.playerId;
  }

  /**
   * A teammate's build phase in a co-op team of bots: waiting while the team's first bot
   * searches, then its own pieces of the team's plan, each on its tick; the strategy's walls
   * planned live once the plan has gone otherwise, or with no plan at all.
   */
  private followTeam(state: MatchState, rng: Rng): Action | null {
    const board = this.slots.team;
    if (board.searching === state.round) return null;
    const plan = board.plan;
    if (plan?.round === state.round && this.chosen?.round !== state.round) {
      this.builder.strategy = plan.strategy;
      this.chosen = {
        round: state.round,
        plan: plan.chosen,
        next: 0,
        rng: new Rng((plan.seed ^ Math.imul(this.playerId + 1, 0x85ebca6b)) >>> 0),
        onPlan: plan.onPlan,
        own: plan.chosen.placements.filter((p) => p.player === this.playerId),
        walls: 0,
      };
    }
    if (this.chosen?.round !== state.round) return this.builder.build(state, rng);
    return this.chosen.onPlan ? this.playPlan(state) : this.builder.build(state, this.chosen.rng);
  }

  /**
   * The search for the coming build phase's plan (ARCHIVE 13zf): begun in the
   * intermission once the last shot is down and the board fixed, worked a share of the
   * table's simulated pieces each tick, and ended at the bot's first piece of the phase —
   * till then its island has not changed, so a strategy played out from the start is still
   * true — with the best plan played out by then. The game never waits for it. Its slips,
   * for a sloppy level, come from a stream seeded as it begins, so the phase plays as the
   * rollout did. True once a plan is chosen, or none can be.
   */
  private planAhead(state: MatchState, rng: Rng): boolean {
    if (this.chosen?.round === state.round) return true;
    if (this.search?.round !== state.round) {
      if (state.phase !== 'intermission' || state.pendingPhase !== 'build') return true;
      // Nor before the board's own hazards, dealt once the last shot is down (docs/MUTATORS.md
      // §4.2): the search plays every strategy from the board as it stands when it begins.
      if (inFlight(state) || hazardsPending(state)) return false;
      if (!this.slots.takeStart(state.tick)) return false;
      const offered = strategiesFor(state, this.playerId);
      const order =
        this.options.planStrategies !== undefined
          ? pick(offered, this.options.planStrategies)
          : inOrder(offered, this.options.planOrder ?? this.planning.order).slice(
              0,
              this.profile.planDepth,
            );
      const seed = rng.nextU32();
      const team = this.slots.team.teamOf(state, this.playerId) ?? [];
      const search = PlanSearch.start(
        state,
        this.playerId,
        this.profile,
        seed,
        this.weights,
        order,
        this.planning.minGuns,
        team,
      );
      if (search === null) return true;
      // The phase begins as the intermission ends, the last shot down; the first piece is due
      // its own time later (`Builder.build`). A tick early does no harm: a plan's pieces wait
      // for their ticks. Not from a finished rollout's first piece, which a search with
      // nothing finished does not have: run on past it, its plan could no longer be laid.
      // In a team, the first piece of any member's.
      const members = team.length > 0 ? team : [{ id: this.playerId, profile: this.profile }];
      let deadline = Number.POSITIVE_INFINITY;
      for (const { id, profile } of members) {
        const round = state.players[id]?.pieceRound ?? state.round;
        const first = pieceById(pieceAt(state.ruleset, state.seed, round, 0)).size;
        const pace = profile.placementBaseMs + profile.placementPerCellMs * first;
        deadline = Math.min(deadline, state.phaseEndTick + ticksFor(pace, state) - 1);
      }
      const walls = this.wallOnIsland(state);
      this.search = { round: state.round, search, seed, deadline, walls, team: team.length };
      if (team.length > 0) this.slots.team.searching = state.round;
      // Its share of this tick went on weighing the walls it starts from.
      return false;
    }
    const { search, seed, walls } = this.search;
    const deadline = Math.min(this.search.deadline, search.firstPieceTick ?? Infinity);
    if (state.tick < deadline && !search.complete) {
      // A team's search has its members' shares: they plan nothing of their own.
      const shares = Math.max(1, this.search.team);
      const share = Math.max(
        1,
        Math.floor((this.slots.stepsPerTick * shares) / state.players.length),
      );
      search.work(this.slots.takeSteps(state.tick, share));
    }
    if (!search.complete && state.tick < deadline) return false;

    const team = this.search.team > 0;
    this.search = null;
    const plan = this.choose(state, search, seed);
    // When every plan weighed fails the round and none was chosen to, or none was played out
    // in time, the ladder builds live, as it did before planning.
    const fails = plan === null || (plan.score <= -this.weights.failure / 2 && !this.meantToFail);
    this.builder.strategy = fails ? null : plan.strategy;
    this.chosen =
      plan === null
        ? null
        : {
            round: state.round,
            plan,
            next: 0,
            rng: new Rng(seed),
            onPlan: !fails,
            own: plan.placements.filter((p) => p.player === this.playerId),
            walls,
          };
    if (team) {
      const board = this.slots.team;
      board.searching = -1;
      board.plan =
        plan === null
          ? null
          : {
              round: state.round,
              chosen: plan,
              seed,
              onPlan: !fails,
              strategy: this.builder.strategy,
            };
    }
    return true;
  }

  /** Whether the plan chosen this phase fails the round on purpose or by a blunder. */
  private meantToFail = false;

  /**
   * The plan to carry out, of those the search played out: the best, unless it leaves too
   * few guns and a life is to spare — then a plan that fails, the one that laid the most, so
   * the round is lost with an effort rather than idly (the user, 2026-10-12) — or unless the
   * bot slips, taking another of its better plans that seal, or blunders, taking one that
   * fails, as people under time pressure do, by level (`planSlip`, `planBlunder`). The
   * draws come from the search's own seed, so the choice is the same wherever it is made.
   */
  private choose(state: MatchState, search: PlanSearch, seed: number): ChosenPlan | null {
    this.meantToFail = false;
    const best = search.best();
    if (best === null) return null;
    const draws = new Rng(seed ^ 0x2545f491);
    const roll = draws.nextFloat();
    const pickAt = draws.nextFloat();
    const failing = search.plans.filter((p) => p.score <= -this.weights.failure / 2);
    const mostLaid = [...failing].sort((a, b) => b.placements.length - a.placements.length)[0];
    const spare = this.maySpareALife(state);

    if (best.guns < this.planning.minGuns && this.planning.failsOnPurpose && spare) {
      if (mostLaid === undefined) {
        this.hollowKept++;
        return best;
      }
      this.gaveUp++;
      this.meantToFail = true;
      return mostLaid;
    }
    if (roll < this.profile.planBlunder && spare && failing.length > 0) {
      this.blunders++;
      this.meantToFail = true;
      return failing[Math.floor(pickAt * failing.length)] as ChosenPlan;
    }
    if (roll < this.profile.planBlunder + this.profile.planSlip) {
      // Another of the three next best that seal and keep the guns' minimum, if any.
      const others = search.plans
        .filter((p) => p !== best && p.score > -this.weights.failure / 2)
        .filter((p) => p.guns >= Math.min(this.planning.minGuns, best.guns))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
      if (others.length > 0) {
        this.slips++;
        return others[Math.floor(pickAt * others.length)] as ChosenPlan;
      }
    }
    return best;
  }

  private get weights(): PlanWeights {
    return this.options.planWeights ?? this.planning.weights;
  }

  /**
   * The chosen rollout's pieces, each on its tick. Should the board have gone otherwise — a
   * teammate's piece on its island, a piece refused, its tick missed — the builder takes over
   * at once with the chosen strategy's walls, planned afresh on the board as it is, and no
   * new search: the user's rule, a quick answer rather than another wait (ARCHIVE 13zf).
   */
  private playPlan(state: MatchState): Action | null {
    const chosen = this.chosen as NonNullable<typeof this.chosen>;
    // In a team, a teammate's piece gone otherwise takes every member off the plan.
    const shared = this.slots.team.plan;
    const team = shared?.round === state.round && shared.chosen === chosen.plan ? shared : null;
    if (team !== null && !team.onPlan) {
      chosen.onPlan = false;
      return this.builder.build(state, chosen.rng);
    }
    const next = chosen.own[chosen.next];
    if (next === undefined) return null;
    if (state.tick < next.tick) return null;
    if (
      state.tick === next.tick &&
      // Its own wall's count tells a teammate's piece apart only when it has none.
      (team !== null || this.wallOnIsland(state) === chosen.walls) &&
      canPlacePiece(state, this.playerId, next.rotation, next.x, next.y) === null
    ) {
      chosen.next++;
      chosen.walls += pieceById(currentPieceId(state, this.playerId)).size;
      const { x, y, rotation } = next;
      return { kind: 'place_piece', player: this.playerId, x, y, rotation };
    }
    this.diverged++;
    chosen.onPlan = false;
    if (team !== null) team.onPlan = false;
    return this.builder.build(state, chosen.rng);
  }

  /** Phases whose plan did not come true, for the harness. */
  diverged = 0;

  /** Rounds given up on purpose, for the harness; and hollow seals kept, with none to fail. */
  gaveUp = 0;
  hollowKept = 0;
  /** Plans taken by a slip or a blunder, for the harness. */
  slips = 0;
  blunders = 0;

  /**
   * Whether failing this round on purpose is the bot's to choose: its team has a life left
   * and fails a round for want of a sealed castle, the round is not the last — a life spent
   * there buys nothing — and nobody in the team is a person, whose lives these are too.
   */
  private maySpareALife(state: MatchState): boolean {
    const player = state.players[this.playerId];
    const team = player === undefined ? undefined : state.teams[player.team];
    if (team === undefined || team.continuesRemaining <= 0) return false;
    if (!state.ruleset.elimination.onZeroEnclosedCastles) return false;
    const last = state.ruleset.scoring.maxRounds;
    if (last !== null && state.round >= last) return false;
    return state.players.every((p) => p.team !== team.id || p.isBot);
  }

  /**
   * Wall standing on its island. Within a build phase only pieces add to it, so its own
   * pieces account for every block unless someone else has built there.
   */
  private wallOnIsland(state: MatchState): number {
    const island = state.players[this.playerId]?.islandId;
    let walls = 0;
    for (let i = 0; i < state.structure.length; i++) {
      if (state.islandId[i] === island && state.structure[i] === Structure.Wall) walls++;
    }
    return walls;
  }
}
