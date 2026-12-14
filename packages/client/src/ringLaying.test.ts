import { Structure } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { ringBatches, timeBatches, unlaid, withoutUnlaid } from './ringLaying.js';

/**
 * A board from a picture: `#` the island's wall, `x` another island's, `C` the castle, `.`
 * open land. The ring's radius is 2 round a 2x2 castle, so its square is 6x6.
 */
function board(rows: readonly string[]) {
  const width = (rows[0] as string).length;
  const height = rows.length;
  const structure = new Uint8Array(width * height);
  const owner = new Uint8Array(width * height);
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const i = y * width + x;
      if (c === '#' || c === 'x') {
        structure[i] = Structure.Wall;
        owner[i] = c === '#' ? 1 : 2;
      }
      if (c === 'C') structure[i] = Structure.Castle;
    }),
  );
  return {
    width,
    height,
    structure,
    owner,
    terrainConfig: { startingWall: { ringRadiusTiles: 2 } } as never,
  };
}

const castle = { x: 2, y: 2, w: 2, h: 2, islandId: 1 };

/** Each block of the ring marked with its batch's number. */
function picture(state: ReturnType<typeof board>, batches: number[][]): string[] {
  const cells = [...'.'.repeat(state.width * state.height)];
  batches.forEach((tiles, k) => tiles.forEach((i) => (cells[i] = String(k))));
  return Array.from({ length: state.height }, (_, y) =>
    cells.slice(y * state.width, (y + 1) * state.width).join(''),
  );
}

describe('ringBatches', () => {
  const ring = board(['######', '#....#', '#.CC.#', '#.CC.#', '#....#', '######']);

  it('lays the ring from the gate, the middle of the bottom side, both ways round', () => {
    // Twenty blocks at ten distances from the gate; five batches take two distances each.
    expect(picture(ring, ringBatches(ring, castle, 5))).toEqual([
      '344443',
      '3....3',
      '2....2',
      '2....2',
      '1....1',
      '100001',
    ]);
  });

  it('never makes more batches than there are distances', () => {
    const batches = ringBatches(ring, castle, 99);
    expect(batches).toHaveLength(10);
    expect(batches.every((b) => b.length === 2)).toBe(true);
  });

  it("takes only the island's own wall on the ring's border", () => {
    const mixed = board(['##xx##', '#....#', '#.CC.#', '#.CC.#', '#..#.#', '###.##']);
    const tiles = ringBatches(mixed, castle, 3).flat();
    expect(tiles).toHaveLength(17);
    expect(tiles).not.toContain(2); // another island's
    expect(tiles).not.toContain(4 * 6 + 3); // inside the ring, not on it
  });

  it('is empty with no ring there', () => {
    const bare = board(['......', '......', '..CC..', '..CC..', '......', '......']);
    expect(ringBatches(bare, castle, 7)).toEqual([]);
  });
});

describe('timeBatches', () => {
  it('lays the first at once and closes the ring at the end of the span', () => {
    expect(timeBatches([[1], [2], [3]], 1000, 800).map((s) => s.dueMs)).toEqual([1000, 1400, 1800]);
    expect(timeBatches([[1]], 1000, 800).map((s) => s.dueMs)).toEqual([1000]);
  });
});

describe('withoutUnlaid', () => {
  it('takes the blocks not yet laid off a copy, and leaves the board alone with none', () => {
    const ring = board(['######', '#....#', '#.CC.#', '#.CC.#', '#....#', '######']);
    expect(withoutUnlaid(ring, [])).toBe(ring);
    const rings = [{ castleId: 0, owner: 0, steps: [{ dueMs: 0, tiles: [0, 1] }] }];
    const shown = withoutUnlaid(ring, unlaid(rings));
    expect([shown.structure[0], shown.owner[1], shown.structure[2]]).toEqual([
      Structure.Empty,
      0,
      Structure.Wall,
    ]);
    expect(ring.structure[0]).toBe(Structure.Wall);
  });
});
