import {
  CAMPAIGN_MAX_PLAYERS,
  RulesetSchema,
  campaignSpecials,
  SHIP_KINDS,
  type CampaignConfig,
  type CampaignDifficulty,
  type CampaignDifficultyConfig,
  type MapShape,
  type Ruleset,
  type ShipPool,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import { streamFor } from '@bollfort/sim';

import { upgradeRules } from './upgrades.js';

/**
 * What a campaign carries from one level to the next (docs/CAMPAIGN.md §2): the level's start,
 * so a level left or lost is played again from exactly there.
 */
export interface CampaignCarry {
  /** Each player's score, by player. */
  scores: number[];
  /** Rounds played in the campaign before this level. */
  roundsPlayed: number;
  /** Each player's upgrades, by player (CAMPAIGN §10). */
  upgrades: UpgradeKind[][];
  /** Each player's special tower, by player, or null (CAMPAIGN §10). */
  towers: (TowerVariant | null)[];
}

export interface CampaignLevelSetup {
  difficulty: CampaignDifficulty;
  /** The level's index in the campaign's `levels`, 0 to 5. */
  level: number;
  /** People playing, 1 to 3. */
  players: number;
  /** The level's seed, from which its map's shape is drawn as its terrain is. */
  seed: number;
  carry: CampaignCarry;
}

function difficultyOf(
  config: CampaignConfig,
  difficulty: CampaignDifficulty,
): CampaignDifficultyConfig {
  return config.difficulties[difficulty];
}

/** Continues a campaign of this difficulty has; null where they are unlimited (CAMPAIGN §9). */
export function startingContinues(
  config: CampaignConfig,
  difficulty: CampaignDifficulty,
): number | null {
  return difficultyOf(config, difficulty).continues;
}

/**
 * A level's ships, raider / transport / frostship: the difficulty's pool for one player, each kind
 * scaled for co-op by `coopScale`, rounded (CAMPAIGN §8.1).
 */
export function poolFor(
  config: CampaignConfig,
  difficulty: CampaignDifficulty,
  level: number,
  players: number,
): ShipPool {
  const pool = difficultyOf(config, difficulty).pool[level];
  if (pool === undefined) throw new RangeError(`no campaign level ${level}`);
  const factor = coopScale(config, players);
  return pool.map((n) => Math.round(n * factor)) as ShipPool;
}

/** The fleet's scale for a team of this many: 1 + `coopFleetFactor` × (players − 1). */
export function coopScale(config: CampaignConfig, players: number): number {
  return 1 + config.coopFleetFactor * (players - 1);
}

/** A new campaign's carry: Veteran's start bonus to everyone, no upgrades yet. */
export function newCarry(
  config: CampaignConfig,
  difficulty: CampaignDifficulty,
  players: number,
): CampaignCarry {
  return {
    scores: Array.from({ length: players }, () => difficultyOf(config, difficulty).startBonus),
    roundsPlayed: 0,
    upgrades: Array.from({ length: players }, () => []),
    towers: Array.from({ length: players }, () => null),
  };
}

/**
 * A level's map shape, drawn from its seed. Drawn as the level is set up, so the shape is in the
 * ruleset and the terrain needs no draw.
 */
export function levelShape(config: CampaignConfig, level: number, seed: number): MapShape {
  const entry = config.levels[level];
  if (entry === undefined) throw new RangeError(`no campaign level ${level}`);
  const shape = entry.shapes[streamFor(seed, 'campaign-shape').nextInt(entry.shapes.length)];
  if (shape === undefined) throw new RangeError(`campaign level ${level} has no shape`);
  return shape;
}

/**
 * The ruleset one campaign level is played on: versus play's, with the level's section
 * (`ruleset.campaign`) and the few of versus play's rules a campaign sets aside — one to three
 * players, no round cap of its own (the level has its limit), special towers only for those who
 * took the Special tower card (CAMPAIGN §10).
 * Checked against the schema, so a campaign config that builds a ruleset no match could take
 * fails here, not in a match.
 */
export function campaignRuleset(
  config: CampaignConfig,
  base: Ruleset,
  setup: CampaignLevelSetup,
): Ruleset {
  const { difficulty, level, players, seed, carry } = setup;
  if (!Number.isInteger(players) || players < 1 || players > CAMPAIGN_MAX_PLAYERS) {
    throw new RangeError(`a campaign takes 1-${CAMPAIGN_MAX_PLAYERS} players, got ${players}`);
  }
  const entry = config.levels[level];
  if (entry === undefined) throw new RangeError(`no campaign level ${level}`);
  if (carry.scores.length !== players) {
    throw new RangeError(`the carry has ${carry.scores.length} scores for ${players} players`);
  }
  if (carry.upgrades.length !== players) {
    throw new RangeError(
      `the carry has ${carry.upgrades.length} upgrade lists for ${players} players`,
    );
  }
  const shape = levelShape(config, level, seed);
  const size = config.map.sizes.find((s) => s.players === players);
  if (size === undefined) throw new RangeError(`no campaign map size for ${players} players`);

  return RulesetSchema.parse({
    ...base,
    players: { min: 1, max: CAMPAIGN_MAX_PLAYERS },
    // On for a level where anyone brings a tower from the Special tower card (CAMPAIGN §10).
    // Its towers' levers the campaign's own where they differ (CAMPAIGN §10).
    specials: {
      ...campaignSpecials(base.specials, config.upgrades.tower.variants),
      enabled: carry.towers.some((t) => t !== null),
    },
    scoring: { ...base.scoring, maxRounds: null },
    campaign: {
      difficulty,
      level,
      shape,
      map: {
        width: size.width,
        height: size.height,
        seaMarginTiles: config.map.seaMarginTiles,
        landFraction: config.map.landFraction[shape],
        coastNoise: { ...config.map.coastNoise },
        lakes: entry.lakes,
        lakeRadiusTiles: config.map.lakeRadiusTiles,
        spawnClearanceTiles: config.map.spawnClearanceTiles,
        castles: entry.castles + config.castlesPerExtraPlayer * (players - 1),
      },
      fleet: {
        pool: poolFor(config, difficulty, level, players),
        maxAfloat: Math.round(config.fleet.maxAfloat * coopScale(config, players)),
        waveScale: coopScale(config, players),
        // Level 1 alone starts the fleet's reckoning at nothing; Veteran, starting at level 2,
        // starts it late as every later level does.
        roundOffset: level === 0 ? 0 : config.fleet.laterLevelRoundOffset,
        weights: SHIP_KINDS.map((kind) => config.fleet.kinds[kind].weight) as ShipPool,
        frostshipEvery: difficultyOf(config, difficulty).frostshipEvery[level] ?? null,
        hitsToSink: SHIP_KINDS.map(
          (kind) =>
            config.fleet.kinds[kind].hitsToSink +
            (level >= config.fleet.toughFromLevel ? config.fleet.extraHits : 0),
        ) as ShipPool,
        timing: { ...config.fleet.timing, tileMs: [...config.fleet.timing.tileMs] },
        aim: { ...config.fleet.aim, base: [...config.fleet.aim.base] },
        fire: {
          ...config.fleet.fire,
          everyMs: Math.round(config.fleet.fire.everyMs / coopScale(config, players)),
        },
      },
      grunts: {
        allowance: [...config.grunts.allowance],
        factor:
          difficultyOf(config, difficulty).gruntFactor *
          (1 + config.coopGruntFactor * (players - 1)),
        timing: {
          ...config.grunts.timing,
          smashWindowMs: [...config.grunts.timing.smashWindowMs],
        },
      },
      ice: { ...config.ice },
      upgrades: carry.upgrades.map((taken, i) =>
        upgradeRules(config, taken, carry.towers[i] ?? null),
      ),
      scoring: {
        hitPoints: config.scoring.hitPoints,
        gruntPoints: config.scoring.gruntPoints,
        sinkPoints: SHIP_KINDS.map((kind) => config.fleet.kinds[kind].sinkPoints) as ShipPool,
        multiplier: difficultyOf(config, difficulty).scoreMultiplier,
      },
      maxRounds: entry.maxRounds,
      threshold: entry.threshold * coopScale(config, players),
      threat: { ...config.threat },
      pieceStartRound: config.pieces.levelStartRound,
      chiselPiece: config.upgrades.minor.chiselPiece,
      carry: { scores: [...carry.scores] },
    },
  });
}
