import { z } from 'zod';

/**
 * Battle royale (docs/BATTLE_ROYALE.md): many players, each round's battle fought on
 * battlefields of a few put together for it, the build and cannon phases on one's own island.
 * Experimental, and kept out of the game until it is ready (`menuButton`).
 */

/** The most islands on one battlefield (BATTLE_ROYALE §1: up to eight, the user's). */
export const ROYALE_MAX_BATTLEFIELD = 8;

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
   * Whether the menu offers the mode at all. Off until the mode is ready for release (the
   * user's, 2026-12-06): with it off nothing of the mode is reachable from the menu.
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
  return problems;
}

/** The columns of the board for this many islands. */
export function royaleColumns(royale: RoyaleConfig, islands: number): number {
  const grid = royale.grids.find((g) => g.players === islands);
  if (grid === undefined) throw new Error(`royale: no grid for ${islands} islands`);
  return grid.cols;
}
