import { royaleColumns, type RoyaleConfig, type TerrainConfig } from '@bollfort/config';

import { streamFor } from '../rng.js';
import {
  gridLayout,
  stampIslands,
  type GeneratedIsland,
  type GeneratedTerrain,
  type Orientation,
} from '../terrain.js';

/**
 * A battle royale's boards (docs/BATTLE_ROYALE.md §2): one island for the whole game, each
 * player's a mirroring of it kept from the first round to the last, and a board — a
 * battlefield, or a player's own between battles — those islands laid as blocks on a
 * predefined grid. Nothing here is used by versus play, whose maps `generateTerrain` makes.
 */

const ORIENTATIONS: readonly Orientation[] = [
  { flipX: false, flipY: false },
  { flipX: true, flipY: false },
  { flipX: false, flipY: true },
  { flipX: true, flipY: true },
];

/**
 * Each player's mirroring for the whole game, drawn from the seed in player order. One draw a
 * player from a stream of its own, so the first players' do not change with how many follow.
 */
export function dealOrientations(seed: number, players: number): Orientation[] {
  const rng = streamFor(seed, 'royale-orientations');
  return Array.from({ length: players }, () => ({
    ...(ORIENTATIONS[rng.nextInt(ORIENTATIONS.length)] as Orientation),
  }));
}

/**
 * A board for these islands, each in its player's mirroring, in the order given: island
 * `i + 1` is `orientations[i]`'s, on the grid the config sets for their count. One
 * orientation is a player's own board.
 */
export function boardTerrain(
  terrain: TerrainConfig,
  royale: RoyaleConfig,
  island: GeneratedIsland,
  orientations: readonly Orientation[],
  /** Duos' grids, a team's two islands side by side (BATTLE_ROYALE §8.2). */
  duos = false,
): GeneratedTerrain {
  if (orientations.length < 1 || orientations.length > royale.battlefieldMax) {
    throw new Error(
      `royale: a board holds 1 to ${royale.battlefieldMax} islands, not ${orientations.length}`,
    );
  }
  const cols = royaleColumns(royale, orientations.length, duos);
  const plan = gridLayout(terrain, cols, orientations, island.width, island.height);
  return stampIslands(terrain, island, plan);
}
