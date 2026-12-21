import { z } from 'zod';

import { MAX_LEVEL } from './ai.js';
import { MAJOR_UPGRADE_KINDS } from './campaign.js';
import { COUNTED_KINDS, type Ruleset } from './ruleset.js';

/**
 * Steam achievements (docs/STEAM_ACHIEVEMENTS.md §4): the 35 the user chose (2026-11-12), Rock
 * solid and Basic training (2026-11-22), the campaign's thirteen (2026-12-02) and the battle
 * royale's five (2026-12-14), each under its API name — the name Steam and the code know it by, fixed once published — with the
 * numbers it is earned at. The thresholds come from the recordings (ARCHIVE 15zz); every one is
 * here rather than in the detector, and every achievement is listed, so a new one cannot be
 * forgotten in either place: the schema names each key, and an unknown or missing one is an error.
 */

const Count = z.number().int().positive();
const Floor = z.number().int().min(1).max(MAX_LEVEL);
const None = z.strictObject({});

export const AchievementsConfigSchema = z.strictObject({
  FIRST_MATCH: None,
  FIRST_WIN: None,
  POCKET: None,
  JUST_IN_TIME: None,
  FIRST_BREACH: None,
  READ_THE_MANUAL: None,
  FULL_ESTATE: None,
  /** Tiles of sealed territory at one resolution. */
  LAND_GRAB: z.strictObject({ tiles: Count }),
  EMPIRE: z.strictObject({ tiles: Count }),
  /** Castles sealed at resolutions, summed across matches (the stat `castles_sealed`). */
  SEAL_OF_APPROVAL: z.strictObject({ castles: Count }),
  /** Walls the player's shots destroyed in one combat phase, its shots landing after included. */
  BIG_BARRAGE: z.strictObject({ walls: Count }),
  LIGHTS_OUT: None,
  /** Walls destroyed, summed across matches (the stat `walls_destroyed`). */
  DEMOLITION_CREW: z.strictObject({ walls: Count }),
  /** A win with every opponent bot at this level or above. */
  SEASONED: z.strictObject({ levelFloor: Floor }),
  WARLORD: z.strictObject({ levelFloor: Floor }),
  UNTOUCHABLE: None,
  SOLE_SURVIVOR: None,
  GOOD_NEIGHBOUR: None,
  IN_GOOD_COMPANY: None,
  SEASON_TICKET: None,
  CHAMPION: None,
  INVINCIBLE: None,
  SPECIAL_DELIVERY: None,
  /** Every special kind bought once (the stat `towers_bought`, a bitmask, and its count). */
  ALL_TOWERS: None,
  /**
   * Walls one Big Bertha shot destroys; in a campaign, the hits it deals ships and the grunts it
   * kills. Each tower's achievement counts in either mode (§4.2, the user's, 2026-12-02).
   */
  BIG_BANG: z.strictObject({ walls: Count, hits: Count }),
  /** Walls the Biggest Bertha's one shell destroys; in a campaign, the ships it sinks. */
  HEAVYWEIGHT: z.strictObject({ walls: Count, ships: Count }),
  /** Architects owned at once, no tile within the reach of two of them. */
  ARCHITECT_ZONING: z.strictObject({ towers: Count }),
  /**
   * A Drone Tower's missile opens a rival's sealed castle (2026-11-20, the user's), in the place of
   * Rapid fire, retired with the Rapid Cannon.
   */
  HANDS_FREE: None,
  /**
   * Walls one Lightning strike destroys, the first tile and its jumps; in a campaign, the ships and
   * grunts it strikes.
   */
  CHAIN_REACTION: z.strictObject({ walls: Count, targets: Count }),
  /** Walls one Laser beam clears; in a campaign, the ships and grunts it pierces. */
  STRAIGHT_THROUGH: z.strictObject({ walls: Count, targets: Count }),
  COLD_SHOULDER: None,
  /** Guns one Lullaby shot puts to sleep. */
  SWEET_DREAMS: z.strictObject({ guns: Count }),
  /** Walls one Subwoofer wave clears, a lane a wall; in a campaign, the ships and grunts it meets. */
  BASS_DROP: z.strictObject({ walls: Count, targets: Count }),
  /**
   * Fortified Towers owned at once, each laid over at least `walls` of its owner's wall blocks
   * (the user's, 2026-11-22).
   */
  ROCK_SOLID: z.strictObject({ towers: Count, walls: Count }),
  /** Walls one Ring of Fire burns; in a campaign, the ships it sinks (the user's, 2026-12-11). */
  UP_IN_FLAMES: z.strictObject({ walls: Count, ships: Count }),
  /**
   * A Haunted Tower's ghost opens a rival's sealed castle; in a campaign, one ghost's strike sinks
   * `ships` (the user's, 2026-12-11).
   */
  BOO: z.strictObject({ ships: Count }),
  /** Special towers bought in a match the player wins. */
  TOWERING_VICTORY: z.strictObject({ towers: Count }),
  AMONG_FRIENDS: None,
  /** The tutorial played to its end (docs/TUTORIAL.md §6, 2026-11-22, the user's). */
  TUTORIAL: None,
  // The campaign's (§4.3, the user's, 2026-12-02).
  /** The campaign's training played to its end (docs/CAMPAIGN_TUTORIAL.md §6). */
  CAMPAIGN_TRAINING: None,
  /** A campaign level cleared. */
  LEVEL_CLEARED: None,
  /** A campaign won: its final battle cleared, on any difficulty. */
  CAMPAIGN_WON: None,
  /** On Veteran or Legend. */
  CAMPAIGN_VETERAN: None,
  /** On Legend. */
  CAMPAIGN_LEGEND: None,
  /** A campaign level cleared with another person at the table: every person seated earns it. */
  ALL_HANDS: None,
  /** A frost ship sunk by the player's strike. */
  FROST_SUNK: None,
  /** A transport sunk by the player's strike before it put any grunt ashore. */
  RETURN_TO_SENDER: None,
  /** Grunts the player walled in with one piece. */
  KETTLED: z.strictObject({ grunts: Count }),
  /** Ships the player sank in one combat phase, its shots landing after included. */
  BROADSIDE: z.strictObject({ ships: Count }),
  /** A ship sunk by one of the player's sea mines. */
  MIND_THE_MINE: None,
  /** Ships sunk, summed across campaign levels (the stat `ships_sunk`). */
  DAVY_JONES: z.strictObject({ ships: Count }),
  /** Every upgrade card taken once (the stat `upgrades_taken`, a bitmask, and its count). */
  FULLY_RIGGED: None,
  // The battle royale's (§4.4, the user's, 2026-12-14). A place counts only in a game begun by
  // `minEntrants` players or more: 16, not 32, so a machine that cannot host 32 still earns them.
  /** Still in after the first cut: in Duos, the player's team. */
  ROYALE_CUT: z.strictObject({ minEntrants: Count }),
  /** Among the last `players` left; in Duos, the player's team among the last `teams`. */
  ROYALE_FINAL_FIVE: z.strictObject({ minEntrants: Count, players: Count, teams: Count }),
  /** A battle royale won in Solo. */
  ROYALE_WIN: z.strictObject({ minEntrants: Count }),
  /** A battle royale won in Duos with both partners still in. */
  ROYALE_SIDE_BY_SIDE: z.strictObject({ minEntrants: Count }),
  /** Players outlasted, summed across battle royales (the stat `players_outlasted`). */
  ROYALE_OUTLASTED: z.strictObject({ players: Count }),
});

export type AchievementsConfig = z.infer<typeof AchievementsConfigSchema>;
export type AchievementId = keyof AchievementsConfig;

/** Every achievement, in the order of the list (§4), which is Steam's order too. */
export const ACHIEVEMENT_IDS = Object.keys(AchievementsConfigSchema.shape) as AchievementId[];

/**
 * The stats Steam keeps for them (§4.1), integers all. `towers_bought` is a bitmask by
 * `SPECIAL_KINDS`, so a tower counts once; its count is what Steam shows as progress.
 * `upgrades_taken` is the same by `UPGRADE_KINDS`, the major ones only (CAMPAIGN §10.2).
 */
export const ACHIEVEMENT_STATS = [
  'castles_sealed',
  'walls_destroyed',
  'towers_bought',
  'towers_bought_count',
  'ships_sunk',
  'upgrades_taken',
  'upgrades_taken_count',
  'players_outlasted',
] as const;
export type AchievementStat = (typeof ACHIEVEMENT_STATS)[number];

/**
 * The stats' achievements (§4.1), each with the stat Steam shows as its progress bar and the count
 * it is earned at: what the page pops up at a stat's quarters, and what Steamworks is told (AC5).
 */
export function achievementProgress(
  config: AchievementsConfig,
): { id: AchievementId; stat: AchievementStat; max: number }[] {
  return [
    { id: 'SEAL_OF_APPROVAL', stat: 'castles_sealed', max: config.SEAL_OF_APPROVAL.castles },
    { id: 'DEMOLITION_CREW', stat: 'walls_destroyed', max: config.DEMOLITION_CREW.walls },
    { id: 'ALL_TOWERS', stat: 'towers_bought_count', max: COUNTED_KINDS.length },
    { id: 'DAVY_JONES', stat: 'ships_sunk', max: config.DAVY_JONES.ships },
    { id: 'FULLY_RIGGED', stat: 'upgrades_taken_count', max: MAJOR_UPGRADE_KINDS.length },
    { id: 'ROYALE_OUTLASTED', stat: 'players_outlasted', max: config.ROYALE_OUTLASTED.players },
  ];
}

/**
 * What the ruleset makes impossible, which no schema of this file alone can see: more towers
 * than an island may hold, or a beam, wave or chain asked for more walls than its dearest
 * variant can take. Empty means every achievement can be earned under these rules.
 */
export function achievementProblems(config: AchievementsConfig, ruleset: Ruleset): string[] {
  const problems: string[] = [];
  const { specials } = ruleset;
  const cap = specials.maxOwned;
  for (const id of ['ARCHITECT_ZONING', 'ROCK_SOLID', 'TOWERING_VICTORY'] as const) {
    if (cap !== null && config[id].towers > cap) {
      problems.push(`achievements: ${id} asks for ${config[id].towers} towers, the cap is ${cap}`);
    }
  }
  // The most a tower's dearer variant can do, or null where the ruleset has no such tower.
  const most = <T>(
    kind: { '2'?: T | undefined; '3'?: T | undefined } | undefined,
    of: (v: T) => number,
  ): number | null => {
    const values = [kind?.['2'], kind?.['3']].filter((v): v is T => v !== undefined).map(of);
    return values.length === 0 ? null : Math.max(...values);
  };
  const pierce = most(specials.laser, (v) => Math.ceil(v.pierce));
  const lanes = most(specials.subwoofer, (v) => v.waveWidth);
  // The tile struck, then each jump.
  const chain = most(specials.lightning, (v) => v.jumps + 1);
  // A campaign's towers are versus play's but for levers neither of these reads (CAMPAIGN §10).
  const limits: [AchievementId, number, number | null][] = [
    ['STRAIGHT_THROUGH', config.STRAIGHT_THROUGH.walls, pierce],
    ['STRAIGHT_THROUGH', config.STRAIGHT_THROUGH.targets, pierce],
    ['BASS_DROP', config.BASS_DROP.walls, lanes],
    ['BASS_DROP', config.BASS_DROP.targets, lanes],
    ['CHAIN_REACTION', config.CHAIN_REACTION.walls, chain],
    ['CHAIN_REACTION', config.CHAIN_REACTION.targets, chain],
    ['SWEET_DREAMS', config.SWEET_DREAMS.guns, most(specials.lullaby, (v) => v.targets)],
    ['UP_IN_FLAMES', config.UP_IN_FLAMES.walls, most(specials.firering, (v) => Math.ceil(v.burns))],
    // Laid over wall on every tile at most.
    [
      'ROCK_SOLID',
      config.ROCK_SOLID.walls,
      most(specials.fortified, (v) => v.footprint[0] * v.footprint[1]),
    ],
  ];
  for (const [id, asked, possible] of limits) {
    if (possible === null) problems.push(`achievements: ${id} needs a tower the ruleset lacks`);
    else if (asked > possible) {
      problems.push(`achievements: ${id} asks for ${asked}, the rules allow ${possible} at most`);
    }
  }
  const { minEntrants, players, teams } = config.ROYALE_FINAL_FIVE;
  // In Duos the entrants are pairs: the last teams must be fewer than the teams who began.
  if (players >= minEntrants || 2 * teams >= minEntrants) {
    problems.push('achievements: ROYALE_FINAL_FIVE’s last few must be fewer than its entrants');
  }
  if (config.WARLORD.levelFloor <= config.SEASONED.levelFloor) {
    problems.push('achievements: WARLORD’s level floor must be above SEASONED’s');
  }
  return problems;
}
