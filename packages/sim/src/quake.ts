import { streamFor } from './rng.js';
import { Structure, type MatchState } from './types.js';

/**
 * Earthquake (docs/MUTATORS.md §4.2): as each build phase opens, each island not eliminated loses
 * `hazards.quake.tiles` of its own wall, drawn from the seed by round and island — wall only,
 * never a gun, a tower or a castle, and none of an eliminated player's rubble. Not a shot: no one
 * is credited, and no Architect rebuilds it. Wall it strands stays until the resolution's sweep,
 * as wall a shot strands does.
 */
export function quake(state: MatchState): void {
  const rules = state.ruleset.hazards.quake;
  if (rules === null) return;
  const byIsland = new Map<number, number[]>();
  for (const player of state.players) {
    if (!player.eliminated) byIsland.set(player.islandId, []);
  }
  // In tile order, so the draw depends on the board alone.
  for (let i = 0; i < state.structure.length; i++) {
    if (state.structure[i] !== Structure.Wall) continue;
    byIsland.get(state.islandId[i] as number)?.push(i);
  }
  const quaked: number[] = [];
  const rng = streamFor(state.seed, 'quake').fork(`round${state.round}`);
  for (const [island, walls] of [...byIsland].sort((a, b) => a[0] - b[0])) {
    const draw = rng.fork(`island${island}`);
    // A partial shuffle: the first `tiles` places of the list drawn without repeats.
    const count = Math.min(rules.tiles, walls.length);
    for (let k = 0; k < count; k++) {
      const j = k + draw.nextInt(walls.length - k);
      const tile = walls[j] as number;
      walls[j] = walls[k] as number;
      walls[k] = tile;
      state.structure[tile] = Structure.Empty;
      state.owner[tile] = 0;
      quaked.push(tile);
    }
  }
  if (quaked.length > 0) {
    quaked.sort((a, b) => a - b);
    state.events.push({ kind: 'walls_quaked', tick: state.tick, tiles: quaked });
  }
}
