import { z } from 'zod';

/**
 * Campaign mode (docs/CAMPAIGN.md): one to three people against an enemy fleet over six levels.
 * This is the campaign as a whole — its levels, difficulties, pools and scoring; one level's share
 * of it travels in the match's ruleset as `ruleset.campaign` (`CampaignLevelSchema` in
 * `ruleset.ts`), built from this by `campaignRuleset` in `@bollfort/campaign`.
 *
 * The fleet's, grunts' and fire's timings (CAMPAIGN §5.2–§7.2) join this as their work packages
 * are built; what is here is what the levels and difficulties are made of.
 */

/** The four difficulties, easiest first (the user's names, 2026-11-25). */
export const CAMPAIGN_DIFFICULTIES = ['easy', 'normal', 'veteran', 'legend'] as const;
export const CampaignDifficultySchema = z.enum(CAMPAIGN_DIFFICULTIES);
export type CampaignDifficulty = z.infer<typeof CampaignDifficultySchema>;

/** Where a level's sea lies (CAMPAIGN §3.1); `bay` is reserved for later. */
export const MAP_SHAPES = ['coast', 'corner', 'strip', 'island', 'bay'] as const;
export const MapShapeSchema = z.enum(MAP_SHAPES);
export type MapShape = z.infer<typeof MapShapeSchema>;

export const SHIP_KINDS = ['raider', 'transport', 'frostship'] as const;
export const ShipKindSchema = z.enum(SHIP_KINDS);
export type ShipKind = z.infer<typeof ShipKindSchema>;

/** The campaign's six levels: five and the final battle (CAMPAIGN §1). */
export const CAMPAIGN_LEVELS = 6;

/** The most people a campaign takes (CAMPAIGN §0). */
export const CAMPAIGN_MAX_PLAYERS = 3;

/**
 * The upgrades a player may take between levels (docs/CAMPAIGN.md §10), each once at most: the
 * stat upgrades, firepower's three effects taken one at a time (CA16). The special tower's card
 * joins them with CA17, and CA18's two kept (§10.1) after it, Sea mines and the Icebreaker. The
 * offers draw from `upgrades.offeredKinds`, so a kind can be known to the rules, for a sweep to
 * give bots, before it is offered.
 */
export const UPGRADE_KINDS = [
  'shotSpeed',
  'firstHit',
  'openingCannons',
  'tower',
  'seaMines',
  'icebreaker',
  'weakHull',
  'fewerGrunts',
  'sturdyMasonry',
  'steadyPowder',
  'lookouts',
  'spareGun',
  'chisel',
] as const;
export const UpgradeKindSchema = z.enum(UPGRADE_KINDS);
export type UpgradeKind = z.infer<typeof UpgradeKindSchema>;

/**
 * The minor upgrades (CAMPAIGN §10.2, the user's, 2026-12-21): small boosts offered after the levels
 * that bring no upgrade, each taken as often as it is chosen and adding up — a player's `taken`
 * holds one entry for every copy. Never among the major cards' `offeredKinds`.
 */
export const MINOR_UPGRADE_KINDS = [
  'weakHull',
  'fewerGrunts',
  'sturdyMasonry',
  'steadyPowder',
  'lookouts',
  'spareGun',
  'chisel',
] as const satisfies readonly UpgradeKind[];
export type MinorUpgradeKind = (typeof MINOR_UPGRADE_KINDS)[number];

/**
 * The major upgrades, every one but the minor ones: what Fully rigged asks for, each taken once
 * (docs/STEAM_ACHIEVEMENTS.md), the minor ones counting for none of it.
 */
export const MAJOR_UPGRADE_KINDS = UPGRADE_KINDS.filter(
  (kind) => !(MINOR_UPGRADE_KINDS as readonly UpgradeKind[]).includes(kind),
);

/** Whether an upgrade is one of the minor ones, which stack (CAMPAIGN §10.2). */
export function isMinorUpgrade(kind: UpgradeKind): kind is MinorUpgradeKind {
  return (MINOR_UPGRADE_KINDS as readonly UpgradeKind[]).includes(kind);
}

const count = z.number().int().nonnegative();

/** A level's ships for one player, raider / transport / frostship (CAMPAIGN §8.1). */
const PoolSchema = z.tuple([count, count, count]);
export type ShipPool = z.infer<typeof PoolSchema>;

const LevelSchema = z.strictObject({
  /** The shapes its map may take, one drawn from the seed (CAMPAIGN §3.1). */
  shapes: z.array(MapShapeSchema).min(1),
  /** Lakes cut inland (the final battle's island has one). */
  lakes: count,
  /** Castles for one player; `castlesPerExtraPlayer` more for each other (CAMPAIGN §3.4). */
  castles: z.number().int().positive(),
  /** The fleet's threat below which the level is cleared, for one player (CAMPAIGN §8.3). */
  threshold: count,
  /** The level is survived once this many rounds have been played in it (CAMPAIGN §8.3). */
  maxRounds: z.number().int().positive(),
  /** Points to every player for clearing it (CAMPAIGN §11). */
  clearPoints: count,
});
export type CampaignLevel = z.infer<typeof LevelSchema>;

const perLevel = <T extends z.ZodType>(schema: T) => z.array(schema).length(CAMPAIGN_LEVELS);

const DifficultySchema = z.strictObject({
  /** Offered in the campaign's menu; the reserved settings are not, until decided (CAMPAIGN §9). */
  offered: z.boolean(),
  /**
   * The levels played, by their index in `levels`, in order: Veteran starts at level 2 and
   * plays level 5 twice (CAMPAIGN §9).
   */
  levelOrder: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(CAMPAIGN_LEVELS - 1),
    )
    .min(1),
  /** Ships per level, for one player (CAMPAIGN §8.1). */
  pool: perLevel(PoolSchema),
  /** Rounds between frost ships added to the pool, per level; null for none (CAMPAIGN §8.2). */
  frostshipEvery: perLevel(z.number().int().positive().nullable()),
  /**
   * Continues in a campaign (CAMPAIGN §9): each plays a lost level again from its start, and
   * does nothing else; null for unlimited.
   */
  continues: count.nullable(),
  /**
   * After which levels of the run each player is offered an upgrade (CAMPAIGN §10): their places
   * in `levelOrder`, from 0, by the order played — Easy and Normal after the 1st, 3rd and 5th.
   */
  upgradesAfter: z.array(count),
  /**
   * After which levels each player is offered a minor upgrade (CAMPAIGN §10.2): the places that
   * bring no upgrade, by the order played as `upgradesAfter`, never one of its.
   */
  minorUpgradesAfter: z.array(count),
  /**
   * Upgrades always among a player's cards while not taken (CAMPAIGN §10): Legend's one offer
   * always holds the Special tower, the most interesting card (the user's, 2026-12-01).
   */
  alwaysOffered: z.array(UpgradeKindSchema),
  /** The grunts' allowance, as a factor (CAMPAIGN §6.2). */
  gruntFactor: z.number().positive(),
  /** Every point earned, as a factor (CAMPAIGN §11). */
  scoreMultiplier: z.number().positive(),
  /** Points to every player as the campaign starts: Veteran's, for the level it skips. */
  startBonus: count,
});
export type CampaignDifficultyConfig = z.infer<typeof DifficultySchema>;

const ShipKindConfigSchema = z.strictObject({
  hitsToSink: z.number().int().positive(),
  /** Its share of the fleet's threat (CAMPAIGN §8.3). */
  weight: count,
  /** To the player whose shot sank it (CAMPAIGN §11). */
  sinkPoints: count,
});

/**
 * How the fleet moves (CAMPAIGN §5.2–§5.3), in milliseconds as the ruleset's phases are: the
 * reference's frames at 60 a second, rounded where a tick at 30 would have split them.
 */
export const FleetTimingSchema = z.strictObject({
  /** One ship of each kind still in the wave arrives this often. */
  arrivalMs: z.number().int().positive(),
  /** An arrival steps this many spawn points on at least, and fewer than `spawnStepRange`. */
  spawnStepMin: z.number().int().positive(),
  spawnStepRange: z.number().int().positive(),
  /** A tile's sailing at each speed, slowest first (CAMPAIGN §5.3: 2.1 s down to 0.85 s). */
  tileMs: z.array(z.number().int().positive()).min(1),
  /** A run may last this much beyond the battle's end. */
  runSlackMs: z.number().int().nonnegative(),
  /**
   * A ship whose run ends in a battle rests one of these, drawn with equal chance, before its next
   * run (the user's, 2026-11-28: 1 to 4 whole seconds; the reference's ship waits for its turn
   * among 16, 0 to 4 s).
   */
  restMs: z.array(z.number().int().nonnegative()).min(1),
});
export type FleetTiming = z.infer<typeof FleetTimingSchema>;

/**
 * How the fleet chooses its targets (CAMPAIGN §5.5): each team wall tile scores `base` by its
 * count of wall neighbours, plus `perGuarded` for each castle or gun beside it, less `perStruck`
 * for each neighbour struck this battle, `perTile` for each tile from the ship firing and
 * `perCastleHit` for each hit this battle on its castle; the tiles aimed at last are skipped.
 */
export const FleetAimSchema = z.strictObject({
  base: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]),
  perGuarded: z.number(),
  perStruck: z.number(),
  /**
   * Off a tile's score for each tile between it and the ship firing (co-op session, 2026-12-05,
   * the user's: distance to play a role), so a ship fires at the wall near it. Absent from a
   * level recorded before: 0, the whole fleet's one best tile, ties to scan order — the castle
   * furthest left took most of the hits (72 % of a battle's with two or more sealed, solo).
   */
  perTile: z.number().nonnegative().default(0),
  /**
   * Off a tile's score for each hit this battle on the castle it is nearest (the user's,
   * 2026-12-05): distance alone left 70 %, since the ships sail to the castle nearest them; with
   * 2 a hit, 51 % solo and 39 % for a pair, near the even 45 % and 37 %. Absent before: 0.
   */
  perCastleHit: z.number().nonnegative().default(0),
  skipRecent: z.number().int().nonnegative(),
  /**
   * A Fortified Tower's stone aimed at once a battle a tile (the user's, 2026-12-01, a lever to
   * try): a shot landing on it counts it struck this battle, so the fleet passes it after, and
   * spreads its fire from beside it as from a breach. Absent from a level recorded before.
   */
  stoneOncePerBattle: z.boolean().default(false),
});
export type FleetAim = z.infer<typeof FleetAimSchema>;

/** How the fleet fires (CAMPAIGN §5.4). */
export const FleetFireSchema = z.strictObject({
  /** A target is handed to one ship this often (the reference's 22 ticks). */
  everyMs: z.number().int().positive(),
  /** A fleet shot's flight against a cannon's over the same distance. */
  flightFactor: z.number().positive(),
});
export type FleetFire = z.infer<typeof FleetFireSchema>;

/**
 * The grunts transports land (CAMPAIGN §6.2–§6.4): how many a round, and how often they come
 * ashore, multiply, step and smash, in milliseconds (the reference's 56, 352, 48 and 208 ticks).
 */
export const GruntTimingSchema = z.strictObject({
  /** A transport beside the shore lands one this often while the allowance lasts. */
  landMs: z.number().int().positive(),
  /** Each grunt on land brings another beside it this often, from the same allowance. */
  breedMs: z.number().int().positive(),
  /** A grunt steps a tile this often, in the build phase. */
  stepMs: z.number().int().positive(),
  /**
   * When in a battle each grunt strikes what it faces, once: a time drawn for it between these,
   * from the battle's start (CAMPAIGN §6.4). One blow a battle, never two.
   */
  smashWindowMs: z
    .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
    .refine(([from, to]) => from <= to, {
      message: 'smashWindowMs runs from its first to its last',
    }),
});
export type GruntTiming = z.infer<typeof GruntTimingSchema>;

const MapSizeSchema = z.strictObject({
  players: z.number().int().min(1).max(CAMPAIGN_MAX_PLAYERS),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const CampaignConfigSchema = z
  .strictObject({
    /**
     * Whether the main menu shows the Campaign button (the user's, 2026-11-25): the campaign is
     * early work, so it can be taken out of the menu with one switch, `?campaign=menu` still
     * opening its screen for trying it.
     */
    menuButton: z.boolean(),
    /**
     * How many finished campaigns each leaderboard keeps, one board a difficulty and a number of
     * players (the user's, 2026-12-02): a finished campaign that places below it is deleted, so
     * the saves never grow past it.
     */
    boardSize: z.number().int().positive(),
    levels: perLevel(LevelSchema),
    difficulties: z.strictObject({
      easy: DifficultySchema,
      normal: DifficultySchema,
      veteran: DifficultySchema,
      legend: DifficultySchema,
    }),
    /** Castles added for every player beyond the first (CAMPAIGN §3.4). */
    castlesPerExtraPlayer: count,
    /**
     * The whole fleet scaled for co-op by 1 + this × (players − 1) (the user's, 2026-11-30: a level
     * as long in rounds for a team as for one player): each kind's pool and the level's threshold,
     * the ships afloat at once, each wave and the fleet's rate of fire. 1 doubles it for two.
     */
    coopFleetFactor: z.number().nonnegative(),
    /**
     * The grunts' allowance, scaled for co-op the same way (CAMPAIGN §6.2): 0, the user's
     * (2026-11-30), since a bigger fleet's transports already land more.
     */
    coopGruntFactor: z.number().nonnegative(),
    map: z.strictObject({
      /** By player count (CAMPAIGN §3.2): the map's size is configured here, not measured. */
      sizes: z.array(MapSizeSchema).length(CAMPAIGN_MAX_PLAYERS),
      /** Open water along every sea edge, for the ships to manoeuvre in. */
      seaMarginTiles: z.number().int().positive(),
      /**
       * The land's share of the map, by shape (CAMPAIGN §3.2: 55–65% for a coast, less where
       * the sea comes from more sides).
       */
      landFraction: z.strictObject(
        Object.fromEntries(MAP_SHAPES.map((s) => [s, z.number().gt(0).lt(1)])) as Record<
          MapShape,
          z.ZodNumber
        >,
      ),
      /**
       * The coastline's noise: how far in or out it moves the shore, in tiles either way, and
       * its frequency. Larger than an island's, whose distances to the sea are a few tiles where
       * a campaign map's run to forty.
       */
      coastNoise: z.strictObject({
        amplitudeTiles: z.number().nonnegative(),
        frequency: z.number().positive(),
      }),
      /**
       * A ship never arrives this close to land: where a sea band met a land edge of the map, a
       * spawn point stood beside the shore, and a transport arriving there in a build phase
       * landed its grunts at once (the user's playtest, 2026-11-25).
       */
      spawnClearanceTiles: z.number().int().nonnegative(),
      /** A lake's radius, before the noise roughens its shore. */
      lakeRadiusTiles: z.number().int().positive(),
    }),
    fleet: z.strictObject({
      kinds: z.strictObject({
        raider: ShipKindConfigSchema,
        transport: ShipKindConfigSchema,
        frostship: ShipKindConfigSchema,
      }),
      /** From this level's index on, every ship takes `extraHits` more to sink (CAMPAIGN §5.1). */
      toughFromLevel: z
        .number()
        .int()
        .min(0)
        .max(CAMPAIGN_LEVELS - 1),
      extraHits: count,
      /** Ships afloat at once for one player, scaled for co-op by `coopFleetFactor` (CAMPAIGN §5.2). */
      maxAfloat: z.number().int().positive(),
      /**
       * Every level but the campaign's first is reckoned this many rounds in from its start by the
       * fleet: its ships' speed and its waves' round bonus (CAMPAIGN §5.2–§5.3), so later levels
       * press from their first round. Never shown: the rounds on screen count from 1.
       */
      laterLevelRoundOffset: count,
      timing: FleetTimingSchema,
      aim: FleetAimSchema,
      fire: FleetFireSchema,
    }),
    grunts: z.strictObject({
      /** Grunts a round may land, by rounds played in the campaign, the last for every later. */
      allowance: z.array(count).min(1),
      timing: GruntTimingSchema,
    }),
    /**
     * The ice a frost ship's shot leaves (CAMPAIGN §7, frost ships the user's reading of the
     * fireships, 2026-11-25): the build phases it lasts, `early` in the campaign's first rounds,
     * `late` from round `lateFromRound` on.
     */
    ice: z.strictObject({
      early: z.number().int().positive(),
      late: z.number().int().positive(),
      lateFromRound: count,
    }),
    threat: z.strictObject({
      /** Each grunt on land adds this to the fleet's threat (CAMPAIGN §8.3)… */
      perGrunt: count,
      /** …and each of the team's cannons takes this off it. */
      perCannon: count,
    }),
    /**
     * The upgrades between levels (CAMPAIGN §10): `offered` cards to choose from, drawn from those
     * a player has not taken, and what each stat upgrade gives — a player's shots `shotSpeed`
     * times as fast, a ship taking `firstHitExtra` hits more from the first of their shots to strike
     * it, and `openingCannons` cannons more in each level's first round.
     */
    upgrades: z.strictObject({
      offered: z.number().int().positive(),
      /**
       * The upgrades the offers draw from (CAMPAIGN §10). CA18's candidates are rules a sweep can
       * give a bot, not yet cards, until each is measured and chosen (§10.1).
       */
      offeredKinds: z.array(UpgradeKindSchema).min(1),
      shotSpeed: z.number().min(1),
      firstHitExtra: count,
      openingCannons: count,
      /**
       * Ready guns' cannons more at every placement after the opening (CAMPAIGN §10), on top of
       * the round's reward; like the opening's, never counted in the waves' size.
       */
      roundCannons: count,
      /**
       * The Special tower card (CAMPAIGN §10, CA17): taken, it offers `choices` towers of
       * different kinds drawn from `kinds` — the first at cost 2, the second at cost 3, the rest
       * by a coin flip — and the one chosen may be bought from each level's opening, `discount`
       * cannons cheaper there.
       */
      /**
       * Sea mines (CAMPAIGN §10.1): a player's shell landing in open sea with no ship in reach stays
       * there as a mine, which strikes the next ship to come within reach of it, as a shell would.
       * It lasts `battles` battles, 0 for the rest of the level (the user's, 2026-12-01: persistent
       * first); one a tile, a mine for a tile already mined going to its first free neighbour.
       */
      seaMines: z.strictObject({
        battles: count,
        /**
         * Mines a player may have lying at once; a new one beyond it clears their oldest (the
         * user's, 2026-12-01: a bound on what the styles draw each frame).
         */
        maxPerPlayer: z.number().int().positive(),
      }),
      /**
       * The minor upgrades (CAMPAIGN §10.2): `offered` cards of different kinds drawn from `kinds`,
       * and what one copy of each gives — copies add up. Battered hulls (`weakHull`): ships of each
       * wave arriving at half their hits. Sharpshooter (`fewerGrunts`): a grunt struck down as a
       * battle opens, the copy then resting a battle. Sturdy masonry: the fleet's first shots of
       * each battle on the team's walls lost. Fine powder (`steadyPowder`): the player's
       * shots that much faster, on top of Quick shells'. Lookouts: ships fewer in each level's first
       * wave. Spare gun: cannons more at each level's opening. Mason's chisel: the player's first
       * pieces of every build phase dealt as `chiselPiece`.
       */
      minor: z.strictObject({
        offered: z.number().int().positive(),
        kinds: z.array(UpgradeKindSchema).min(1),
        weakHull: count,
        fewerGrunts: count,
        sturdyMasonry: count,
        steadyPowder: z.number().nonnegative(),
        lookouts: count,
        spareGun: count,
        chisel: count,
        chiselPiece: z.string(),
      }),
      tower: z.strictObject({
        choices: z.number().int().min(1),
        kinds: z.array(z.string()).min(1),
        discount: count,
        /**
         * The towers' levers in a campaign where they differ from versus play's, by variant
         * (`lightning2`) and lever (the user's, 2026-11-29: versus play's balance untouched).
         * Laid over the ruleset's `specials` as a level's ruleset is made.
         */
        variants: z.record(z.string(), z.record(z.string(), z.number())),
      }),
    }),
    pieces: z.strictObject({
      /** Each level deals pieces from this round of the size schedule on (CAMPAIGN §7.4). */
      levelStartRound: z.number().int().min(1),
      /** Small pieces while a player holds no sealed castle (CAMPAIGN §7.4), held in reserve. */
      repairDeck: z.boolean(),
    }),
    scoring: z.strictObject({
      /** Per hit on a ship (CAMPAIGN §11). */
      hitPoints: count,
      /** Per grunt shot. */
      gruntPoints: count,
    }),
  })
  .refine(
    (c) =>
      [...c.map.sizes.map((s) => s.players)].sort().join() ===
      Array.from({ length: CAMPAIGN_MAX_PLAYERS }, (_, i) => i + 1).join(),
    { message: 'map.sizes needs one size for each player count, 1 to 3', path: ['map', 'sizes'] },
  )
  .refine((c) => c.levels.every((l) => l.castles >= 2), {
    // One to choose and a spare (CAMPAIGN §3.4); every other player adds two.
    message: 'every level needs at least two castles for one player',
    path: ['levels'],
  })
  .refine(
    (c) =>
      c.upgrades.minor.kinds.every(isMinorUpgrade) && !c.upgrades.offeredKinds.some(isMinorUpgrade),
    {
      // Minor cards stack and major ones are taken once (CAMPAIGN §10.2): never mixed.
      message: 'upgrades.minor.kinds holds the minor upgrades, and offeredKinds none of them',
      path: ['upgrades'],
    },
  )
  .refine(
    (c) =>
      Object.values(c.difficulties).every((d) =>
        d.minorUpgradesAfter.every((stage) => !d.upgradesAfter.includes(stage)),
      ),
    {
      // A level cleared brings one offer at most.
      message: 'minorUpgradesAfter shares no level with upgradesAfter',
      path: ['difficulties'],
    },
  )
  .refine((c) => c.castlesPerExtraPlayer >= 1, {
    message: 'castlesPerExtraPlayer must give every player a castle of their own',
    path: ['castlesPerExtraPlayer'],
  });
export type CampaignConfig = z.infer<typeof CampaignConfigSchema>;
