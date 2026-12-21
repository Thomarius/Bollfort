import { z } from 'zod';

import {
  CAMPAIGN_MAX_PLAYERS,
  CAMPAIGN_LEVELS,
  CampaignDifficultySchema,
  FleetAimSchema,
  FleetFireSchema,
  FleetTimingSchema,
  GruntTimingSchema,
  MapShapeSchema,
  ShipKindSchema,
  UpgradeKindSchema,
} from './campaign.js';

/** Shape of the crater a landed shot punches into a wall. */
export const CraterPatternSchema = z.enum(['single', 'plus5', 'square9']);
export type CraterPattern = z.infer<typeof CraterPatternSchema>;

const ms = z.number().int().nonnegative();

/** The special towers a player may bring (docs/SPECIAL_TOWERS.md), in their order everywhere. */
export const SPECIAL_KINDS = [
  'bertha',
  'architect',
  'rapid',
  'lightning',
  'biggest',
  'laser',
  'frost',
  'lullaby',
  'subwoofer',
  'drone',
  'fortified',
  'firering',
  'haunted',
] as const;
export const SpecialKindSchema = z.enum(SPECIAL_KINDS);
export type SpecialKind = z.infer<typeof SpecialKindSchema>;

/**
 * Towers no longer played, kept in the code so the recordings of matches that played them replay:
 * the Rapid Cannon, replaced by the Drone Tower (the user's, 2026-11-20; docs/SPECIAL_TOWERS.md
 * §5 DR). The default ruleset offers none of them, and no achievement asks for one.
 */
export const RETIRED_KINDS: readonly SpecialKind[] = ['rapid'];

/**
 * Towers on trial: offered and played as any, but asked for by no achievement until it is decided
 * whether they stay. None now: the Ring of Fire and the Haunted Tower, on trial from 2026-12-11,
 * were kept the same day (the user's, docs/SPECIAL_TOWERS.md §2.12, §2.13).
 */
export const TRIAL_KINDS: readonly SpecialKind[] = [];

/**
 * The towers the achievements count: every kind but the retired and those on trial — twelve since
 * the Ring of Fire and the Haunted Tower were kept (the user's, 2026-12-11), which Tower of Babel
 * asks for.
 */
export const COUNTED_KINDS: readonly SpecialKind[] = SPECIAL_KINDS.filter(
  (kind) => !RETIRED_KINDS.includes(kind) && !TRIAL_KINDS.includes(kind),
);

/**
 * What a tower may cost in cannons (the user's, 2026-10-16): every tower comes at two
 * costs, the dearer the stronger, and never at one — a tower is a trade of guns.
 */
export const TOWER_COSTS = [2, 3] as const;
export type TowerCost = (typeof TOWER_COSTS)[number];

/**
 * A tower at a cost — what a player brings to a match, named by both (`bertha3`), so a
 * loadout is one value on the wire, in a recording, a preference and a command line.
 */
export const TOWER_VARIANTS = [
  'bertha2',
  'bertha3',
  'architect2',
  'architect3',
  'rapid2',
  'rapid3',
  'lightning2',
  'lightning3',
  'biggest2',
  'biggest3',
  'laser2',
  'laser3',
  'frost2',
  'frost3',
  'lullaby2',
  'lullaby3',
  'subwoofer2',
  'subwoofer3',
  'drone2',
  'drone3',
  'fortified2',
  'fortified3',
  'firering2',
  'firering3',
  'haunted2',
  'haunted3',
] as const satisfies readonly `${SpecialKind}${TowerCost}`[];
export const TowerVariantSchema = z.enum(TOWER_VARIANTS);
export type TowerVariant = z.infer<typeof TowerVariantSchema>;

/**
 * A bot's tower as the host sets it in the lobby: `drawn` from the seed and its seat, as every
 * bot's was, a variant chosen, or null for none — a choice only the host makes, never a draw
 * (the user's, 2026-10-25).
 */
export const BotTowerSchema = z.union([z.literal('drawn'), TowerVariantSchema]).nullable();
export type BotTower = z.infer<typeof BotTowerSchema>;

export function variantOf(kind: SpecialKind, cost: TowerCost): TowerVariant {
  return `${kind}${cost}` as TowerVariant;
}

export function variantKind(variant: TowerVariant): SpecialKind {
  return variant.slice(0, -1) as SpecialKind;
}

export function variantCost(variant: TowerVariant): TowerCost {
  return Number(variant.slice(-1)) as TowerCost;
}

const footprint = z.tuple([z.number().int().positive(), z.number().int().positive()]);

/** What every tower's variant has: its footprint and its flight against a gun's. */
const towerFields = {
  footprint,
  /**
   * A factor on a shot's flight time, which is its reload: below 1 fires more often.
   * Exactly 1 leaves the flight as an ordinary gun's, tick for tick.
   */
  flightFactor: z.number().positive(),
};

/**
 * A tower's variants by cost, `"2"` and `"3"`, each with its own levers. A variant left
 * out is not offered — a tower that cannot be balanced at one cost comes at the other.
 */
function byCost<T extends z.ZodType>(variant: T) {
  return z
    .strictObject({ '2': variant.optional(), '3': variant.optional() })
    .refine((v) => v['2'] !== undefined || v['3'] !== undefined, {
      message: 'a tower needs a variant at one cost at least',
    });
}

const BerthaSchema = z.strictObject({
  ...towerFields,
  crater: CraterPatternSchema,
  /**
   * Hits a ship takes for each tile of the crater on it, in a campaign (CAMPAIGN §10); absent for
   * one. Versus play never reads it, and its rulesets never carry it.
   */
  fleetHitsPerTile: z.number().int().positive().optional(),
  /**
   * Hits a ship takes for the crater's middle tile on it, in a campaign, where it is to count for
   * more than the rest (the cost-2 Bertha, the user's, 2026-12-04); absent for `fleetHitsPerTile`.
   */
  fleetCentreHits: z.number().int().positive().optional(),
});
const ArchitectSchema = z.strictObject({
  ...towerFields,
  /** Tiles from its footprint's centre to a tile's centre: a circle (`inRepairReach`). */
  repairRadius: z.number().nonnegative(),
});
/** As many cannons on one footprint as it cost, a barrel each (`barrelsOf`). */
const RapidSchema = z.strictObject(towerFields);
/**
 * Strikes the tile aimed at on the instant, then jumps on to walls nearby (`strikeLightning`);
 * its reload is still an ordinary shot's flight to the tile aimed at, times `flightFactor`.
 */
const LightningSchema = z.strictObject({
  ...towerFields,
  /** Strikes after the first, each from the last; the balance's main lever (the user's). */
  jumps: z.number().int().nonnegative(),
  /** How far a jump reaches, in tiles from the last strike's centre to a tile's: a circle. */
  jumpRadius: z.number().positive(),
  /** The chance a jump strikes a tile at random in its reach rather than a wall. */
  missChance: z.number().min(0).max(1),
});

/**
 * The Biggest Bertha (2026-10-17, the user's): one enormous shell a combat phase, its
 * crater a circle. Its flight is fixed, whatever the distance — and the flight is the reload,
 * so a flight as long as the combat phase fires it once in each.
 */
const BiggestSchema = z.strictObject({
  footprint,
  /** The shell's flight, in milliseconds, near or far alike. */
  flightMs: z.number().int().positive(),
  /**
   * The crater: every tile whose centre is no farther than this from the tile aimed at, in
   * tiles — a circle, as the Architect's reach is (radius 3 clears 29 tiles, 4 clears 49).
   */
  craterRadius: z.number().nonnegative(),
});

/**
 * The Laser Tower (2026-10-21, the user's): a beam on the instant from the tower through the
 * tile aimed at and on to the map's edge, clearing the first `pierce` opponents' walls on its
 * line (`fireLaser`). Its reload is an ordinary shot's flight to the first wall it clears —
 * to the tile aimed at if it clears none — times `flightFactor`.
 */
const LaserSchema = z.strictObject({
  ...towerFields,
  /**
   * Walls the beam clears before it stops; the balance's lever. A fraction is the chance of
   * one more — 3.5 clears 3, and a fourth half the time (the user's).
   */
  pierce: z.number().positive(),
});

/**
 * The Frost Cannon (2026-10-21, the user's): an ordinary shot, but the tile it hits — wall or
 * ground — is frozen for the first `freezeShare` of the next build phase, nothing to be built on
 * it (`freezeTile`). Its reload an ordinary shot's flight, times `flightFactor`.
 */
const FrostSchema = z.strictObject({
  ...towerFields,
  /**
   * The share of the next build phase a tile it hits stays frozen, from its start; the balance's
   * lever (the user's). 1 is the whole phase, its overtime too.
   */
  freezeShare: z.number().positive().max(1),
  /**
   * Whether a whole phase's freeze (`freezeShare` 1) lasts through the overtime too, or thaws as
   * the build clock runs out (the user's, 2026-10-21, a lever of its own). Less than a whole
   * phase ends before the overtime either way.
   */
  throughOvertime: z.boolean(),
});

/**
 * The Lullaby Tower (2026-10-21, the user's, an area of effect): an ordinary shot, and the
 * `targets` viable enemy guns nearest the tile it hits, within `sleepRadius`, are lulled once
 * each; a gun lulled as often as it cost falls asleep for `sleepMs`, its reload paused
 * (`singLullaby`). Its own reload an ordinary shot's flight, times `flightFactor`.
 */
const LullabySchema = z.strictObject({
  ...towerFields,
  /** How long a gun sleeps, in milliseconds of combat; a lever (the user's). */
  sleepMs: z.number().int().positive(),
  /**
   * How far from the tile hit a gun is reached, in tiles to the nearest tile of its footprint;
   * null for anywhere on the map. A lever.
   */
  sleepRadius: z.number().positive().nullable(),
  /** How many guns a shot lulls at most, the nearest first; a lever. */
  targets: z.number().int().positive(),
  /** Kinds of tower never lulled (the user's: the Biggest Bertha). */
  immune: z.array(SpecialKindSchema),
  /**
   * Kinds of tower lulled as a cannon is, asleep after one lullaby (the user's: the Architect,
   * which fires as a cannon in combat; its repair, after combat, untouched).
   */
  asCannons: z.array(SpecialKindSchema),
  /**
   * Lullabies a special tower needs to fall asleep, whatever it cost; null for as many as it
   * cost. A lever: 2 kept (the soaks, 2026-10-22), a cannon always 1.
   */
  towerLulls: z.number().int().positive().nullable(),
});

/**
 * The Subwoofer (2026-10-30, the user's, reworked the same day): the click sets a direction, as
 * the Laser Tower's does, and a wave `waveWidth` lanes wide travels from the tower through it,
 * each lane clearing the first wall it reaches (`sendWave`). Its reload an ordinary shot's flight
 * to the nearest wall a lane would clear, times `flightFactor`.
 */
const SubwooferSchema = z.strictObject({
  ...towerFields,
  /** How fast a wave's lanes travel, in tiles a second along the line's longer axis. */
  waveTilesPerSecond: z.number().positive(),
  /**
   * Lanes a wave is wide, side by side a tile apart, centred on the line aimed; each clears a
   * wall. The lever by cost (the user's, 2026-10-30): 2 at cost 2, 3 at cost 3.
   */
  waveWidth: z.number().int().positive(),
});

/**
 * The Drone Tower (2026-11-20, the user's, a trial): never fired by a click. A barrel for each
 * cannon it cost, as the Rapid Cannon's, each launching on its own whenever loaded at a wall drawn
 * at random within `radius` of its owner's last shot (`launchDrones`). Its reload an ordinary
 * shot's flight from the tower, times `flightFactor`.
 */
const DroneSchema = z.strictObject({
  ...towerFields,
  /**
   * How far from the tile of its owner's last shot a wall may be drawn, in tiles from that tile's
   * centre to the wall's, a circle; a lever — wider is more chaos and less worth.
   */
  radius: z.number().positive(),
  /**
   * The least time between two launches of one tower, so a full tower ripples rather than firing
   * every barrel on one tick. Counted from the last launch still in the air, so it must stay below
   * the shortest flight (`baseFlightMs` times `flightFactor`), which it is by far.
   */
  launchGapMs: ms,
});

/**
 * The Fortified Tower (2026-11-21, the user's, kept 2026-11-22): wall that cannot be destroyed.
 * Its footprint counts as wall for everything — the escape flood, the sweep, a drone's or a bolt's choice of
 * target — but nothing clears it, and an opponent's beam or wave stops at it. Placed on its
 * owner's sealed ground or over their own wall; active while it touches their sealed ground.
 */
const FortifiedSchema = z.strictObject({
  ...towerFields,
  /**
   * Whether it also fires, as an ordinary cannon from its centre, its reload `flightFactor`
   * times a gun's. Without, it is wall alone: never fired, never lulled. A lever (the user's).
   */
  fires: z.boolean(),
  /** Barrels when it fires, each with its own flight as a Rapid Cannon's; 1 when absent. A lever. */
  barrels: z.number().int().positive().optional(),
});

/**
 * The Ring of Fire (2026-12-11, the user's, a trial): an impact tower whose shot spares the tile
 * clicked and sets a ring of fire round it, `radius` from its centre. The fire runs round the ring
 * both ways from the side nearest the tower and burns opponents' walls it reaches — `burns` of
 * them at most, drawn as it is lit. Its reload an ordinary shot's flight to the tile clicked,
 * times `flightFactor`.
 */
const FireRingSchema = z.strictObject({
  ...towerFields,
  /**
   * The ring's radius in tiles: its tiles are those whose centre lies within half a tile of it
   * from the clicked tile's centre. What the tower is, so one value at both costs (the user's).
   */
  radius: z.number().positive(),
  /**
   * Walls the ring burns at most, drawn at random among those on it as it is lit; a fraction is
   * the chance of one more, as the Laser's `pierce`. The lever by cost.
   */
  burns: z.number().positive(),
  /** How fast the fire runs round the ring, in ring tiles a second each way. */
  fireTilesPerSecond: z.number().positive(),
  /**
   * A campaign's (CAMPAIGN §10): the hits a ring tile on a ship deals, as long as the ship needs
   * that many to sink, `burns` bounding them all (the user's, 2026-12-11); absent for one.
   */
  fleetHitsPerTile: z.number().int().positive().optional(),
});

/**
 * The Haunted Tower (2026-12-11, the user's, a trial): an impact tower whose shot lands as an
 * ordinary one, and the wall it clears is haunted — a ghost on that tile which strikes it again in
 * the battles after, at the moment into the battle the shot landed, and the tiles beside it with
 * it. Its reload an ordinary shot's flight, times `flightFactor`.
 */
const GhostAreaSchema = z.enum(['line', 'cross']);
const HauntedSchema = z.strictObject({
  ...towerFields,
  /**
   * What its shot clears: `single`, the tile hit, as a cannon's; `line`, that and the two beside
   * it left and right or above and below, drawn as it lands. Only the tile hit is haunted.
   */
  shot: z.enum(['single', 'line']),
  /**
   * The ghost's strikes, one a battle from the next on, each striking its tile and beside it:
   * `line`, the two beside it one way or the other, drawn as it strikes; `cross`, all four. The
   * lever by cost (the user's).
   */
  strikes: z.array(GhostAreaSchema).min(1),
  /**
   * In a campaign (the user's, 2026-12-11; CAMPAIGN §10), where the ships sail on: every shot
   * leaves a ghost where it lands, hit or miss, whenever it lands. After `fleetDelayMs` of combat
   * it spends `fleetHits` on the ships and grunts within `fleetRadius` tiles of that tile, the
   * nearest first, a ship taking what it needs to sink and a grunt one; with none in reach it
   * tries again `fleetDelayMs` later, from battle to battle until the level ends. Set by the campaign's `upgrades.tower.variants`;
   * versus play never reads them.
   */
  fleetDelayMs: ms.optional(),
  fleetRadius: z.number().positive().optional(),
  fleetHits: z.number().int().positive().optional(),
});

/**
 * Special towers (docs/SPECIAL_TOWERS.md): a cannon with an ability of its own, bought in
 * the cannon phase for several ordinary ones. Whether they are played at all is `enabled`,
 * which a match's settings write; the rest is each variant's balance.
 */
export const SpecialsSchema = z.strictObject({
  enabled: z.boolean(),
  /** Towers a player may buy in one cannon phase. */
  perRound: z.number().int().positive(),
  /**
   * Towers that may stand on a player's island at once; null for no limit. A continue
   * wipes the island, its towers with it, and so frees the count.
   */
  maxOwned: z.number().int().positive().nullable(),
  /** Offence: a wider crater, fired first whenever it is ready. */
  bertha: byCost(BerthaSchema),
  /** Defence: rebuilds its owner's walls lost to shots nearby once a barrage is over. */
  architect: byCost(ArchitectSchema),
  /**
   * More guns in less room: its cost in cannons, stacked. Retired (2026-11-20) for the Drone
   * Tower: absent from the default ruleset, and so not offered; kept for the rulesets of old
   * recordings, which carry it.
   */
  rapid: byCost(RapidSchema).optional(),
  /**
   * Strikes at once and jumps from wall to wall (2026-10-17). Absent from rulesets written
   * before it — v0.9.7's recordings — and then not offered.
   */
  lightning: byCost(LightningSchema).optional(),
  /**
   * One enormous shell a combat phase (2026-10-17). Absent from rulesets written before it —
   * v0.9.9's recordings — and then not offered.
   */
  biggest: byCost(BiggestSchema).optional(),
  /**
   * A beam through the first walls on its line (2026-10-21). Absent from rulesets written
   * before it — v0.9.11's recordings — and then not offered.
   */
  laser: byCost(LaserSchema).optional(),
  /**
   * Freezes the tile it hits against building (2026-10-21). Absent from rulesets written before
   * it, and then not offered.
   */
  frost: byCost(FrostSchema).optional(),
  /**
   * Puts the nearest enemy gun to sleep (2026-10-21). Absent from rulesets written before it, and
   * then not offered.
   */
  lullaby: byCost(LullabySchema).optional(),
  /**
   * Sends waves on its own towards the nearest enemy wall (2026-10-30). Absent from rulesets
   * written before it, and then not offered.
   */
  subwoofer: byCost(SubwooferSchema).optional(),
  /**
   * Fires on its own near its owner's last shot (2026-11-20, a trial). Absent from rulesets
   * written before it, and then not offered.
   */
  drone: byCost(DroneSchema).optional(),
  /**
   * Indestructible wall (2026-11-21, kept 2026-11-22). Absent from rulesets written before it, and then
   * not offered.
   */
  fortified: byCost(FortifiedSchema).optional(),
  /**
   * A ring of fire round the tile clicked (2026-12-11, a trial). Absent from rulesets written
   * before it, and then not offered.
   */
  firering: byCost(FireRingSchema).optional(),
  /**
   * Ghosts that strike again in the next combat (2026-12-11, a trial). Absent from rulesets
   * written before it, and then not offered.
   */
  haunted: byCost(HauntedSchema).optional(),
});
export type Specials = z.infer<typeof SpecialsSchema>;
export type BerthaVariant = z.infer<typeof BerthaSchema>;
export type ArchitectVariant = z.infer<typeof ArchitectSchema>;
export type RapidVariant = z.infer<typeof RapidSchema>;
export type LightningVariant = z.infer<typeof LightningSchema>;
export type BiggestVariant = z.infer<typeof BiggestSchema>;
export type LaserVariant = z.infer<typeof LaserSchema>;
export type FrostVariant = z.infer<typeof FrostSchema>;
export type LullabyVariant = z.infer<typeof LullabySchema>;
export type SubwooferVariant = z.infer<typeof SubwooferSchema>;
export type DroneVariant = z.infer<typeof DroneSchema>;
export type FortifiedVariant = z.infer<typeof FortifiedSchema>;
export type FireRingVariant = z.infer<typeof FireRingSchema>;
export type HauntedVariant = z.infer<typeof HauntedSchema>;
export type VariantConfig =
  | BerthaVariant
  | ArchitectVariant
  | RapidVariant
  | LightningVariant
  | BiggestVariant
  | LaserVariant
  | FrostVariant
  | LullabyVariant
  | SubwooferVariant
  | DroneVariant
  | FortifiedVariant
  | FireRingVariant
  | HauntedVariant;

/** The variants the ruleset offers, in their order everywhere. */
export function offeredVariants(specials: Specials): TowerVariant[] {
  return TOWER_VARIANTS.filter((v) => specials[variantKind(v)]?.[variantCost(v)] !== undefined);
}

/** A variant's levers; throws for one the ruleset does not offer, which the sim never allows. */
export function variantConfig(specials: Specials, variant: TowerVariant): VariantConfig {
  const found = specials[variantKind(variant)]?.[variantCost(variant)];
  if (found === undefined) throw new Error(`${variant} is not offered by this ruleset`);
  return found;
}

/**
 * The towers' levers with a campaign's own laid over them, by variant (`lightning2`) and lever
 * (CAMPAIGN §10): a level's ruleset carries the result, versus play's never. A variant the
 * ruleset does not offer is left out; the result is to be parsed, which refuses an unknown lever.
 */
export function campaignSpecials(
  specials: Specials,
  variants: Readonly<Record<string, Readonly<Record<string, number>>>>,
): Specials {
  const laid: Record<string, unknown> = { ...specials };
  for (const [variant, levers] of Object.entries(variants)) {
    if (!(TOWER_VARIANTS as readonly string[]).includes(variant)) continue;
    const kind = variantKind(variant as TowerVariant);
    const cost = variantCost(variant as TowerVariant);
    const byCost = laid[kind] as Record<string, object> | undefined;
    const found = byCost?.[cost];
    if (byCost === undefined || found === undefined) continue;
    laid[kind] = { ...byCost, [cost]: { ...found, ...levers } };
  }
  return laid as Specials;
}

/**
 * Towers off, for rulesets written before they existed — recordings above all. With
 * `enabled` false no other value is ever read.
 */
const SPECIALS_OFF: Specials = {
  enabled: false,
  perRound: 1,
  maxOwned: 3,
  bertha: { '3': { footprint: [2, 2], flightFactor: 1, crater: 'plus5' } },
  architect: { '2': { footprint: [2, 2], flightFactor: 1, repairRadius: 2 } },
  rapid: { '2': { footprint: [2, 2], flightFactor: 1 } },
};

/**
 * One campaign level as a match plays it (docs/CAMPAIGN.md §15.1), built from the campaign's
 * config by `campaignRuleset` (`@bollfort/campaign`) so that it travels in the snapshot and the
 * recording's header: everything the simulation reads of the campaign is here. The fleet, grunts
 * and fire join it as they are built.
 */
export const CampaignLevelSchema = z.strictObject({
  difficulty: CampaignDifficultySchema,
  /** The level's index in the campaign's `levels`, 0 to 5. */
  level: z
    .number()
    .int()
    .min(0)
    .max(CAMPAIGN_LEVELS - 1),
  /** The shape its map is generated in (CAMPAIGN §3.1). */
  shape: MapShapeSchema,
  /** Its map (CAMPAIGN §3): configured for the player count, where versus play measures it. */
  map: z.strictObject({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    /** Open water along every sea edge. */
    seaMarginTiles: z.number().int().positive(),
    /** The land's share of the map. */
    landFraction: z.number().gt(0).lt(1),
    /** The coastline's noise, in tiles either way, and its frequency. */
    coastNoise: z.strictObject({
      amplitudeTiles: z.number().nonnegative(),
      frequency: z.number().positive(),
    }),
    lakes: z.number().int().nonnegative(),
    lakeRadiusTiles: z.number().int().positive(),
    /** No spawn point this close to land. */
    spawnClearanceTiles: z.number().int().nonnegative(),
    /** Castles on the map, for every player together (CAMPAIGN §3.4). */
    castles: z.number().int().positive(),
  }),
  /** The enemy fleet (CAMPAIGN §5). */
  fleet: z.strictObject({
    /** Every ship the level will send, raider / transport / frostship, scaled for the players. */
    pool: z.tuple([
      z.number().int().nonnegative(),
      z.number().int().nonnegative(),
      z.number().int().nonnegative(),
    ]),
    /** Ships afloat at once. */
    maxAfloat: z.number().int().positive(),
    /**
     * A wave's level and round share scaled for a team, as its cannons are by their number
     * (CAMPAIGN §5.2, the user's, 2026-11-30); 1, as before it, for a level recorded without it.
     */
    waveScale: z.number().positive().default(1),
    /**
     * Rounds the fleet reckons the level already in at its start: 0 on the campaign's first level,
     * more on later ones, for its ships' speed and its waves' round bonus (§5.2–§5.3). Not shown.
     */
    roundOffset: z.number().int().nonnegative(),
    /** Each kind's share of the fleet's threat, raider / transport / frost ship (§8.3). */
    weights: z.tuple([
      z.number().int().nonnegative(),
      z.number().int().nonnegative(),
      z.number().int().nonnegative(),
    ]),
    /** Rounds between frost ships added to the pool on top of it; null for none (§8.2). */
    frostshipEvery: z.number().int().positive().nullable(),
    /** Hits each kind takes to sink at this level, raider / transport / frostship (§5.1). */
    hitsToSink: z.tuple([
      z.number().int().positive(),
      z.number().int().positive(),
      z.number().int().positive(),
    ]),
    timing: FleetTimingSchema,
    aim: FleetAimSchema,
    fire: FleetFireSchema,
  }),
  /** The grunts the transports land (CAMPAIGN §6.2). */
  grunts: z.strictObject({
    /** Grunts a round may land, by rounds played in the campaign, the last for every later. */
    allowance: z.array(z.number().int().nonnegative()).min(1),
    /** The allowance's factor: the difficulty's, and more for more players. */
    factor: z.number().positive(),
    timing: GruntTimingSchema,
  }),
  /**
   * Each player's upgrades, by player (CAMPAIGN §10): those taken, and what they come to — the
   * player's shots fly `shotSpeed` times as fast, a ship takes `firstHitExtra` hits more from the
   * first of their shots to strike it, and they open the level with `openingCannons` cannons more.
   */
  upgrades: z
    .array(
      z.strictObject({
        taken: z.array(UpgradeKindSchema),
        shotSpeed: z.number().min(1),
        firstHitExtra: z.number().int().nonnegative(),
        openingCannons: z.number().int().nonnegative(),
        /** Cannons more at every later placement, never counted in the waves' size. */
        roundCannons: z.number().int().nonnegative(),
        /** The special tower the player brings, from the Special tower card, or null. */
        tower: TowerVariantSchema.nullable(),
        /** Cannons off the tower's price at the level's opening placement. */
        towerDiscount: z.number().int().nonnegative(),
        /**
         * CA18's (CAMPAIGN §10.1), each absent from a level recorded before them. Sea mines: the
         * battles a mine of the player's lasts, 0 for the level; null for none.
         */
        seaMines: z.number().int().nonnegative().nullable().default(null),
        /** Mines the player may have lying at once, the oldest cleared for a new one. */
        seaMinesMax: z.number().int().positive().default(30),
        /** The Icebreaker: the player's pieces may go on ice, which thaws under them. */
        icebreaker: z.boolean().default(false),
        /**
         * The minor upgrades (CAMPAIGN §10.2), their copies added up, each absent from a level
         * recorded before them: ships of each wave arriving at half their hits; grunts struck down
         * as battles open, a copy resting a battle after it strikes; the fleet's shots on the team's walls lost at each battle's start;
         * ships fewer in the level's first wave; the player's first pieces of each build phase
         * dealt as `chiselPiece`. Fine powder and Spare gun are in `shotSpeed` and
         * `openingCannons`.
         */
        weakHulls: z.number().int().nonnegative().default(0),
        gruntCull: z.number().int().nonnegative().default(0),
        masonry: z.number().int().nonnegative().default(0),
        lookouts: z.number().int().nonnegative().default(0),
        chisel: z.number().int().nonnegative().default(0),
      }),
    )
    .min(1)
    .max(CAMPAIGN_MAX_PLAYERS),
  /** The build phases a frost ship's ice lasts, as the campaign's config has them (CAMPAIGN §7). */
  ice: z.strictObject({
    early: z.number().int().positive(),
    late: z.number().int().positive(),
    lateFromRound: z.number().int().nonnegative(),
  }),
  /** The campaign's own points, on top of ground and guns (CAMPAIGN §11). */
  scoring: z.strictObject({
    /** Per hit on a ship. */
    hitPoints: z.number().int().nonnegative(),
    /** Per grunt shot. */
    gruntPoints: z.number().int().nonnegative(),
    /** On sinking one, to whoever's shot sank it, raider / transport / frostship. */
    sinkPoints: z.tuple([
      z.number().int().nonnegative(),
      z.number().int().nonnegative(),
      z.number().int().nonnegative(),
    ]),
    /** The difficulty's factor on every campaign point. */
    multiplier: z.number().positive(),
  }),
  /** The level is survived once this many rounds have been played in it (CAMPAIGN §8.3). */
  maxRounds: z.number().int().positive(),
  /** Or once the fleet's threat has fallen below this, scaled for the players (§8.3). */
  threshold: z.number().nonnegative(),
  /** A grunt on land adds to the threat, a gun of the team's takes from it (§8.3). */
  threat: z.strictObject({
    perGrunt: z.number().int().nonnegative(),
    perCannon: z.number().int().nonnegative(),
  }),
  /** The first build phase deals the size schedule's pieces of this round (CAMPAIGN §7.4). */
  pieceStartRound: z.number().int().min(1),
  /** The piece Mason's chisel deals (CAMPAIGN §10.2), by name: the single block. */
  chiselPiece: z.string().default('i1'),
  /**
   * What earlier levels left: each player's score, by player. Not the rounds played: a level's
   * fleet, grunts and ice count only its own (CAMPAIGN §5.2, the user's, 2026-11-28).
   */
  carry: z.strictObject({
    scores: z.array(z.number().int()),
  }),
  /**
   * The fleet played by a script in place of its chance (docs/CAMPAIGN_TUTORIAL.md §5): the
   * campaign's training only, where every lesson needs a certainty. Absent in every real level, so
   * their fleet, grunts and fingerprints are as they were.
   */
  script: z
    .strictObject({
      /**
       * Every ship of the level in the order they come, which are their ids: each arrives as the
       * round it names opens its build phase (0, as the castles are chosen) on its tile, the
       * top-left of its footprint, and sails its runs in turn in every battle, round and round,
       * resting between them. A ship with no runs stays where it came.
       */
      ships: z
        .array(
          z.strictObject({
            kind: ShipKindSchema,
            round: z.number().int().nonnegative(),
            x: z.number().int().nonnegative(),
            y: z.number().int().nonnegative(),
            runs: z.array(
              z.strictObject({
                dx: z.number().int().min(-1).max(1),
                dy: z.number().int().min(-1).max(1),
                tiles: z.number().int().positive(),
                tileMs: z.number().int().positive(),
              }),
            ),
            restMs: z.number().int().nonnegative(),
          }),
        )
        .min(1)
        .refine(
          (ships) => ships.every((s, i) => i === 0 || (ships[i - 1]?.round ?? 0) <= s.round),
          {
            message: "the script's ships come in the order of their rounds",
          },
        ),
      /**
       * The fleet's targets by battle, the first battle's first: fired in order, one at each turn
       * the fleet's guns have, by whichever ship's turn it is. Spent, the fleet fires at `splashes`
       * in turn, water by the coast, so it never falls silent and breaks nothing more.
       */
      shots: z.array(z.array(z.strictObject({ x: z.number().int(), y: z.number().int() }))),
      splashes: z.array(z.strictObject({ x: z.number().int(), y: z.number().int() })).min(1),
      /**
       * Each grunt's blow, by its id: the moment of every battle it strikes in, or null for none —
       * so a castle falls when the lesson needs it and no other blow falls.
       */
      smashMs: z.array(z.number().int().nonnegative().nullable()),
    })
    .optional(),
});
export type CampaignLevelRules = z.infer<typeof CampaignLevelSchema>;
export type CampaignScript = NonNullable<CampaignLevelRules['script']>;

/** A mutator's id (docs/MUTATORS.md), as the config names it and the table and the ruleset carry it. */
export const MutatorIdSchema = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]*$/)
  .max(32);
export type MutatorId = z.infer<typeof MutatorIdSchema>;

export const RulesetSchema = z
  .strictObject({
    tickRateHz: z.number().int().positive().max(120),

    players: z.strictObject({
      /** One only in a campaign (refined below): versus play needs an opponent. */
      min: z.number().int().min(1),
      max: z.number().int().max(8),
    }),

    phases: z.strictObject({
      castleSelectMs: ms,
      combatMs: ms,
      buildMs: ms,
      cannonPlaceMs: ms,
      /**
       * Breathing room after a phase's clock runs out, before the announcement
       * for the next one begins. Shots still in the air land during it.
       */
      endOfPhasePauseMs: ms,
      /**
       * How long the phase announcement takes to cross the screen. The next phase
       * does not begin until it has left, so this is match timing, not decoration.
       */
      transitionBannerMs: ms,
      /**
       * Added to the intermission when somebody spends a continue or is knocked out,
       * so the banner announcing it has the board to itself. In the ruleset rather
       * than the client because it lengthens a phase, and phase length is part of what
       * every client has to agree on.
       */
      continueBannerMs: ms,
    }),

    cannons: z.strictObject({
      startingCount: z.number().int().nonnegative(),
      /** Cannons granted for enclosing the first castle — the main one, see below. */
      firstCastleReward: z.number().int().nonnegative(),
      /** Additional cannons per castle beyond the first. */
      perAdditionalCastleReward: z.number().int().nonnegative(),
      /**
       * The first castle's reward goes to the **main castle** — the one the player chose,
       * afresh after each continue — and only while it is sealed; every other sealed
       * castle earns `perAdditionalCastleReward`, as in the original. Off, the first
       * sealed castle earns it, whichever it is. Defaults off so that recordings made
       * before it existed replay as they were played.
       */
      firstRewardForMainCastle: z.boolean().default(false),
      footprint: z.tuple([z.number().int().positive(), z.number().int().positive()]),
      /** A cannon outside an enclosed region cannot fire, but survives. */
      inertWhenNotEnclosed: z.boolean(),
      /** Hard cap on total cannons per player; null = uncapped. */
      maxTotal: z.number().int().positive().nullable(),
      /**
       * An experiment (the user's, 2026-12-02), the switch for it: after this many refused
       * placements in a row, a person's cannon phase ends and the cannons left are lost, so a
       * player short of room is not made to fill it. The client counts the refusals, which
       * never reach the match, and sends `skip_cannons` at the last; the match refuses it
       * while this is null. Null, off, by default so recordings made before it replay.
       */
      skipAfterMisses: z.number().int().positive().nullable().default(null),
    }),

    shots: z.strictObject({
      baseFlightMs: ms,
      /** Flight time scales with distance: base + perTile * tiles. */
      perTileFlightMs: z.number().nonnegative(),
      maxRangeTiles: z.number().int().positive().nullable(),
      craterPattern: CraterPatternSchema,
      damagesWalls: z.boolean(),
      /**
       * Whether a shot may destroy wall its own player built. Off, a target on your own
       * island is refused outright and only a live opponent's wall is ever cleared —
       * otherwise shooting a spare stretch of your own wall would score for damage you
       * were going to repair anyway.
       */
      damagesOwnWalls: z.boolean(),
    }),

    specials: SpecialsSchema.default(SPECIALS_OFF),

    build: z.strictObject({
      /**
       * Stubborn pieces (docs/MUTATORS.md §4.3): each piece is dealt in a rotation drawn from the
       * seed and goes down only in it. Off by default, so recordings made before it replay.
       */
      fixedOrientation: z.boolean().default(false),
      /**
       * Crazy tiles (docs/MUTATORS.md §5.2): one place of every round's queue, drawn afresh each
       * round between `slots`' two places (0 the first, both included) and the same for every
       * player on that round, is drawn from these pieces, by weight, in place of the bag; null,
       * never. A wild piece that fits nowhere on its holder's ground is passed over. Null by
       * default, so recordings made before it replay.
       */
      wildPiece: z
        .strictObject({
          slots: z
            .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
            .refine(([a, b]) => a <= b, { message: 'the first place must not be after the last' }),
          pieces: z
            .array(z.strictObject({ name: z.string(), weight: z.number().positive() }))
            .min(1),
        })
        .nullable()
        .default(null),
      /**
       * After the build clock runs out, a short window in which every player may place
       * the one piece they are holding, and no more — so a piece being lined up as the
       * clock hit zero is not simply lost. Ends early once everyone still in has used
       * it. Zero turns it off.
       */
      overtimeMs: z.number().int().nonnegative(),
      /** All players draw from one seeded sequence, so luck is never a factor. */
      sharedPieceSequence: z.boolean(),
      restrictToOwnIsland: z.boolean(),
      /** Piece names must exist in the simulation's catalogue. Weights are relative. */
      pieces: z
        .array(
          z.strictObject({
            name: z.string().min(1),
            weight: z.number().positive(),
          }),
        )
        .min(1),
      /**
       * Which piece sizes are in the bag, by round.
       *
       * The draw narrows as a match goes on: small pieces that can plug any gap give
       * way to large ones that cannot, so sealing gets harder for everyone. This is
       * the game's difficulty ramp, and the one thing in the rules that forces a long
       * match toward a resolution.
       *
       * Each band applies from its round until the next one begins; the last runs to
       * the end of the match.
       */
      sizeSchedule: z
        .array(
          z.strictObject({
            fromRound: z.number().int().nonnegative(),
            sizes: z.array(z.number().int().min(1).max(5)).min(1),
          }),
        )
        .min(1),
      /**
       * Pieces dealt in this order from each build phase's first, by name, before the draw
       * takes over: the tutorial's, which hands out exactly the piece each gap needs
       * (docs/TUTORIAL.md). Absent in every match, so their deal is the draw alone.
       */
      pieceScript: z.array(z.string().min(1)).min(1).optional(),
    }),

    enclosure: z.strictObject({
      /**
       * Connectivity of the escape flood, not of the wall. 8 means the sea slips
       * through a diagonal join, so a sealing wall must be a 4-connected loop and
       * has to include its corners. 4 would let a diagonal step stand in for one.
       */
      connectivity: z.union([z.literal(4), z.literal(8)]),
      /**
       * A sealed region on a player's island holding no castle — a pocket — is their
       * territory for every purpose (guns, points) while they hold a sealed castle
       * anywhere, as in the original. False: only regions round a castle count. Pockets
       * never keep a player in the round: surviving still needs a sealed castle.
       */
      castlelessRegionsCount: z.boolean(),
      /**
       * Between the build phase and the next barrage, clear wall that is doing no
       * work: loose ends, and anything not linked to sealed ground. Without it the
       * board silts up with stray blocks, and the space a cannon needs goes with it.
       */
      sweepOrphanedWalls: z.boolean(),
    }),

    elimination: z.strictObject({
      onZeroEnclosedCastles: z.boolean(),
      simultaneousIsDraw: z.boolean(),
      /**
       * When every team is out, the best team score wins however early each went out, a
       * tie shared (the user's, 2026-12-02): a match where everyone fell, Sudden death's
       * above all, still has a winner. Over `simultaneousIsDraw` when set. Off by
       * default so recordings made before replay as they ended.
       */
      allOutOnPoints: z.boolean().default(false),
      /**
       * Whether a member failing with the team's pool of lives empty puts the whole team out,
       * sealed members too, and the pool's lives go to failing members in seat order. Off in
       * the default ruleset (the user's, 2026-12-03): only that member goes out, the rest play
       * on and may still win, and where fewer lives are left than members failing, who gets
       * one is drawn from the seed. On by default so recordings made before replay as they
       * ended.
       */
      teamOutTogether: z.boolean().default(true),
      /**
       * Lives. Failing to seal a castle spends one instead of ending the match: the
       * island is wiped, a fresh castle is chosen, and a new ring is raised around it.
       * Zero means failing is final, which is how the game behaved before this existed.
       */
      continues: z.number().int().nonnegative(),
      /**
       * Extra opening cannons per continue already spent, so a player on their last
       * life fields more guns than one on their first.
       */
      extraCannonsPerContinue: z.number().int().nonnegative(),
      /**
       * The most extra cannons a continue can bring. The bonus counts lives spent by the
       * whole team, which in a large team would otherwise grow past any sense.
       */
      maxExtraCannons: z.number().int().nonnegative(),
      /**
       * Whether a continue also rewinds the player's piece schedule to round one.
       *
       * The schedule widens with the round, so this hands somebody starting again the
       * small pieces they need to close a ring — and leaves whoever has survived
       * longest working with the awkward ones. It makes the round a *personal* count,
       * which is why it cannot coexist with a shared piece sequence.
       */
      resetPieceScheduleOnContinue: z.boolean(),
    }),

    teams: z.strictObject({
      /**
       * Who may place pieces on a teammate's island. People by default: a bot laying
       * wall on a person's island against their plan would be infuriating, while a
       * bot replans around a person's help as it does around a breach. The piece comes
       * from the placer's own queue, so helping spends their own build time.
       */
      crossIslandBuild: z.enum(['none', 'humans', 'all']),
    }),

    /**
     * Points, banked at each build-phase resolution by every player holding a sealed
     * castle. With a cap they decide most matches, so these weights are the balance.
     */
    scoring: z.strictObject({
      /**
       * The match ends at the resolution of this round, and the highest-scoring
       * survivor wins. Null means no cap, which exists for tests about elimination:
       * the game is balanced around the cap, and a host cannot choose to lift it.
       */
      maxRounds: z.number().int().positive().nullable(),
      /** Per opponent's wall tile destroyed during the round. */
      wallPoints: z.number().int().nonnegative(),
      /** Per tile of sealed territory, pockets and castle and gun footprints included. */
      tilePoints: z.number().int().nonnegative(),
      /**
       * The old rule: the tiles multiplied by the castles sealed, which grew with the square
       * of the castles held (ARCHIVE 13ze). Off since 2026-10-14; defaults on so that
       * recordings made before it existed replay as they were played.
       */
      castleMultiplier: z.boolean().default(true),
      /**
       * Per gun firing at the resolution — standing on sealed territory once the round is
       * resolved, so not the guns just earned. Defaults to none, the old rule, for the
       * same recordings.
       */
      gunPoints: z.number().int().nonnegative().default(0),
      /**
       * Whether damage still scores for a player who ends the round without a sealed
       * castle. Off by default: failing to seal forfeits the round's points entirely.
       */
      scoreDamageOnFailedRound: z.boolean(),
      /**
       * Golden round (docs/MUTATORS.md §4.1): the points banked at the resolution of round
       * `maxRounds` — ground, guns and damage — are multiplied by this. 1 by default, so
       * recordings made before it replay.
       */
      lastRoundFactor: z.number().int().positive().default(1),
    }),

    /**
     * What the board does by itself (docs/MUTATORS.md §4–§5), for mutators; nothing by default,
     * so recordings made before it replay.
     */
    hazards: z
      .strictObject({
        /**
         * Earthquake (§4.2): once a barrage's last shot is down, each island not eliminated loses
         * this share of its own wall tiles, rounded, at least one while any stands, drawn from
         * the seed; null, none.
         */
        quake: z
          .strictObject({ share: z.number().positive().max(1) })
          .nullable()
          .default(null),
        /**
         * Ice age (§5.1): once a barrage's last shot is down, `patches` patches of up to `patchSize`
         * tiles, drawn in the island's own coordinates and laid on every island alike, lasting
         * `buildPhases` build phases; null, none.
         */
        ice: z
          .strictObject({
            patches: z.number().int().positive(),
            patchSize: z.number().int().positive(),
            buildPhases: z.number().int().positive(),
          })
          .nullable()
          .default(null),
        /**
         * Grunts (§6): every `everyRounds` rounds, once a barrage's last shot is down, a transport
         * comes to land grunts in the build phase on every live island at one spot drawn for all —
         * `first` at the first landing, `growth` more at each after; the campaign's grunt timing.
         * Null, none.
         */
        grunts: z
          .strictObject({
            everyRounds: z.number().int().positive(),
            first: z.number().int().positive(),
            growth: z.number().int().nonnegative(),
            /** The free tiles round the landing point the grunts may land on, by distance. */
            landingRadius: z.number().int().nonnegative(),
            timing: GruntTimingSchema,
          })
          .nullable()
          .default(null),
      })
      .default({ quake: null, ice: null, grunts: null }),

    /**
     * The campaign level this match plays (docs/CAMPAIGN.md §15.1); absent in versus play,
     * which no campaign rule ever reaches.
     */
    campaign: CampaignLevelSchema.optional(),

    /**
     * A battle royale's board (docs/BATTLE_ROYALE.md §3): a battlefield, or a player's own island
     * between battles. Its coordinator alone decides who is out and who wins, so the board never
     * ends the match itself, and one player may play on it. Absent in versus play and a campaign.
     */
    royale: z.literal(true).optional(),

    /**
     * A battle royale's own board holds after each resolution until its coordinator releases it
     * (`royale_release`), so that every board stands between the phases at once for the standings
     * (docs/BATTLE_ROYALE.md §9.3). Absent everywhere else, and on a royale game played without
     * the standings (`royale.standings` null).
     */
    royaleHold: z.literal(true).optional(),

    /**
     * The mutators these rules were made with (docs/MUTATORS.md), by id in the config's order:
     * only their names, for the screens and the recording's header — what each changes is
     * already in the values above, which are all the simulation reads. None by default, so
     * recordings made before mutators replay as they were played.
     */
    mutators: z.array(MutatorIdSchema).default([]),
  })
  .refine((r) => r.players.min >= 2 || r.campaign !== undefined || r.royale !== undefined, {
    message: "players.min may be 1 only in a campaign or on a battle royale's board",
    path: ['players', 'min'],
  })
  .refine((r) => r.royaleHold === undefined || r.royale !== undefined, {
    message: "royaleHold is only a battle royale's board's",
    path: ['royaleHold'],
  })
  .refine((r) => r.players.max >= r.players.min, {
    message: 'players.max must be >= players.min',
    path: ['players', 'max'],
  })
  .refine((r) => !r.elimination.resetPieceScheduleOnContinue || !r.build.sharedPieceSequence, {
    // Rewinding one player's schedule is precisely that player drawing from a
    // different bag from everybody else, so the two cannot both be true. Checking it
    // here means the consequence has to be written down in the config rather than
    // discovered in a match.
    message:
      'elimination.resetPieceScheduleOnContinue requires build.sharedPieceSequence to be false',
    path: ['elimination', 'resetPieceScheduleOnContinue'],
  })
  .refine((r) => r.shots.damagesWalls, {
    message: 'shots.damagesWalls must be true — walls are the only damageable structure',
    path: ['shots', 'damagesWalls'],
  });

export type Ruleset = z.infer<typeof RulesetSchema>;

/**
 * Keys the ruleset once had and no code ever read, removed 2026-10-07: rules that looked
 * configurable and were not (the coastline never counts, a shared region always counts
 * every castle, only walls are ever damaged) and settings for things that never existed
 * (a piece preview count, skipping a piece). Old recordings carry them in their headers.
 */
export const RETIRED_RULESET_KEYS: readonly (readonly [string, string])[] = [
  ['shots', 'damagesCastles'],
  ['shots', 'damagesCannons'],
  ['build', 'previewCount'],
  ['build', 'allowSkip'],
  ['enclosure', 'shorelineCountsAsWall'],
  ['enclosure', 'sharedRegionCountsAllCastles'],
];

/**
 * A ruleset as an older recording holds it, without the retired keys, so it reads under
 * today's schema — which still refuses every other key it does not know.
 */
export function withoutRetiredKeys(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const ruleset: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  for (const [section, key] of RETIRED_RULESET_KEYS) {
    const part = ruleset[section];
    if (typeof part !== 'object' || part === null || !(key in part)) continue;
    const { [key]: _retired, ...rest } = part as Record<string, unknown>;
    ruleset[section] = rest;
  }
  return ruleset;
}
