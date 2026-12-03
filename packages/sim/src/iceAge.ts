import { FREEZE_PENDING } from './frost.js';
import { islandBoxes, islandFrames, throughFrame } from './islandFrames.js';
import { streamFor } from './rng.js';
import { Structure, Terrain, type Freeze, type MatchState } from './types.js';

/**
 * Ice age (docs/MUTATORS.md §5.1): once a barrage's last shot is down, patches of ice drawn once in the
 * island's own coordinates and stamped onto every island, so every player gets the same ice. It is
 * the campaign's ice (`campaign/ice.ts`, CAMPAIGN §7): no piece and no gun on it, not wall, lasting
 * `buildPhases` build phases, counted down as each battle opens.
 */

const STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Lays this round's ice on every live island, and says where. */
export function formIce(state: MatchState): void {
  const rules = state.ruleset.hazards.ice;
  if (rules === null) return;
  const frames = islandFrames(state);
  const first = frames[1];
  if (first === null || first === undefined) return;
  const box = islandBoxes(state)[1] as { w: number; h: number };
  // The patches in island 1's own coordinates, drawn on its land.
  const land: number[] = [];
  for (let by = 0; by < box.h; by++) {
    for (let bx = 0; bx < box.w; bx++) {
      const i = (first.y + by) * state.width + first.x + bx;
      if (state.terrain[i] === Terrain.Land && state.islandId[i] === 1) land.push(by * box.w + bx);
    }
  }
  if (land.length === 0) return;
  const isLand = new Set(land);
  const rng = streamFor(state.seed, 'ice').fork(`round${state.round}`);
  const local = new Set<number>();
  for (let p = 0; p < rules.patches; p++) {
    const patch = [land[rng.nextInt(land.length)] as number];
    // Grown a tile at a time from a tile already in it, a few tries a tile.
    for (let tries = 0; patch.length < rules.patchSize && tries < rules.patchSize * 8; tries++) {
      const from = patch[rng.nextInt(patch.length)] as number;
      const [dx, dy] = STEPS[rng.nextInt(STEPS.length)] as readonly [number, number];
      const bx = (from % box.w) + dx;
      const by = Math.floor(from / box.w) + dy;
      const next = by * box.w + bx;
      if (bx < 0 || by < 0 || bx >= box.w || by >= box.h || !isLand.has(next)) continue;
      if (!patch.includes(next)) patch.push(next);
    }
    for (const tile of patch) local.add(tile);
  }
  // Stamped onto every live island, where the land is free and not frozen already.
  const tiles: number[] = [];
  const fresh: Freeze[] = [];
  const frozen = new Set(state.frozen.map((f) => f.tile));
  for (const player of state.players) {
    if (player.eliminated) continue;
    const frame = frames[player.islandId];
    if (frame === null || frame === undefined) continue;
    for (const at of [...local].sort((a, b) => a - b)) {
      const i = throughFrame(state, frame, box, at % box.w, Math.floor(at / box.w));
      if (state.structure[i] !== Structure.Empty || frozen.has(i)) continue;
      fresh.push({
        tile: i,
        share: 1,
        throughOvertime: true,
        thawTick: FREEZE_PENDING,
        buildsLeft: rules.buildPhases,
      });
      tiles.push(i);
    }
  }
  if (tiles.length === 0) return;
  state.frozen = [...state.frozen, ...fresh];
  tiles.sort((a, b) => a - b);
  state.events.push({ kind: 'ice_formed', tick: state.tick, tiles });
}
