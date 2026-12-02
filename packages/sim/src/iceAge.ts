import { FREEZE_PENDING } from './frost.js';
import { streamFor } from './rng.js';
import { Structure, Terrain, type Freeze, type MatchState } from './types.js';

/**
 * Ice age (docs/MUTATORS.md §5.1): as each build phase opens, patches of ice drawn once in the
 * island's own coordinates and stamped onto every island, so every player gets the same ice. It is
 * the campaign's ice (`campaign/ice.ts`, CAMPAIGN §7): no piece and no gun on it, not wall, lasting
 * `buildPhases` build phases, counted down as each battle opens.
 */

/** Where an island sits and how it is mirrored against the first, found from the land itself. */
interface Frame {
  x: number;
  y: number;
  flipX: boolean;
  flipY: boolean;
}

/** Each island's bounding box of land, by island id (1-based); null where it has none. */
function boxes(state: MatchState): ({ x: number; y: number; w: number; h: number } | null)[] {
  const ids = state.players.length;
  const min = Array.from({ length: ids + 1 }, () => ({ x: Infinity, y: Infinity }));
  const max = Array.from({ length: ids + 1 }, () => ({ x: -1, y: -1 }));
  for (let i = 0; i < state.terrain.length; i++) {
    const id = state.islandId[i] as number;
    if (id === 0 || id > ids || state.terrain[i] !== Terrain.Land) continue;
    const x = i % state.width;
    const y = (i - x) / state.width;
    const lo = min[id] as { x: number; y: number };
    const hi = max[id] as { x: number; y: number };
    lo.x = Math.min(lo.x, x);
    lo.y = Math.min(lo.y, y);
    hi.x = Math.max(hi.x, x);
    hi.y = Math.max(hi.y, y);
  }
  return min.map((lo, id) => {
    const hi = max[id] as { x: number; y: number };
    return hi.x < 0 ? null : { x: lo.x, y: lo.y, w: hi.x - lo.x + 1, h: hi.y - lo.y + 1 };
  });
}

/**
 * Each island's frame against island 1: the islands are one island stamped by translation and
 * mirroring (`terrain.ts`), which the match does not keep, so each mirroring is found by laying the
 * island over the first every way it may be turned. Null where none fits, as on a campaign's map.
 */
function framesOf(state: MatchState): (Frame | null)[] {
  const box = boxes(state);
  const first = box[1];
  if (first === null || first === undefined) return [];
  const landAt = (id: number, x: number, y: number): boolean => {
    const i = y * state.width + x;
    return state.terrain[i] === Terrain.Land && state.islandId[i] === id;
  };
  return box.map((b, id) => {
    if (id === 0 || b === null || b.w !== first.w || b.h !== first.h) return null;
    for (const flipX of [false, true]) {
      for (const flipY of [false, true]) {
        let alike = true;
        for (let by = 0; by < b.h && alike; by++) {
          for (let bx = 0; bx < b.w && alike; bx++) {
            const x = b.x + (flipX ? b.w - 1 - bx : bx);
            const y = b.y + (flipY ? b.h - 1 - by : by);
            if (landAt(1, first.x + bx, first.y + by) !== landAt(id, x, y)) alike = false;
          }
        }
        if (alike) return { x: b.x, y: b.y, flipX, flipY };
      }
    }
    return null;
  });
}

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
  const frames = framesOf(state);
  const first = frames[1];
  if (first === null || first === undefined) return;
  const box = boxes(state)[1] as { w: number; h: number };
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
      const bx = at % box.w;
      const by = Math.floor(at / box.w);
      const x = frame.x + (frame.flipX ? box.w - 1 - bx : bx);
      const y = frame.y + (frame.flipY ? box.h - 1 - by : by);
      const i = y * state.width + x;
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
