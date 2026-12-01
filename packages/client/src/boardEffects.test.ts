import { Structure, type Cannon } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { withoutFalling } from './boardEffects.js';

/** A 2x2 gun at (`x`, `y`) on a board `width` wide, its tiles marked in `structure`. */
function gun(id: number, x: number, y: number, width: number, structure: Uint8Array): Cannon {
  for (const [dx, dy] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    structure[(y + dy) * width + x + dx] = Structure.Cannon;
  }
  return { id, owner: 0, kind: 'cannon', cost: 1, x, y, w: 2, h: 2, active: true, shotIds: [] };
}

describe('withoutFalling', () => {
  it('leaves the board alone while nothing falls', () => {
    const structure = new Uint8Array(16);
    const owner = new Uint8Array(16);
    const cannons = [gun(1, 0, 0, 4, structure)];
    const board = { structure, owner };
    expect(withoutFalling({ cannons, width: 4 }, board, new Set())).toBe(board);
  });

  it('takes a falling gun off its tiles and out of the list, and only that one', () => {
    const width = 4;
    const structure = new Uint8Array(16);
    const owner = new Uint8Array(16);
    const cannons = [gun(1, 0, 0, width, structure), gun(2, 2, 2, width, structure)];
    const shown = withoutFalling({ cannons, width }, { structure, owner }, new Set([2]));
    expect(shown.cannons?.map((c) => c.id)).toEqual([1]);
    const rows = [0, 1, 2, 3].map((y) =>
      [...shown.structure.slice(y * width, y * width + width)].join(''),
    );
    expect(rows).toEqual(['3300', '3300', '0000', '0000']);
    // The state's own board is untouched: the copy is the display's.
    expect(structure[10]).toBe(Structure.Cannon);
  });
});
