import { z } from 'zod';

/**
 * Battle royale (docs/BATTLE_ROYALE.md): many players, each round's battle fought on
 * battlefields of a few put together for it, the build and cannon phases on one's own island.
 * Experimental, and kept out of the game until it is ready (`menuButton`).
 */

/** The most islands on one battlefield (BATTLE_ROYALE §1: up to eight, the user's). */
export const ROYALE_MAX_BATTLEFIELD = 8;

/** The most players a battle royale's room seats (BATTLE_ROYALE §5: measured to 64 bots). */
export const ROYALE_MAX_PLAYERS = 64;

/**
 * How the survivors are dealt onto each round's battlefields (BATTLE_ROYALE §3); the first
 * round's always at random, everyone having the same points. `random` anew each round;
 * `avoidRepeats` at random but keeping apart, where it can, players who met in the last battle;
 * `byPoints` the ranking cut into battlefields, the leaders together; `swiss` the same, keeping
 * last battle's opponents apart between neighbouring battlefields.
 */
export const ROYALE_GROUPINGS = ['random', 'avoidRepeats', 'byPoints', 'swiss'] as const;
export type RoyaleGrouping = (typeof ROYALE_GROUPINGS)[number];

const GridSchema = z.strictObject({
  /** The islands on the board: 1 is a player's own, between battles. */
  players: z.number().int().min(1).max(ROYALE_MAX_BATTLEFIELD),
  /** Its columns; a short last row is centred under the rest, as on a versus grid. */
  cols: z.number().int().min(1),
});

export const RoyaleConfigSchema = z.strictObject({
  /**
   * Whether the menu offers the mode at all: with it off nothing of the mode is reachable from
   * the menu. Off until the mode was ready to be played (the user's, 2026-12-06), on for the
   * users' play of it (2026-12-07); whether the next release keeps it on is decided then.
   */
  menuButton: z.boolean(),
  /** The most islands on one battlefield. */
  battlefieldMax: z.number().int().min(2).max(ROYALE_MAX_BATTLEFIELD),
  /**
   * The grid of each board by its count of islands, from one (a player's own board) to
   * `battlefieldMax`, each count once (BATTLE_ROYALE §2: blocks in predefined grids, no
   * symmetry asked).
   */
  grids: z.array(GridSchema).min(1),
  /**
   * Duos (BATTLE_ROYALE §8): a team's two islands side by side on every board — the duo's own
   * between battles, each battlefield — so the camera holds the pair through a swap. A grid for
   * every even count of islands from 2 to `battlefieldMax`, its columns even: a row holds whole
   * pairs, and a short last row, centred, keeps the pairs' spacing.
   */
  duos: z.strictObject({ grids: z.array(GridSchema).min(1) }),
  /**
   * The rounds played before the first cut (BATTLE_ROYALE §1): in six Sudden Death matches of
   * eight Level 5 bots nobody went out before round 4 (2026-12-05), so three.
   */
  graceRounds: z.number().int().nonnegative(),
  /**
   * The share of the players who began a round that its resolution leaves out at least, lowest
   * points first, one at the least, Sudden Death's knockouts counting towards it (§1).
   */
  cutShare: z.number().gt(0).lt(1),
  grouping: z.enum(ROYALE_GROUPINGS),
  /**
   * The planning all of a game's bots share a tick, whatever their count (BATTLE_ROYALE §5, BR3):
   * plans, and simulated pieces searched for the build phases — a versus table's are 2 and 8.
   * Every home board planning on its own budget, 32 bots took 43–72 ms a tick at the 99th
   * percentile and 230 at worst; sharing 4 and 16, 13–23 ms from 16 bots to 64, with Level 5
   * playing as before and Level 8 a tenth to a quarter fewer points a round (2026-12-06).
   */
  planning: z.strictObject({
    plansPerTick: z.number().int().positive(),
    stepsPerTick: z.number().int().positive(),
  }),
  /**
   * The bots' workers (BATTLE_ROYALE BR7): threads beside the room's, each thinking for the bots
   * of the boards dealt to it on a `planning` budget of its own. Level 8 played as unbudgeted with
   * a worker for every sixteen players (W1: 32 players, 2 workers 235 points a round against 195
   * on one budget and 233 unbudgeted; 64, 4 workers 237 against 241), each as busy as the room's
   * one thread had been. So `playersPerWorker` players a worker, rounded up, at most `max` and
   * at most the host's cores less those the room and the page need; none leaves every bot on the
   * room's thread on its one budget, as before.
   */
  workers: z.strictObject({
    playersPerWorker: z.number().int().positive(),
    max: z.number().int().nonnegative(),
    /**
     * How long a tick waits for a worker's answer before its boards are taken onto the room's
     * thread: a worker's own longest ticks were 70–140 ms (W1), so past that it is stuck, not
     * slow; and for the first, as the workers load the game's code.
     */
    waitMs: z.number().int().positive(),
    startWaitMs: z.number().int().positive(),
  }),
  /**
   * The pause added to the intermission before each build phase, on the own board after a battle
   * (BATTLE_ROYALE §6.2): the camera's close in on the island and the veil's lifting before the
   * "Rebuild" banner. The own board's looks are kept through the battle (BR7), so there is little
   * left to make there.
   */
  homePauseMs: z.number().int().nonnegative(),
  /**
   * Before each battle (BR7, the user's, 2026-12-07): the battlefields are formed as soon as every
   * person still in has said their page is ready for theirs — its looks made — the bots always
   * ready, rather than after a fixed pause; a page that does not say so, dropped or slow, is waited
   * for `readyWaitMs` at most, counted from when every own board is through its cannon phase. Then
   * `leadMs` before the "Fire!" banner, for the camera's pull out onto the battlefield.
   */
  battle: z.strictObject({
    readyWaitMs: z.number().int().nonnegative(),
    leadMs: z.number().int().nonnegative(),
  }),
  /**
   * The standings between build and cannon phase (BATTLE_ROYALE §9, the user's, 2026-12-08): every
   * own board held after its resolution until all have resolved, then the leaderboard, then all
   * released together and the outs taking effect. `leadMs` after the last resolution, for one's own
   * island's moment before the board is covered; `showMs` the leaderboard in a round with a cut,
   * `graceShowMs` its short version in the rounds before the first. Values to be tried in the
   * users' play (BRL4). Null holds nothing, the boards going on as each resolves and the outs at
   * once, as before BRL1: kept to measure against.
   */
  standings: z
    .strictObject({
      leadMs: z.number().int().nonnegative(),
      showMs: z.number().int().nonnegative(),
      graceShowMs: z.number().int().nonnegative(),
    })
    .nullable(),
  /**
   * The room handed over to a successor's app as its host goes out (BATTLE_ROYALE §11.5, BRH3),
   * in the Steam build. `answerMs` the old room waits, frozen, for the successor's app to say it
   * runs the game, before resuming itself (3 s in the design, to be tried); `resumeWaitMs` the new
   * room waits for the people still in to reconnect before starting its clock, those missing then
   * dropped seats (the design's 2 s raised to 5, for a new Steam link through a relay, to be
   * measured in BRH5). `chunkBytes` the most a part of the save may take on the wire: under Steam's
   * 512 KiB for a reliable message, its envelope included (the save at 64 players is 493 KiB).
   */
  handover: z.strictObject({
    answerMs: z.number().int().positive(),
    resumeWaitMs: z.number().int().nonnegative(),
    chunkBytes: z.number().int().min(4096),
  }),
  /**
   * A room's table as it opens (BATTLE_ROYALE §6.3, BR4): its players, people and bots, which the
   * host may set within `minPlayers` and `maxPlayers`, and the range each bot's level is drawn
   * from, uniformly, as in a new tournament. The mode is meant for 16 and more; a smaller table is
   * allowed for trying it.
   */
  room: z.strictObject({
    minPlayers: z.number().int().min(2).max(ROYALE_MAX_PLAYERS),
    maxPlayers: z.number().int().min(2).max(ROYALE_MAX_PLAYERS),
    players: z.number().int().min(2).max(ROYALE_MAX_PLAYERS),
    /**
     * A game hosted on a player's own machine — offline, or the desktop app's server — takes at
     * most as many players as its bots' workers carry at Level 8's strength, a worker per
     * `workers.playersPerWorker` (`hostPlayerLimit`, 2026-12-09, the user's); on a Steam Deck,
     * measured nowhere, at most this many, to be safe.
     */
    steamDeckMaxPlayers: z.number().int().min(2).max(ROYALE_MAX_PLAYERS),
    levels: z.strictObject({
      min: z.number().int().min(1).max(10),
      max: z.number().int().min(1).max(10),
    }),
  }),
});

export type RoyaleConfig = z.infer<typeof RoyaleConfigSchema>;

/** What the schema alone cannot say: a grid for every count of islands a board may hold. */
export function validateRoyale(royale: RoyaleConfig): string[] {
  const problems: string[] = [];
  for (let count = 1; count <= royale.battlefieldMax; count++) {
    const grids = royale.grids.filter((g) => g.players === count);
    if (grids.length !== 1) {
      problems.push(`royale: ${grids.length} grids for ${count} islands, where one is needed.`);
    }
  }
  for (const grid of royale.grids) {
    if (grid.players > royale.battlefieldMax) {
      problems.push(`royale: a grid for ${grid.players} islands, above battlefieldMax.`);
    }
    if (grid.cols > grid.players) {
      problems.push(`royale: the grid for ${grid.players} islands has more columns than islands.`);
    }
  }
  // Two teams a battlefield would deal three as two and one, a battlefield of one team; from
  // three, `battlefieldSizes` never leaves one alone.
  if (royale.battlefieldMax < 6) {
    problems.push('royale: battlefieldMax below 6 leaves duos a battlefield of one team.');
  }
  for (let count = 2; count <= royale.battlefieldMax; count += 2) {
    const grids = royale.duos.grids.filter((g) => g.players === count);
    if (grids.length !== 1) {
      problems.push(`royale: ${grids.length} duo grids for ${count} islands, where one is needed.`);
    }
  }
  for (const grid of royale.duos.grids) {
    if (grid.players % 2 !== 0) {
      problems.push(`royale: a duo grid for ${grid.players} islands, not a count of pairs.`);
    }
    if (grid.players > royale.battlefieldMax) {
      problems.push(`royale: a duo grid for ${grid.players} islands, above battlefieldMax.`);
    }
    if (grid.cols % 2 !== 0 || grid.cols > grid.players) {
      problems.push(`royale: the duo grid for ${grid.players} islands splits a pair across rows.`);
    }
  }
  const { minPlayers, maxPlayers, players, levels } = royale.room;
  if (minPlayers > maxPlayers || players < minPlayers || players > maxPlayers) {
    problems.push('royale: room.players must lie within room.minPlayers and room.maxPlayers.');
  }
  if (levels.min > levels.max) problems.push('royale: room.levels.min is above room.levels.max.');
  if (
    royale.room.steamDeckMaxPlayers < minPlayers ||
    royale.room.steamDeckMaxPlayers > maxPlayers
  ) {
    problems.push(
      'royale: room.steamDeckMaxPlayers must lie within room.minPlayers and room.maxPlayers.',
    );
  }
  return problems;
}

/** The columns of the board for this many islands, on Solo's grids or the duos'. */
export function royaleColumns(royale: RoyaleConfig, islands: number, duos = false): number {
  const grid = (duos ? royale.duos.grids : royale.grids).find((g) => g.players === islands);
  if (grid === undefined) {
    throw new Error(`royale: no ${duos ? 'duo ' : ''}grid for ${islands} islands`);
  }
  return grid.cols;
}
