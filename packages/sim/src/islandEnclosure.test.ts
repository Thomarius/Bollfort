import { defaultRuleset, defaultTerrainConfig } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import {
  applyEnclosure,
  computeEnclosure,
  enclosureByFlood,
  islandEnclosure,
} from './enclosure.js';
import { createMatch } from './match.js';
import { Rng } from './rng.js';
import { Structure, Terrain, type MatchState } from './types.js';

/**
 * One island's enclosure solved alone (ARCHIVE 17n) must be exactly the whole map's on that
 * island: a single tile otherwise is a desync, since the sim re-solves so at every placement.
 */

/** The default rules, the flood 4-connected (Sloppy masonry), or pockets counting for nothing. */
const RULESETS = [
  defaultRuleset,
  { ...defaultRuleset, enclosure: { ...defaultRuleset.enclosure, connectivity: 4 as const } },
  { ...defaultRuleset, enclosure: { ...defaultRuleset.enclosure, castlelessRegionsCount: false } },
];

function matchOf(players: number, seed: number, rules = 0): MatchState {
  return createMatch({
    seed,
    ruleset: RULESETS[rules % RULESETS.length] as typeof defaultRuleset,
    terrainConfig: defaultTerrainConfig,
    players: Array.from({ length: players }, (_, i) => ({ name: `p${i}`, isBot: true })),
  });
}

/**
 * A board as building leaves one: rings round some castles at random sizes, some with a gap,
 * some rings shared by two castles, loose blocks, and guns inside and out.
 */
function scramble(state: MatchState, rng: Rng): void {
  const { width: w, height: h } = state;
  const wall = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (state.terrain[i] !== Terrain.Land || state.structure[i] !== Structure.Empty) return;
    state.structure[i] = Structure.Wall;
    state.owner[i] = state.islandId[i] as number;
  };
  for (const castle of state.castles) {
    if (rng.nextInt(3) === 0) continue;
    const r = 1 + rng.nextInt(5);
    const x0 = castle.x - r - rng.nextInt(3);
    const y0 = castle.y - r - rng.nextInt(3);
    const x1 = castle.x + castle.w + r + rng.nextInt(4);
    const y1 = castle.y + castle.h + r + rng.nextInt(4);
    const gap = rng.nextInt(3) === 0 ? rng.nextInt(2 * (x1 - x0 + y1 - y0)) : -1;
    let k = 0;
    for (let x = x0; x <= x1; x++) {
      if (k++ !== gap) wall(x, y0);
      if (k++ !== gap) wall(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      if (k++ !== gap) wall(x0, y);
      if (k++ !== gap) wall(x1, y);
    }
  }
  for (let n = rng.nextInt(w * h) / 20; n > 0; n--) wall(rng.nextInt(w), rng.nextInt(h));
  // Some pockets: small closed boxes of wall with no castle in them.
  for (let n = rng.nextInt(6); n > 0; n--) {
    const x = rng.nextInt(w - 4);
    const y = rng.nextInt(h - 4);
    for (let o = 0; o < 4; o++) {
      wall(x + o, y);
      wall(x + o, y + 3);
      wall(x, y + o);
      wall(x + 3, y + o);
    }
  }
  state.players.forEach((p) => (p.eliminated = rng.nextInt(6) === 0));
  // Guns, as 2x2 on empty land, each its island's player's; a few a Fortified Tower.
  let id = 0;
  for (let n = 0; n < 40; n++) {
    const x = rng.nextInt(w - 1);
    const y = rng.nextInt(h - 1);
    const cells = [y * w + x, y * w + x + 1, (y + 1) * w + x, (y + 1) * w + x + 1];
    const island = state.islandId[cells[0] as number] as number;
    if (island === 0) continue;
    if (cells.some((i) => state.islandId[i] !== island || state.structure[i] !== Structure.Empty))
      continue;
    const fortified = rng.nextInt(5) === 0;
    for (const i of cells) state.structure[i] = fortified ? Structure.Stone : Structure.Cannon;
    state.cannons.push({
      id: id++,
      owner: island - 1,
      kind: fortified ? 'fortified' : 'cannon',
      cost: fortified ? 2 : 1,
      x,
      y,
      w: 2,
      h: 2,
      active: false,
      shotIds: [],
    });
  }
}

describe('an island’s enclosure solved alone', () => {
  it('is the whole map’s flood on that island, at every count of players', () => {
    let solved = 0;
    let boards = 0;
    for (let players = 2; players <= 8; players++) {
      for (let seed = 1; seed <= 3; seed++) {
        for (let round = 0; round < 12; round++) {
          const state = matchOf(players, seed * 100 + players, round);
          const rng = new Rng(seed * 7919 + round * 31 + players);
          scramble(state, rng);
          // The rest of the board fresh, as a placement finds it.
          applyEnclosure(state);
          const whole = enclosureByFlood(state);
          // The whole map as its islands' own solves: the flood's, every array of it.
          expect(computeEnclosure(state)).toEqual(whole);
          boards++;
          for (let island = 1; island <= players; island++) {
            const alone = islandEnclosure(state, island);
            if (alone === null) continue;
            solved++;
            for (let i = 0; i < state.territory.length; i++) {
              if (state.islandId[i] !== island) continue;
              if (alone.territory[i] !== whole.territory[i]) {
                throw new Error(`players ${players} seed ${seed} round ${round} tile ${i}`);
              }
            }
            for (const castle of state.castles) {
              if (castle.islandId !== island) continue;
              expect(alone.castleEnclosed[castle.id]).toBe(whole.castleEnclosed[castle.id]);
            }
            state.cannons.forEach((cannon, c) => {
              if (state.islandId[cannon.y * state.width + cannon.x] !== island) return;
              expect(alone.cannonActive[c]).toBe(whole.cannonActive[c]);
            });
            expect(alone.enclosedCastlesByPlayer[island - 1]).toBe(
              whole.enclosedCastlesByPlayer[island - 1],
            );
          }
        }
      }
    }
    expect(boards).toBe(7 * 3 * 12);
    // Every island of the default maps solves alone: nothing falls back to the whole map.
    expect(solved).toBe(3 * 12 * (2 + 3 + 4 + 5 + 6 + 7 + 8));
  });

  it('after a change, leaves the board as the whole map’s solve would', () => {
    const state = matchOf(4, 9);
    scramble(state, new Rng(5));
    applyEnclosure(state);
    // Close a ring on island 2 by hand: whatever it seals, the two solves agree everywhere.
    const castle = state.castles.find((c) => c.islandId === 2) as MatchState['castles'][number];
    const w = state.width;
    for (let x = castle.x - 2; x <= castle.x + castle.w + 1; x++) {
      for (const y of [castle.y - 2, castle.y + castle.h + 1]) {
        const i = y * w + x;
        if (state.structure[i] === Structure.Empty) state.structure[i] = Structure.Wall;
      }
    }
    for (let y = castle.y - 2; y <= castle.y + castle.h + 1; y++) {
      for (const x of [castle.x - 2, castle.x + castle.w + 1]) {
        const i = y * w + x;
        if (state.structure[i] === Structure.Empty) state.structure[i] = Structure.Wall;
      }
    }
    const alone = islandEnclosure(state, 2);
    const whole = enclosureByFlood(state);
    expect(alone).not.toBeNull();
    expect(Array.from(alone?.territory ?? [])).toEqual(Array.from(whole.territory));
    expect(alone?.enclosedCastlesByPlayer).toEqual(whole.enclosedCastlesByPlayer);
  });
});
