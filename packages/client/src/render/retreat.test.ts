import { describe, expect, it } from 'vitest';
import { Terrain } from '@bollfort/sim';

import { gruntExit, retreatShare, shipExit } from './retreat.js';

describe("a cleared level's retreat", () => {
  it('sends each ship off the nearest edge of the map, wholly past it', () => {
    // A 40 × 30 board: near the left edge, out to the west; near the bottom, out to the south.
    expect(shipExit(3, 15, 40, 30)).toMatchObject({ dx: -1, dy: 0, heading: 6, distance: 5 });
    expect(shipExit(20, 27, 40, 30)).toMatchObject({ dx: 0, dy: 1, heading: 4, distance: 5 });
    expect(shipExit(38, 10, 40, 30)).toMatchObject({ dx: 1, dy: 0, heading: 2 });
    expect(shipExit(20, 1, 40, 30)).toMatchObject({ dx: 0, dy: -1, heading: 0 });
  });

  it('walks each grunt to the nearest water, facing it', () => {
    // Land on the left, water from column 6 on.
    const width = 8;
    const height = 3;
    const terrain = Uint8Array.from({ length: width * height }, (_, i) =>
      i % width >= 6 ? Terrain.Water : Terrain.Land,
    );
    expect(gruntExit({ terrain, width, height }, 2, 1)).toEqual({ x: 6, y: 1, facing: 1 });
  });

  it('has the ships gone by its end and the grunts at the water sooner', () => {
    expect(retreatShare(0, 4000, 'ship')).toBe(0);
    expect(retreatShare(3600, 4000, 'ship')).toBe(1);
    expect(retreatShare(2600, 4000, 'grunt')).toBe(1);
    expect(retreatShare(1300, 4000, 'grunt')).toBeCloseTo(0.5, 1);
  });
});
