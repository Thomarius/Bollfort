import { defaultRuleset } from '@bollfort/config';
import { stateFromAscii, withSpecials } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { planSeal } from './tactics.js';

/** A castle in open ground, nothing built: the tightest wall runs one tile out from its band. */
const ART = `
  ..............
  .,,,,,,,,,,,,.
  .,,,,,,,,,,,,.
  .,,,,,,,,,,,,.
  .,,,,,,,,,,,,.
  .,,,,,@@,,,,,.
  .,,,,,@@,,,,,.
  .,,,,,,,,,,,,.
  .,,,,,,,,,,,,.
  .,,,,,,,,,,,,.
  .,,,,,,,,,,,,.
  ..............
`;

describe("a bot's seal round a Haunted Tower's ghost", () => {
  it('goes round the tiles a ghost will strike where that is cheap, its cost in blocks laid', () => {
    const state = stateFromAscii(ART, withSpecials(defaultRuleset));
    const castle = state.castles[0];
    if (castle === undefined) throw new Error('no castle');
    const plain = planSeal(state, 0, [castle], undefined, false, 1);
    if (plain === null) throw new Error('no seal');
    // A ghost on the middle of the plain wall's top side.
    const top = Math.min(...plain.tiles.map((i) => Math.floor(i / state.width)));
    const ghostTile = top * state.width + castle.x;
    expect(plain.tiles).toContain(ghostTile);
    state.ghosts = [{ tile: ghostTile, owner: 1, cost: 3, round: 1, delay: 30, struck: 0 }];

    const haunted = planSeal(state, 0, [castle], undefined, false, 1);
    if (haunted === null) throw new Error('no seal');
    const struck = new Set(
      [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].map(([dx, dy]) => ghostTile + (dy as number) * state.width + (dx as number)),
    );
    expect(haunted.tiles.filter((i) => struck.has(i)).length).toBeLessThan(
      plain.tiles.filter((i) => struck.has(i)).length,
    );
    // Its cost is the blocks it lays, the surcharge only choosing between walls.
    expect(haunted.cost).toBe(haunted.tiles.length);
  });
});
