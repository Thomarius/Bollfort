import { defaultRoyale, defaultTerrainConfig, type TerrainConfig } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { generateIsland, generateTerrain, type GeneratedIsland } from '../terrain.js';
import { Terrain } from '../types.js';
import { boardTerrain, dealOrientations } from './battlefield.js';

/** A board's islands as digits, the sea as dots. */
function picture(map: { width: number; height: number; islandId: Uint8Array }): string {
  const rows: string[] = [];
  for (let y = 0; y < map.height; y++) {
    let row = '';
    for (let x = 0; x < map.width; x++) {
      const id = map.islandId[y * map.width + x] as number;
      row += id === 0 ? '.' : String(id);
    }
    rows.push(row);
  }
  return rows.join('\n');
}

/** An island drawn by hand: `#` land. */
function islandOf(rows: readonly string[]): GeneratedIsland {
  const width = (rows[0] as string).length;
  const land = new Uint8Array(width * rows.length);
  let area = 0;
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      if (row[x] !== '#') continue;
      land[y * width + x] = Terrain.Land;
      area++;
    }
  });
  return { width, height: rows.length, land, castles: [], area, attempts: 1 };
}

const ONE_TILE_GAP: TerrainConfig = {
  ...defaultTerrainConfig,
  island: { ...defaultTerrainConfig.island, minWaterGapTiles: 1 },
};

describe('a battle royale board', () => {
  it('lays each island as its player sees it, symmetry or not', () => {
    const island = islandOf(['###', '#..']);
    const map = boardTerrain(ONE_TILE_GAP, defaultRoyale, island, [
      { flipX: false, flipY: false },
      { flipX: true, flipY: false },
      { flipX: true, flipY: true },
    ]);
    // Three on two columns, the short last row centred; the sea a tile wide between them
    // and two at the map's edge.
    expect(picture(map)).toBe(
      [
        '...........',
        '...........',
        '..111.222..',
        '..1.....2..',
        '...........',
        '......3....',
        '....333....',
        '...........',
        '...........',
      ].join('\n'),
    );
    expect(map.layout.kind).toBe('grid');
    expect(map.islandAreas).toEqual([4, 4, 4]);
  });

  it("is a player's own board with one island", () => {
    const map = boardTerrain(ONE_TILE_GAP, defaultRoyale, islandOf(['###', '#..']), [
      { flipX: false, flipY: true },
    ]);
    expect(picture(map)).toBe(
      ['.......', '.......', '..1....', '..111..', '.......', '.......'].join('\n'),
    );
  });

  it('refuses a board of none or more than the most', () => {
    const island = islandOf(['#']);
    expect(() => boardTerrain(ONE_TILE_GAP, defaultRoyale, island, [])).toThrow();
    const many = Array.from({ length: defaultRoyale.battlefieldMax + 1 }, () => ({
      flipX: false,
      flipY: false,
    }));
    expect(() => boardTerrain(ONE_TILE_GAP, defaultRoyale, island, many)).toThrow();
  });

  it('stamps the generated island whole, with its castles, at every count', () => {
    const island = generateIsland(defaultTerrainConfig, 5);
    const [castleW, castleH] = defaultTerrainConfig.castles.footprint;
    const gap = defaultTerrainConfig.island.minWaterGapTiles;
    for (let count = 1; count <= defaultRoyale.battlefieldMax; count++) {
      const orientations = dealOrientations(5 + count, count);
      const map = boardTerrain(defaultTerrainConfig, defaultRoyale, island, orientations);
      expect(map.castles).toHaveLength(count * island.castles.length);

      map.layout.placements.forEach((place, i) => {
        const { flipX, flipY } = orientations[i] as { flipX: boolean; flipY: boolean };
        expect({ flipX: place.flipX, flipY: place.flipY }).toEqual({ flipX, flipY });
        // The island, read back through its player's mirroring, is the island generated.
        for (let by = 0; by < island.height; by++) {
          for (let bx = 0; bx < island.width; bx++) {
            const x = place.x + (flipX ? island.width - 1 - bx : bx);
            const y = place.y + (flipY ? island.height - 1 - by : by);
            const land = island.land[by * island.width + bx] === Terrain.Land;
            expect(map.islandId[y * map.width + x]).toBe(land ? i + 1 : 0);
          }
        }
      });
      // Every castle stands whole on its own island.
      for (const castle of map.castles) {
        for (let y = castle.y; y < castle.y + castleH; y++) {
          for (let x = castle.x; x < castle.x + castleW; x++) {
            expect(map.islandId[y * map.width + x]).toBe(castle.islandId);
          }
        }
      }
      // Any two islands stand at least the configured channel apart on some axis.
      const tiles: { x: number; y: number; id: number }[] = [];
      for (let i = 0; i < map.islandId.length; i++) {
        const id = map.islandId[i] as number;
        if (id !== 0) tiles.push({ x: i % map.width, y: Math.floor(i / map.width), id });
      }
      let nearest = Infinity;
      for (const a of tiles) {
        for (const b of tiles) {
          if (a.id >= b.id) continue;
          nearest = Math.min(nearest, Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)));
        }
      }
      if (count > 1) expect(nearest).toBeGreaterThan(gap);
    }
  });

  it('lays duos side by side, each pair as on its own board, the short row centred', () => {
    const island = islandOf(['###', '#..']);
    const plain = { flipX: false, flipY: false };
    const map = boardTerrain(ONE_TILE_GAP, defaultRoyale, island, new Array(6).fill(plain), true);
    // Six as four across and two below: three teams, each a pair in a row.
    expect(picture(map)).toBe(
      [
        '...................',
        '...................',
        '..111.222.333.444..',
        '..1...2...3...4....',
        '...................',
        '......555.666......',
        '......5...6........',
        '...................',
        '...................',
      ].join('\n'),
    );
    expect(() => boardTerrain(ONE_TILE_GAP, defaultRoyale, island, [plain], true)).toThrow();
  });

  it("keeps every duo's islands at its own board's spacing, at every count", () => {
    const island = generateIsland(defaultTerrainConfig, 4);
    const offset = (count: number, team: number): { dx: number; dy: number } => {
      const map = boardTerrain(
        defaultTerrainConfig,
        defaultRoyale,
        island,
        dealOrientations(4, count),
        true,
      );
      const a = map.layout.placements[2 * team] as { x: number; y: number };
      const b = map.layout.placements[2 * team + 1] as { x: number; y: number };
      return { dx: b.x - a.x, dy: b.y - a.y };
    };
    const home = offset(2, 0);
    expect(home.dy).toBe(0);
    expect(home.dx).toBeGreaterThan(island.width);
    for (let count = 4; count <= defaultRoyale.battlefieldMax; count += 2) {
      for (let team = 0; team < count / 2; team++) expect(offset(count, team)).toEqual(home);
    }
  });

  it('is the same island versus play makes, at every count', () => {
    for (const seed of [1, 2, 3]) {
      const island = generateIsland(defaultTerrainConfig, seed);
      for (let count = 1; count <= 8; count++) {
        const map = generateTerrain(defaultTerrainConfig, count, seed);
        expect(map.layout.boxWidth).toBe(island.width);
        expect(map.layout.boxHeight).toBe(island.height);
        expect(map.attempts).toBe(island.attempts);
        expect(map.islandAreas[0]).toBe(island.area);
      }
    }
  });
});

describe("each player's mirroring", () => {
  it('is drawn from the seed alone', () => {
    expect(dealOrientations(9, 16)).toEqual(dealOrientations(9, 16));
    expect(dealOrientations(9, 16)).not.toEqual(dealOrientations(10, 16));
  });

  it('does not change for the first players with how many follow', () => {
    expect(dealOrientations(4, 64).slice(0, 16)).toEqual(dealOrientations(4, 16));
  });

  it('comes in all four kinds', () => {
    const kinds = new Set(dealOrientations(1, 64).map((o) => `${o.flipX}${o.flipY}`));
    expect(kinds.size).toBe(4);
  });
});
