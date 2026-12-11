import { BALANCED, defaultAiConfig, defaultRuleset } from '@bollfort/config';
import {
  Rng,
  applyEnclosure,
  craterOffsets,
  lullTargets,
  ringCandidates,
  stateFromAscii,
  withSpecials,
  type MatchState,
} from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Bot } from './bot.js';
import { weakestWall } from './tactics.js';

/** The bot's sealed ring on island 1, a rival's sealed ring on island 2 beside it. */
const BOARD = [
  `
  .............................
  .##########......##########..
  .#,,,,,,,,#......#,,,,,,,,#..
  .#,@@,,,,,#......#,,,@@,,,#..
  .#,@@,,,,,#......#,,,@@,,,#..
  .#,,,,,,,,#......#,,,,,,,,#..
  .#,,,,,,,,#......#,,,,,,,,#..
  .##########......##########..
  .............................
`,
  `
  .............................
  .1111111111......2222222222..
  .1111111111......2222222222..
  .1111111111......2222222222..
  .1111111111......2222222222..
  .1111111111......2222222222..
  .1111111111......2222222222..
  .1111111111......2222222222..
  .............................
`,
] as const;

function board(art: string = BOARD[0]): MatchState {
  const state = stateFromAscii(art, withSpecials(defaultRuleset), BOARD[1]);
  applyEnclosure(state);
  return state;
}

/** Level 10: every shot where it is aimed, none astray. */
const bot = (): Bot => new Bot(0, { level: 10, personality: BALANCED }, defaultAiConfig);

describe('a bot with a special tower', () => {
  function cannonPhase(owned: number): MatchState {
    const state = board();
    state.phase = 'cannon_place';
    state.phaseEndTick = 10_000;
    const player = state.players[0]!;
    player.startingCastleId = state.castles.find((c) => c.islandId === 1)!.id;
    player.special = 'bertha3';
    player.cannonsToPlace = 3;
    // Guns it already owns, standing on its rival's island out of the way.
    for (let k = 0; k < owned; k++) {
      state.cannons.push({
        id: 100 + k,
        owner: 0,
        kind: 'cannon',
        cost: 1,
        x: 0,
        y: 0,
        w: 2,
        h: 2,
        active: true,
        shotIds: [],
      });
    }
    return state;
  }

  it('buys it first in a cannon phase, inside the ground round its castle', () => {
    const state = cannonPhase(2);
    const action = bot().think(state, new Rng(1));
    expect(action).toMatchObject({ kind: 'place_cannon', special: true });
    if (action?.kind !== 'place_cannon') return;
    expect(state.territory[action.y * state.width + action.x]).toBe(1);
  });

  it('keeps its cannons when the tower would leave it too few guns', () => {
    // None owned: three cannons, or one tower — fewer than `minGuns`.
    const action = bot().think(cannonPhase(0), new Rng(1));
    expect(action?.kind).toBe('place_cannon');
    expect(action).not.toHaveProperty('special');
  });

  it('never asks for it at an opening placement', () => {
    const state = cannonPhase(2);
    state.players[0]!.openingPlacement = true;
    expect(bot().think(state, new Rng(1))).not.toHaveProperty('special');
  });
});

describe('a bot firing Big Bertha', () => {
  it('aims at the rival’s weakest wall, where the crater takes most of it', () => {
    // Its Bertha on its own island, ready; the rival's wall doubled along its west side.
    const state = board(`
      .............................
      .##########.....###########..
      .#,,,,,,,,#.....##,,,,,,,,#..
      .#,@@,,BB,#.....##,,,@@,,,#..
      .#,@@,,BB,#.....##,,,@@,,,#..
      .#,,,,,,,,#.....##,,,,,,,,#..
      .#,,,,,,,,#.....##,,,,,,,,#..
      .##########.....###########..
      .............................
    `);
    // The doubled side is island 2's too.
    for (let y = 1; y <= 7; y++) {
      const i = y * state.width + 16;
      state.islandId[i] = 2;
      state.owner[i] = 2;
    }
    applyEnclosure(state);
    const action = bot().think(state, new Rng(1));
    expect(action?.kind).toBe('fire');
    if (action?.kind !== 'fire') return;
    let walls = 0;
    for (const [dx, dy] of craterOffsets('plus5')) {
      const i = (action.y + dy) * state.width + action.x + dx;
      if (state.structure[i] === 1 && state.owner[i] === 2) walls++;
    }
    // The thin east side, not the doubled west, and a whole cross of it: three blocks.
    expect(action.x).toBeGreaterThan(18);
    expect(walls).toBe(3);
  });
});

describe('a bot firing a Ring of Fire', () => {
  it('aims beside the rival’s wall, where its ring holds as many walls as it burns', () => {
    const ruleset = withSpecials(defaultRuleset);
    const variant = {
      footprint: [2, 2] as [number, number],
      flightFactor: 1,
      radius: 2,
      burns: 3,
      fireTilesPerSecond: 12,
    };
    const rules = { ...ruleset, specials: { ...ruleset.specials, firering: { '3': variant } } };
    const state = stateFromAscii(
      `
      .............................
      .##########......##########..
      .#,,,,,,,,#......#,,,,,,,,#..
      .#,@@,,OO,#......#,,,@@,,,#..
      .#,@@,,OO,#......#,,,@@,,,#..
      .#,,,,,,,,#......#,,,,,,,,#..
      .#,,,,,,,,#......#,,,,,,,,#..
      .##########......##########..
      .............................
    `,
      rules,
      BOARD[1],
    );
    applyEnclosure(state);
    const action = bot().think(state, new Rng(1));
    expect(action?.kind).toBe('fire');
    if (action?.kind !== 'fire') return;
    const walls = ringCandidates(state, 0, 2, action.x, action.y).filter(
      ({ i }) => state.structure[i] === 1 && state.owner[i] === 2,
    );
    // Every burn it has a wall of the rival’s ring to take.
    expect(walls.length).toBeGreaterThanOrEqual(3);
  });
});

describe('a bot firing a Haunted Tower', () => {
  it('aims where its ghost takes the most wall, the weakest wall’s counting three', () => {
    const ruleset = withSpecials(defaultRuleset);
    const variant = {
      footprint: [2, 2] as [number, number],
      flightFactor: 1,
      shot: 'single' as const,
      strikes: ['cross' as const],
    };
    const rules = { ...ruleset, specials: { ...ruleset.specials, haunted: { '3': variant } } };
    // A block inside the rival's south-east corner at (25, 6), which makes (26, 6) its weakest
    // wall — and the block with the most wall round it: a ghost there takes four more.
    const state = stateFromAscii(
      `
      .............................
      .##########......##########..
      .#,,,,,,,,#......#,,,,,,,,#..
      .#,@@,,HH,#......#,,,@@,,,#..
      .#,@@,,HH,#......#,,,@@,,,#..
      .#,,,,,,,,#......#,,,,,,,,#..
      .#,,,,,,,,#......#,,,,,,,##..
      .##########......##########..
      .............................
    `,
      rules,
      BOARD[1],
    );
    applyEnclosure(state);
    expect(weakestWall(state, 1)).toEqual([6 * state.width + 26]);
    expect(bot().think(state, new Rng(1))).toMatchObject({ kind: 'fire', x: 26, y: 6 });

    // A `line` ghost the same: half of each neighbour, the weakest block still ahead.
    const line = { ...variant, strikes: ['line' as const] };
    state.ruleset = { ...rules, specials: { ...rules.specials, haunted: { '3': line } } };
    expect(bot().think(state, new Rng(1))).toMatchObject({ kind: 'fire', x: 26, y: 6 });
  });
});

describe('a bot firing a Ring of Fire with every castle open', () => {
  it('aims where its ring burns its fill, not at a wall as a gun would', () => {
    const ruleset = withSpecials(defaultRuleset);
    const variant = {
      footprint: [2, 2] as [number, number],
      flightFactor: 1,
      radius: 2,
      burns: 6,
      fireTilesPerSecond: 12,
    };
    const rules = { ...ruleset, specials: { ...ruleset.specials, firering: { '3': variant } } };
    // The rival's ring breached on its west side, so there is no weakest wall to aim at.
    const state = stateFromAscii(
      `
      .............................
      .##########......##########..
      .#,,,,,,,,#......#,,,,,,,,#..
      .#,@@,,OO,#......,,,,@@,,,#..
      .#,@@,,OO,#......#,,,@@,,,#..
      .#,,,,,,,,#......#,,,,,,,,#..
      .#,,,,,,,,#......#,,,,,,,,#..
      .##########......##########..
      .............................
    `,
      rules,
      BOARD[1],
    );
    applyEnclosure(state);
    const action = bot().think(state, new Rng(1));
    expect(action?.kind).toBe('fire');
    if (action?.kind !== 'fire') return;
    const walls = ringCandidates(state, 0, 2, action.x, action.y).filter(
      ({ i }) => state.structure[i] === 1 && state.owner[i] === 2,
    );
    // A ring round a corner of the rival's ring holds six of its walls or more.
    expect(walls.length).toBeGreaterThanOrEqual(6);
    expect(state.structure[action.y * state.width + action.x]).not.toBe(1);
  });
});

describe('a bot firing a Lullaby Tower', () => {
  // Its Lullaby Tower (cost 2) ready; in the rival's ring two cannons by the east wall, one above
  // the other.
  const ART = `
      .............................
      .##########......##########..
      .#,,,,,,,,#......#,,,,,**,#..
      .#,@@,,zz,#......#,,@@,**,#..
      .#,@@,,zz,#......#,,@@,,,,#..
      .#,,,,,,,,#......#,,,,,**,#..
      .#,,,,,,,,#......#,,,,,**,#..
      .##########......##########..
      .............................
    `;

  it('aims at the rival’s wall where its lullaby reaches anywhere', () => {
    const state = board(ART);
    const action = bot().think(state, new Rng(1));
    if (action?.kind !== 'fire') throw new Error('no shot');
    const i = action.y * state.width + action.x;
    expect(state.structure[i]).toBe(1);
    expect(state.owner[i]).toBe(2);
  });

  it('prefers a block reaching as many guns as it lulls, where it has a reach', () => {
    const state = board(ART);
    const variant = state.ruleset.specials.lullaby!['2']!;
    state.ruleset = {
      ...state.ruleset,
      specials: {
        ...state.ruleset.specials,
        lullaby: { ...state.ruleset.specials.lullaby!, '2': { ...variant, sleepRadius: 2.5 } },
      },
    };
    const action = bot().think(state, new Rng(1));
    if (action?.kind !== 'fire') throw new Error('no shot');
    const reach = lullTargets(state, 0, action.x, action.y, { ...variant, sleepRadius: 2.5 });
    expect(reach).toHaveLength(2);
  });
});
