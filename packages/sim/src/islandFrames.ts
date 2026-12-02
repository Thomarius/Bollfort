import { Terrain, type MatchState } from './types.js';

/**
 * The islands as copies of one (`terrain.ts`): each stamped by translation and mirroring, which
 * the match does not keep, so found again from the land itself. For the mutators that lay one
 * thing on every island alike (docs/MUTATORS.md §5.1, §6.1): drawn on island 1 in its own
 * coordinates, carried to each island through its frame.
 */

/** Where an island sits and how it is mirrored against the first, found from the land itself. */
export interface Frame {
  x: number;
  y: number;
  flipX: boolean;
  flipY: boolean;
}

/** Each island's bounding box of land, by island id (1-based); null where it has none. */
export function islandBoxes(
  state: MatchState,
): ({ x: number; y: number; w: number; h: number } | null)[] {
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
export function islandFrames(state: MatchState): (Frame | null)[] {
  const box = islandBoxes(state);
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

/** Island 1's box coordinates (`bx`, `by`) on an island through its frame, as a map tile. */
export function throughFrame(
  state: MatchState,
  frame: Frame,
  box: { w: number; h: number },
  bx: number,
  by: number,
): number {
  const x = frame.x + (frame.flipX ? box.w - 1 - bx : bx);
  const y = frame.y + (frame.flipY ? box.h - 1 - by : by);
  return y * state.width + x;
}
