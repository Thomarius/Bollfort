import type { CampaignLevelRules, ShipKind } from '@bollfort/config';

import type { Hasher } from '../hash.js';
import type { SpawnPoint } from './terrain.js';

/**
 * A campaign level's own state (docs/CAMPAIGN.md §15.2): the enemy fleet, and the counters that
 * drive it. Present only in a campaign match (`state.campaign`), and hashed only then, so versus
 * play's fingerprints are as they were. Never transmitted as such: every client steps it from the
 * seed and the actions, as it steps everything else.
 */

/** Counts by kind, in `SHIP_KINDS` order: raider, transport, frostship. */
export type KindCounts = [number, number, number];

/** A straight run across the sea, one per battle in practice (CAMPAIGN §5.3). */
export interface Run {
  /** The step a tile, each -1, 0 or 1: one of the eight headings. */
  dx: number;
  dy: number;
  tiles: number;
  startTick: number;
  ticksPerTile: number;
}

export interface Ship {
  id: number;
  kind: ShipKind;
  /** The top-left tile of its 2 × 2 footprint where it last stood: a run's start while it sails. */
  x: number;
  y: number;
  hits: number;
  /** Eighths of a turn clockwise from north, towards the castle nearest it. */
  heading: number;
  run: Run | null;
  /** Runs it has planned, which names each run's draw. */
  runs: number;
  /** The tick its rest after a run in a battle ends and its next run is planned, or -1: none. */
  restUntilTick: number;
  arrivedTick: number;
  /** Its one shot in flight, if any (CAMPAIGN §5.4). */
  shotId: number | null;
  /** A transport's next landing, in a build phase (CAMPAIGN §6.2). */
  nextLandTick: number;
  /** Arrived at half its hits, by Battered hulls (CAMPAIGN §10.2); absent for every other ship. */
  weak?: true | undefined;
}

/** One of the enemy's soldiers on land, standing on one tile (CAMPAIGN §6.2). */
export interface Grunt {
  id: number;
  x: number;
  y: number;
  /** 0 north, 1 east, 2 south, 3 west: the way it walks, and the wall it smashes. */
  facing: number;
  nextStepTick: number;
  /** Its one blow in the battle under way, or -1: none due, or already struck (CAMPAIGN §6.4). */
  nextActTick: number;
  nextBreedTick: number;
}

/**
 * A ship's shot. Apart from the players' (`state.shots`), which every style draws in its
 * owner's colour and versus play's rules judge by its shooter: a fleet shot has neither.
 */
export interface FleetShot {
  id: number;
  shipId: number;
  kind: ShipKind;
  /** Where it was fired from, the ship's centre, in 1/256 of a tile. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  launchTick: number;
  impactTick: number;
}

/**
 * A player's shell lying in the sea as a mine (Sea mines, CAMPAIGN §10.1), until a ship comes
 * within reach of it — as a shell's reach, the ship's footprint grown by half a tile — or its
 * battles are over.
 */
export interface Mine {
  tile: number;
  owner: number;
  /** The round it was laid in, which its lifetime counts from. */
  round: number;
}

export interface CampaignState {
  /** Ships still to come, not yet drawn into a wave (CAMPAIGN §5.2). */
  pool: KindCounts;
  /** Ships drawn into the current wave, waiting to arrive. */
  wave: KindCounts;
  ships: Ship[];
  nextShipId: number;
  /** Where the next arrival starts looking along `spawnPoints`. */
  spawnCursor: number;
  /** The next tick a ship of each kind still in the wave may arrive. */
  nextArrivalTick: number;
  /** The cannons the players were given this round, which the next wave grows by. */
  cannonsGiven: number;
  /** The fleet's shots in flight. */
  shots: FleetShot[];
  nextShotId: number;
  /** The next tick a target is handed to a ship, in a battle. */
  nextFireTick: number;
  /** The ship that fired last, by id: the next to fire is the next after it. */
  fireCursor: number;
  /** The tiles aimed at last, newest last, which the aim skips (CAMPAIGN §5.5). */
  aimed: number[];
  /** Team wall tiles cleared this battle, which the aim spreads its fire away from. */
  struck: number[];
  grunts: Grunt[];
  nextGruntId: number;
  /** Grunts still to land or be bred this round (CAMPAIGN §6.2). */
  gruntsLeft: number;
  /** Rounds until a frost ship joins the pool; null on a level without the countdown (§8.2). */
  frostshipCountdown: number | null;
  /** Castles the grunts have taken this level (CAMPAIGN §6.5), for its summary. */
  castlesTaken: number;
  /** The level was won in a battle or the pause after it, its look kept to the end (CA9). */
  wonInBattle: boolean;
  /** Ships sunk this level by kind, and grunts killed, for its summary. */
  sunk: KindCounts;
  gruntsKilled: number;
  /** The players' mines in the sea, oldest first, at most one a tile (CAMPAIGN §10.1). */
  mines: Mine[];
  /** Open sea, by tile: from the terrain, never changed, so not hashed. */
  sea: Uint8Array;
  /** Around the map's edge, clockwise: from the terrain too. */
  spawnPoints: SpawnPoint[];
  /**
   * The fleet's scripted shots fired this battle, in a level played by a script (the campaign's
   * training, docs/CAMPAIGN_TUTORIAL.md §5); absent from every other level, and hashed only where
   * present, so theirs are as they were.
   */
  scriptFired?: number;
  /**
   * Battered hulls (CAMPAIGN §10.2): ships of the current wave still to arrive at half their hits. Present
   * only where anyone holds it, and hashed only then, as Sturdy masonry's `wardsLeft` is: the
   * fleet's shots on the team's walls still to be lost this battle.
   */
  hullsLeft?: number | undefined;
  wardsLeft?: number | undefined;
  /**
   * Fewer soldiers (CAMPAIGN §10.2): the team's copies that struck a grunt down as the last battle
   * opened, and so sit this one out. Present only where anyone holds it.
   */
  cullsResting?: number | undefined;
}

const KIND_CODES: readonly ShipKind[] = ['raider', 'transport', 'frostship'];

/** The campaign's part of the fingerprint, after everything versus play hashes. */
/** No upgrades: versus play, or a player the level's rules have none for. */
const NO_UPGRADES: CampaignLevelRules['upgrades'][number] = {
  taken: [],
  shotSpeed: 1,
  firstHitExtra: 0,
  openingCannons: 0,
  roundCannons: 0,
  tower: null,
  towerDiscount: 0,
  seaMines: null,
  seaMinesMax: 30,
  icebreaker: false,
  weakHulls: 0,
  gruntCull: 0,
  masonry: 0,
  lookouts: 0,
  chisel: 0,
};

/** The copies of a minor upgrade the whole team holds, added up (CAMPAIGN §10.2). */
export function teamMinor(
  rules: { campaign?: CampaignLevelRules | undefined },
  lever: 'weakHulls' | 'gruntCull' | 'masonry' | 'lookouts',
): number {
  return (rules.campaign?.upgrades ?? []).reduce((sum, u) => sum + u[lever], 0);
}

/**
 * Battered hulls', Sturdy masonry's and the Sharpshooter's counters for a new level (CAMPAIGN §10.2): present only where
 * anyone holds them, so every other level's state and fingerprints are as they were.
 */
export function minorCounters(rules: {
  campaign?: CampaignLevelRules | undefined;
}): Pick<CampaignState, 'hullsLeft' | 'wardsLeft' | 'cullsResting'> {
  return {
    ...(teamMinor(rules, 'weakHulls') > 0 ? { hullsLeft: 0 } : {}),
    ...(teamMinor(rules, 'masonry') > 0 ? { wardsLeft: 0 } : {}),
    ...(teamMinor(rules, 'gruntCull') > 0 ? { cullsResting: 0 } : {}),
  };
}

/**
 * The hits a ship takes to sink (CAMPAIGN §5.1): its kind's, half of them rounded down for a weak
 * hull (§10.2, the user's, 2026-12-21: a transport of three at one, a frost ship of six at three),
 * never fewer than one.
 */
export function shipToughness(rules: CampaignLevelRules, ship: Ship): number {
  const kind = rules.fleet.hitsToSink[KIND_CODES.indexOf(ship.kind)] as number;
  return ship.weak === true ? Math.max(1, Math.floor(kind / 2)) : kind;
}

/** A player's upgrades in a campaign level (CAMPAIGN §10); none outside one. */
export function upgradesOf(
  rules: { campaign?: CampaignLevelRules | undefined },
  player: number,
): CampaignLevelRules['upgrades'][number] {
  return rules.campaign?.upgrades[player] ?? NO_UPGRADES;
}

export function hashCampaign(h: Hasher, campaign: CampaignState): void {
  for (const n of campaign.pool) h.i32(n);
  for (const n of campaign.wave) h.i32(n);
  h.i32(campaign.nextShipId)
    .i32(campaign.spawnCursor)
    .i32(campaign.nextArrivalTick)
    .i32(campaign.cannonsGiven);
  h.u32(campaign.ships.length);
  for (const s of campaign.ships) {
    h.i32(s.id)
      .u32(KIND_CODES.indexOf(s.kind))
      .i32(s.x)
      .i32(s.y)
      .i32(s.hits)
      .i32(s.heading)
      .i32(s.runs)
      .i32(s.restUntilTick)
      .i32(s.arrivedTick)
      .nullable(s.shotId)
      .i32(s.nextLandTick);
    // Hashed only where true, so every level without Battered hulls keeps its fingerprints.
    if (s.weak === true) h.bool(true);
    if (s.run === null) {
      h.bool(false);
    } else {
      const r = s.run;
      h.bool(true).i32(r.dx).i32(r.dy).i32(r.tiles).i32(r.startTick).i32(r.ticksPerTile);
    }
  }
  h.i32(campaign.nextShotId).i32(campaign.nextFireTick).i32(campaign.fireCursor);
  h.u32(campaign.shots.length);
  for (const s of campaign.shots) {
    h.i32(s.id).i32(s.shipId).i32(s.fromX).i32(s.fromY).i32(s.toX).i32(s.toY);
    h.i32(s.launchTick).i32(s.impactTick);
  }
  h.u32(campaign.aimed.length);
  for (const i of campaign.aimed) h.i32(i);
  h.u32(campaign.struck.length);
  for (const i of campaign.struck) h.i32(i);
  h.i32(campaign.nextGruntId).i32(campaign.gruntsLeft).nullable(campaign.frostshipCountdown);
  for (const n of campaign.sunk) h.i32(n);
  h.i32(campaign.castlesTaken);
  h.bool(campaign.wonInBattle);
  h.i32(campaign.gruntsKilled);
  h.u32(campaign.grunts.length);
  for (const g of campaign.grunts) {
    h.i32(g.id).i32(g.x).i32(g.y).i32(g.facing);
    h.i32(g.nextStepTick).i32(g.nextActTick).i32(g.nextBreedTick);
  }
  // Sea mines (CAMPAIGN §10.1): hashed only where any lies, so a level without them keeps the
  // fingerprints it was recorded with.
  if (campaign.mines.length > 0) {
    h.u32(campaign.mines.length);
    for (const m of campaign.mines) h.i32(m.tile).i32(m.owner).i32(m.round);
  }
  if (campaign.scriptFired !== undefined) h.i32(campaign.scriptFired);
  if (campaign.hullsLeft !== undefined) h.i32(campaign.hullsLeft);
  if (campaign.wardsLeft !== undefined) h.i32(campaign.wardsLeft);
  if (campaign.cullsResting !== undefined) h.i32(campaign.cullsResting);
}

/**
 * A copy a simulation ahead may change — a bot's rollout, the person's seat driven by one in a dev
 * fast-forward or on autopilot — sharing only what never changes: shared whole, a rollout stepping
 * a build phase landed its grunts in the match itself.
 */
export function copyCampaign(campaign: CampaignState): CampaignState {
  return {
    ...campaign,
    pool: [...campaign.pool],
    wave: [...campaign.wave],
    ships: campaign.ships.map((s) => ({ ...s, run: s.run === null ? null : { ...s.run } })),
    shots: campaign.shots.map((s) => ({ ...s })),
    aimed: [...campaign.aimed],
    struck: [...campaign.struck],
    grunts: campaign.grunts.map((g) => ({ ...g })),
    sunk: [...campaign.sunk],
    mines: campaign.mines.map((m) => ({ ...m })),
  };
}
