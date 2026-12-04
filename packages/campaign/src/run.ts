import type { CampaignConfig, CampaignDifficulty } from '@bollfort/config';
import { streamFor, type MatchState } from '@bollfort/sim';

import { levelShape, newCarry, startingContinues, type CampaignLevelSetup } from './ruleset.js';
import { CAMPAIGN_SAVE_VERSION, type CampaignSave, type LevelRecord } from './save.js';
import { offersAfter } from './upgrades.js';

/**
 * A campaign's run (docs/CAMPAIGN.md §2, §9, §12): which level comes next, the setup it is played
 * with, and what its result does to the campaign — pure, so the client's screens only show it and
 * the tests need no page. Every function returns a new save and leaves the one it is given alone.
 */

export interface NewCampaign {
  id: string;
  difficulty: CampaignDifficulty;
  names: readonly string[];
  seed: number;
  now: string;
}

export function newCampaign(config: CampaignConfig, options: NewCampaign): CampaignSave {
  const { difficulty, names } = options;
  const carry = newCarry(config, difficulty, names.length);
  return {
    version: CAMPAIGN_SAVE_VERSION,
    id: options.id,
    createdAt: options.now,
    playedAt: options.now,
    difficulty,
    seed: options.seed >>> 0,
    players: names.map((name) => ({ name })),
    stage: 0,
    carry: { ...carry, continuesUsed: 0 },
    offers: names.map(() => null),
    towerOffers: names.map(() => null),
    history: [],
    defeated: false,
    finished: false,
    underway: null,
  };
}

/** The levels a campaign of this difficulty plays, by their index in `levels`. */
export function levelOrder(config: CampaignConfig, save: CampaignSave): readonly number[] {
  return config.difficulties[save.difficulty].levelOrder;
}

/** The level the campaign plays next, by its index in `levels`. */
export function nextLevel(config: CampaignConfig, save: CampaignSave): number {
  const order = levelOrder(config, save);
  return order[Math.min(save.stage, order.length - 1)] as number;
}

/** Whether the next level is the campaign's last, the final battle. */
export function finalStage(config: CampaignConfig, save: CampaignSave): boolean {
  return save.stage >= levelOrder(config, save).length - 1;
}

/** Continues the campaign has left; null where they are unlimited (CAMPAIGN §9). */
export function continuesLeft(config: CampaignConfig, save: CampaignSave): number | null {
  const allowed = startingContinues(config, save.difficulty);
  return allowed === null ? null : Math.max(0, allowed - save.carry.continuesUsed);
}

/**
 * Whether the level just lost was lost in its first round, which costs no continue (CAMPAIGN §9):
 * an unlucky opening is simply played again.
 */
export function freeRetry(save: CampaignSave): boolean {
  const last = save.history.at(-1);
  return save.defeated && last?.result === 'lost' && last.rounds <= 1;
}

/**
 * The next level's seed: from the campaign's and the stage, so a level played again after a defeat
 * is the same map (the user's, 2026-11-26), and a save resumes the very map it left.
 */
export function levelSeed(save: CampaignSave): number {
  return streamFor(save.seed, `campaign-level:${save.stage}`).nextU32();
}

/** What the next level is played with: everything `campaignRuleset` needs. */
export function levelSetup(config: CampaignConfig, save: CampaignSave): CampaignLevelSetup {
  return {
    difficulty: save.difficulty,
    level: nextLevel(config, save),
    players: save.players.length,
    seed: levelSeed(save),
    carry: {
      scores: [...save.carry.scores],
      roundsPlayed: save.carry.roundsPlayed,
      upgrades: save.carry.upgrades.map((taken) => [...taken]),
      towers: [...save.carry.towers],
    },
  };
}

/** How a level ended, as the match left it. */
export interface LevelOutcome {
  cleared: boolean;
  /** Each player's score at the end, the carried score in it. */
  scores: readonly number[];
  rounds: number;
  shape: string;
  sunk: readonly [number, number, number];
  grunts: number;
}

/** How the match left the level, for the campaign's record: a page's and the harness's alike. */
export function levelOutcome(state: MatchState): LevelOutcome {
  const fleet = state.campaign;
  return {
    cleared: state.endedBy === 'level_cleared',
    scores: state.players.map((p) => p.score),
    rounds: state.round,
    shape: state.ruleset.campaign?.shape ?? 'coast',
    sunk: fleet === null ? [0, 0, 0] : [...fleet.sunk],
    grunts: fleet?.gruntsKilled ?? 0,
  };
}

/**
 * A level's result into the campaign. Cleared: the level's bonus to every player, the rounds
 * counted, each player's offer of upgrades where the difficulty brings one after this level
 * (CAMPAIGN §10), and on to the next level — or the campaign won after the last. Lost: recorded, and the carry kept as it was, so the level is
 * played again from its start (`continueLevel`); lost after its first round with no continue left,
 * the campaign is over, its save kept as its record.
 */
export function recordLevel(
  config: CampaignConfig,
  save: CampaignSave,
  outcome: LevelOutcome,
  now: string,
): CampaignSave {
  const level = nextLevel(config, save);
  const entry = config.levels[level];
  const multiplier = config.difficulties[save.difficulty].scoreMultiplier;
  const bonus = outcome.cleared ? Math.round((entry?.clearPoints ?? 0) * multiplier) : 0;
  const scores = save.players.map((_, i) => (outcome.scores[i] ?? 0) + bonus);
  const record: LevelRecord = {
    level,
    shape: outcome.shape,
    rounds: outcome.rounds,
    points: scores.map((score, i) => score - (save.carry.scores[i] ?? 0)),
    result: outcome.cleared ? 'cleared' : 'lost',
    sunk: [...outcome.sunk],
    grunts: outcome.grunts,
  };
  const history = [...save.history, record];
  if (!outcome.cleared) {
    const lost = { ...save, playedAt: now, history, defeated: true, underway: null };
    return { ...lost, finished: !freeRetry(lost) && continuesLeft(config, save) === 0 };
  }
  const stage = save.stage + 1;
  const finished = stage >= levelOrder(config, save).length;
  return {
    ...save,
    playedAt: now,
    stage,
    carry: {
      ...save.carry,
      scores,
      roundsPlayed: save.carry.roundsPlayed + outcome.rounds,
    },
    offers: finished ? save.players.map(() => null) : offersAfter(config, save, save.stage),
    towerOffers: save.players.map(() => null),
    history,
    defeated: false,
    finished,
    underway: null,
  };
}

/**
 * The next level marked as begun, or as having reached `rounds` (CAMPAIGN §9): saved as it starts
 * and as each round does, so a level left before its end is known for one when the save is next
 * opened. Never lowers the rounds, so a page coming back into a level already begun keeps them.
 */
export function levelUnderway(save: CampaignSave, rounds: number, now: string): CampaignSave {
  const reached = Math.max(rounds, save.underway?.rounds ?? 0);
  if (save.underway?.rounds === reached) return save;
  return { ...save, playedAt: now, underway: { rounds: reached } };
}

/**
 * A level left before its end, recorded as lost (the user's, 2026-12-04): free where it was left in
 * its first round, as a level lost there is, a continue otherwise — and with none left, the
 * campaign's end. Its points are not known, and none are counted. The save as it was where no
 * level is underway.
 */
export function abandonLevel(
  config: CampaignConfig,
  save: CampaignSave,
  now: string,
): CampaignSave {
  if (save.underway === null) return save;
  const lost = recordLevel(
    config,
    save,
    {
      cleared: false,
      scores: save.carry.scores,
      rounds: save.underway.rounds,
      shape: levelShape(config, nextLevel(config, save), levelSeed(save)),
      sunk: [0, 0, 0],
      grunts: 0,
    },
    now,
  );
  const history = lost.history.slice(0, -1);
  return {
    ...lost,
    history: [...history, { ...(lost.history.at(-1) as LevelRecord), left: true }],
  };
}

/**
 * A lost level played again from its start, on the same map (CAMPAIGN §9). Lost in its first
 * round, for free; otherwise one continue spent — and nothing else (the user's, 2026-11-28).
 */
export function continueLevel(save: CampaignSave, now: string): CampaignSave {
  if (freeRetry(save)) return { ...save, playedAt: now, defeated: false };
  return {
    ...save,
    playedAt: now,
    defeated: false,
    carry: { ...save.carry, continuesUsed: save.carry.continuesUsed + 1 },
  };
}

/** Whether the campaign was won: every level cleared. */
export function won(config: CampaignConfig, save: CampaignSave): boolean {
  return save.finished && save.stage >= levelOrder(config, save).length;
}

/** The team's total, every player's score together. */
export function teamTotal(save: CampaignSave): number {
  return save.carry.scores.reduce((a, b) => a + b, 0);
}

/**
 * What a recording of the next level says of its campaign (CA12): the save, the level's stage and
 * which try at it this is — 1, and one more for every loss of it since, each recorded as it
 * happened (`recordLevel`), a level left before its end among them (`abandonLevel`).
 */
export function recordingTag(save: CampaignSave): { id: string; stage: number; attempt: number } {
  let lost = 0;
  for (let i = save.history.length - 1; i >= 0 && save.history[i]?.result === 'lost'; i--) lost++;
  return { id: save.id, stage: save.stage, attempt: lost + 1 };
}
