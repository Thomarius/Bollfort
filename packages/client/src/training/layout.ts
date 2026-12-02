import {
  SHIP_KINDS,
  defaultConfigBundle,
  RulesetSchema,
  type CampaignScript,
  type Ruleset,
  type ShipKind,
} from '@bollfort/config';
import { campaignRuleset, newCarry } from '@bollfort/campaign';

/**
 * The campaign's training (docs/CAMPAIGN_TUTORIAL.md §3–§5): a solo coast map from a fixed seed,
 * the places on it the script works with, and the fleet's script. Every place is checked against
 * the map the seed makes (`director.test.ts`), so a change to the terrain generator that moves a
 * castle fails there rather than leaving the training pointing at sea.
 */

export interface Tile {
  x: number;
  y: number;
}

export interface TrainingLayout {
  seed: number;
  /**
   * Top-left tiles of the castles: yours, crowned; one in an old ring open to the sea, where the
   * first soldiers are walled in; and one with no wall at all, which the others take.
   */
  mainCastle: Tile;
  ringCastle: Tile;
  loneCastle: Tile;
  /** Your guns as the training opens, in the main castle's ring. */
  cannons: readonly Tile[];
  /** What is left out of the old ring: three blocks of its side facing the sea. */
  openGap: readonly Tile[];
  /**
   * A block inside the old ring at each end of its gap, so that every block of the ring has two
   * others beside it and no sweep of orphaned wall widens the gap (seed 67's lesson, 2026-12-02).
   */
  buttresses: readonly Tile[];
  /** The main ring's two blocks the raiders' shots break, which the line of two fills. */
  breaks: readonly Tile[];
  /** The main ring's block the frost ship's shot freezes. */
  iceTile: Tile;
  /** The placements of the line of three that go round it: outside the ring first, then inside. */
  aroundIce: readonly (readonly Tile[])[];
  /** The fleet's script. */
  script: CampaignScript;
}

/**
 * The build phase's first pieces, in the order of its tasks: the line of two into the raiders'
 * gap, then a line of three round the ice, and another into the old ring's gap.
 */
export const TRAINING_PIECES = ['i2', 'i3', 'i3'] as const;

/** How the training is paced, in milliseconds of play: nothing here is a rule of the game. */
export const TRAINING_TIMING = {
  /** The camera's time on the castle taken before its card comes. */
  lookMs: 1500,
  /** Misses at the ships before where to aim is marked. */
  missesBeforeHelp: 3,
} as const;

/** A ship's runs back and forth along the coast, `tiles` each way, at the slowest speed. */
function toAndFro(tiles: number, east: boolean): CampaignScript['ships'][number]['runs'] {
  const dx = east ? 1 : -1;
  return [
    { dx, dy: 0, tiles, tileMs: 2000 },
    { dx: -dx, dy: 0, tiles, tileMs: 2000 },
  ];
}

/**
 * Seed 103, one player, a coast along the south (`director.test.ts` holds every place to the map):
 * your castle in the middle of the north, the old ring on the coast in the west with water right
 * below its gap, and the lone castle on the coast in the east with a shore below it. Found by trying
 * 600 seeds for three castles so placed, the lone castle the nearest to its transport's shore.
 */
export const TRAINING_LAYOUT: TrainingLayout = {
  seed: 103,
  mainCastle: { x: 23, y: 4 },
  ringCastle: { x: 4, y: 12 },
  loneCastle: { x: 38, y: 14 },
  // The main ring runs from (20, 1) to (27, 8); three corners of its interior, the fourth free.
  cannons: [
    { x: 21, y: 2 },
    { x: 25, y: 2 },
    { x: 21, y: 6 },
  ],
  // The old ring runs from (1, 9) to (8, 16); its south side meets the sea.
  openGap: [
    { x: 3, y: 16 },
    { x: 4, y: 16 },
    { x: 5, y: 16 },
  ],
  buttresses: [
    { x: 2, y: 15 },
    { x: 6, y: 15 },
  ],
  // The main ring's west side, upright: the line of two dealt first fills it, turned.
  breaks: [
    { x: 20, y: 3 },
    { x: 20, y: 4 },
  ],
  // The middle of the main ring's south side, facing the sea.
  iceTile: { x: 24, y: 8 },
  aroundIce: [
    [
      { x: 23, y: 9 },
      { x: 24, y: 9 },
      { x: 25, y: 9 },
    ],
    [
      { x: 23, y: 7 },
      { x: 24, y: 7 },
      { x: 25, y: 7 },
    ],
  ],
  script: {
    ships: [
      // Round 1's battle: two raiders and a frost ship, slow, along the coast.
      { kind: 'raider', round: 0, x: 12, y: 22, runs: toAndFro(8, true), restMs: 1000 },
      { kind: 'raider', round: 0, x: 30, y: 23, runs: toAndFro(8, false), restMs: 1000 },
      { kind: 'frostship', round: 0, x: 16, y: 26, runs: toAndFro(8, true), restMs: 1000 },
      // Round 1's build phase: a transport below the old ring's gap, which lands its soldiers in
      // it, and one below the lone castle; neither ever sails.
      { kind: 'transport', round: 1, x: 3, y: 17, runs: [], restMs: 0 },
      { kind: 'transport', round: 1, x: 39, y: 20, runs: [], restMs: 0 },
    ],
    shots: [
      // The fleet's guns take turns by ship: the raiders break the main ring's west side, the
      // frost ship freezes its south side. All three are fired within 2.2 s of the battle's start,
      // before any shell of yours has landed, so none of them can be sunk first
      // (`director.test.ts`).
      [
        { x: 20, y: 3 },
        { x: 20, y: 4 },
        { x: 24, y: 8 },
      ],
    ],
    // Water just off the coast, near misses.
    splashes: [
      { x: 12, y: 19 },
      { x: 26, y: 21 },
      { x: 18, y: 20 },
      { x: 34, y: 21 },
      { x: 8, y: 19 },
    ],
    // By the soldiers' ids, in the order they come ashore, the two transports landing one each in
    // turn: the old ring's 0 and 2, the lone castle's 1 and 3, which stand facing it as the build
    // phase ends (`director.test.ts`). The first to strike takes it, early in round 2's battle; the
    // other's blow falls on its empty ground. The old ring's are walled in before they strike.
    smashMs: [null, 1500, null, 2500],
  },
};

/** Each kind's count in a script, raider / transport / frost ship. */
function poolOf(script: CampaignScript): [number, number, number] {
  const count = (kind: ShipKind): number => script.ships.filter((s) => s.kind === kind).length;
  return SHIP_KINDS.map(count) as [number, number, number];
}

/**
 * The training's rules: level 1's on Normal, solo, on a coast with three castles, the fleet played
 * by the script, its pieces dealt first in the build phase, and no special towers. Two levers differ
 * from a real level, so that it ends where the lesson does and nowhere before
 * (docs/CAMPAIGN_TUTORIAL.md §4): the guns take nothing from the fleet's threat (in a level this
 * small a few guns would have it under any line at once), and the line is one soldier's weight, so
 * only the last enemy beaten takes the fleet under it.
 */
export function trainingRuleset(layout: TrainingLayout): Ruleset {
  const { campaign, ruleset } = defaultConfigBundle;
  const base = campaignRuleset(campaign, ruleset, {
    difficulty: 'normal',
    level: 0,
    players: 1,
    seed: layout.seed,
    carry: newCarry(campaign, 'normal', 1),
  });
  const level = base.campaign!;
  return RulesetSchema.parse({
    ...base,
    specials: { ...base.specials, enabled: false },
    build: { ...base.build, pieceScript: [...TRAINING_PIECES] },
    campaign: {
      ...level,
      shape: 'coast',
      map: { ...level.map, castles: 3, lakes: 0 },
      fleet: { ...level.fleet, pool: poolOf(layout.script), frostshipEvery: null },
      // Four soldiers in round 1's build phase, two from each transport; none after.
      grunts: { ...level.grunts, allowance: [4, 0], factor: 1 },
      maxRounds: 6,
      threshold: level.threat.perGrunt,
      threat: { ...level.threat, perCannon: 0 },
      script: layout.script,
    },
  });
}
