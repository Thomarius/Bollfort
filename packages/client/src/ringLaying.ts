import { Structure, type Castle, type MatchState } from '@bollfort/sim';

/**
 * A chosen castle's starting ring, laid rather than appearing whole (PLAN §11 item 21): the
 * sim builds it in one step as the castle is chosen, at the opening and after a continue, and
 * the client lays it round from the gate in both directions, closing at the far side. Until a
 * block's batch is due it is left out of the board as drawn and of the enclosure counted for
 * display, so the ground floods, the flag goes up and the crown takes its colour only as the
 * ring closes. Display only: the match is as the sim built it all along.
 */

/** One batch of a ring's blocks and when it is laid. */
export interface RingStep {
  dueMs: number;
  tiles: number[];
}

/** A ring being laid round a castle. */
export interface LayingRing {
  castleId: number;
  /** The island's player, for the colour of the style's landing. */
  owner: number;
  /** Still to lay, earliest first. */
  steps: RingStep[];
}

/**
 * The ring's blocks as the board stands just after the choice, in batches from the gate: the
 * wall on the border of the ring's square that belongs to the castle's island. The gate is
 * the middle of the bottom side, where every style puts its castles' way in; each batch takes
 * as many of the distances along the border from it as fall to its share, so the two ends
 * run round together and meet on the top side.
 */
export function ringBatches(
  state: Pick<MatchState, 'width' | 'height' | 'structure' | 'owner' | 'terrainConfig'>,
  castle: Pick<Castle, 'x' | 'y' | 'w' | 'h' | 'islandId'>,
  steps: number,
): number[][] {
  const ring = state.terrainConfig.startingWall.ringRadiusTiles;
  const x0 = castle.x - ring;
  const y0 = castle.y - ring;
  const x1 = castle.x + castle.w - 1 + ring;
  const y1 = castle.y + castle.h - 1 + ring;
  const across = x1 - x0;
  const down = y1 - y0;
  const perimeter = 2 * (across + down);
  // Along the border clockwise from the top-left corner, as a distance.
  const along = (x: number, y: number): number => {
    if (y === y0) return x - x0;
    if (x === x1) return across + (y - y0);
    if (y === y1) return across + down + (x1 - x);
    return 2 * across + down + (y1 - y);
  };
  const gate = across + down + (x1 - (x0 + x1) / 2);
  const found: { index: number; from: number }[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x !== x0 && x !== x1 && y !== y0 && y !== y1) continue;
      if (x < 0 || y < 0 || x >= state.width || y >= state.height) continue;
      const i = y * state.width + x;
      if (state.structure[i] !== Structure.Wall || state.owner[i] !== castle.islandId) continue;
      const apart = Math.abs(along(x, y) - gate);
      found.push({ index: i, from: Math.min(apart, perimeter - apart) });
    }
  }
  const distances = [...new Set(found.map((f) => f.from))].sort((a, b) => a - b);
  const batches: number[][] = Array.from({ length: Math.min(steps, distances.length) }, () => []);
  for (const { index, from } of found) {
    const rank = distances.indexOf(from);
    const batch = Math.floor((rank * batches.length) / distances.length);
    (batches[batch] as number[]).push(index);
  }
  return batches;
}

/** The batches timed: the first at `startMs`, the last, which closes the ring, `spanMs` later. */
export function timeBatches(batches: number[][], startMs: number, spanMs: number): RingStep[] {
  const last = Math.max(1, batches.length - 1);
  return batches.map((tiles, k) => ({ dueMs: startMs + (spanMs * k) / last, tiles }));
}

/** The blocks of every ring not yet laid. */
export function unlaid(rings: readonly LayingRing[]): number[] {
  return rings.flatMap((ring) => ring.steps.flatMap((step) => step.tiles));
}

/** The board without the blocks not yet laid; the board itself when there are none. */
export function withoutUnlaid<B extends { structure: Uint8Array; owner: Uint8Array }>(
  board: B,
  tiles: readonly number[],
): B {
  if (tiles.length === 0) return board;
  const structure = board.structure.slice();
  const owner = board.owner.slice();
  for (const i of tiles) {
    if (structure[i] !== Structure.Wall) continue;
    structure[i] = Structure.Empty;
    owner[i] = 0;
  }
  return { ...board, structure, owner };
}
