import { BALANCED, defaultAiConfig, defaultRuleset, type AiConfig } from '@bollfort/config';
import {
  Rng,
  applyAction,
  applyEnclosure,
  stateFromAscii,
  type Action,
  type MatchState,
} from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Bot } from './bot.js';
import { PlanningSlots } from './planning.js';

/**
 * A ring two tiles deep along the coast: land beyond its west, north and south walls, the sea
 * beyond its east wall, an opponent's castle across the water. Every spot inside touches a wall;
 * only the last, x 21, touches the coastal one, where a hole a shot leaves could never be filled.
 */
const RING = `
  ....................................
  .,,,,,,,,,,,,,,,,,,,,,,,,...........
  .,######################............
  .,#@@,,,,,,,,,,,,,,,,,,#.......@@...
  .,#@@,,,,,,,,,,,,,,,,,,#.......@@...
  .,######################............
  .,,,,,,,,,,,,,,,,,,,,,,,,...........
  ....................................
`;
const RING_ISLANDS = `
  ....................................
  ....................................
  ....................................
  ...............................22...
  ...............................22...
  ....................................
  ....................................
  ....................................
`;

/** Guns along the ring from x 5, each 2 wide, as many as asked: eight leave only the coast. */
function ring(guns: number): MatchState {
  const state = stateFromAscii(RING, defaultRuleset, RING_ISLANDS);
  applyEnclosure(state);
  state.phase = 'cannon_place';
  const player = state.players[0]!;
  player.startingCastleId = 0;
  player.cannonsToPlace = guns;
  for (let k = 0; k < guns; k++) {
    expect(applyAction(state, { kind: 'place_cannon', player: 0, x: 5 + 2 * k, y: 3 })).toBeNull();
  }
  applyEnclosure(state);
  state.phase = 'cannon_place';
  player.cannonsToPlace = 2;
  return state;
}

/**
 * An open yard, nine tiles by eight: a 2 × 2 in its middle stands four clear of every wall; any
 * nearer the east wall, toward the opponent, stands closer to it.
 */
const YARD = `
  ..................................
  .###########......................
  .#@@,,,,,,,#......................
  .#@@,,,,,,,#......................
  .#,,,,,,,,,#......................
  .#,,,,,,,,,#.................@@...
  .#,,,,,,,,,#.................@@...
  .#,,,,,,,,,#......................
  .#,,,,,,,,,#......................
  .#,,,,,,,,,#......................
  .###########......................
  ..................................
`;
const YARD_ISLANDS = `
  ..................................
  ..................................
  ..................................
  ..................................
  ..................................
  .............................22...
  .............................22...
  ..................................
  ..................................
  ..................................
  ..................................
  ..................................
`;

function yard(): MatchState {
  const state = stateFromAscii(YARD, defaultRuleset, YARD_ISLANDS);
  applyEnclosure(state);
  state.phase = 'cannon_place';
  const player = state.players[0]!;
  player.startingCastleId = 0;
  player.cannonsToPlace = 1;
  expect(applyAction(state, { kind: 'place_cannon', player: 0, x: 2, y: 8 })).toBeNull();
  applyEnclosure(state);
  state.phase = 'cannon_place';
  player.cannonsToPlace = 2;
  return state;
}

function think(state: MatchState, level: number, ai: AiConfig = defaultAiConfig): Action | null {
  const bot = new Bot(0, { level, personality: BALANCED }, ai, new PlanningSlots(), {
    plansAhead: false,
  });
  return bot.think(state, new Rng(1));
}

/** The skill with a saturation any one gun reaches, so a yard of one gun can be saturated. */
const saturatedAtOne: AiConfig = {
  ...defaultAiConfig,
  cannonSkip: { ...defaultAiConfig.cannonSkip, minGuns: 1, saturation: 0.01 },
};

describe('giving up the cannons left', () => {
  it('skips rather than stand a gun against its coastal wall, once it has eight firing', () => {
    const state = ring(8);
    expect(think(state, 5)).toEqual({ kind: 'skip_cannons', player: 0 });
  });

  it('still places there below its minimum of guns: it needs the firepower', () => {
    const nine: AiConfig = {
      ...defaultAiConfig,
      cannonSkip: { ...defaultAiConfig.cannonSkip, minGuns: 9 },
    };
    expect(think(ring(8), 5, nine)).toEqual({ kind: 'place_cannon', player: 0, x: 21, y: 3 });
  });

  it('is a skill from Level 5: Level 4 places as before', () => {
    expect(think(ring(8), 4)?.kind).toBe('place_cannon');
  });

  it('never skips under rules without skipping, nor at an opening', () => {
    const off = ring(8);
    off.ruleset = { ...off.ruleset, cannons: { ...off.ruleset.cannons, skipAfterMisses: null } };
    expect(think(off, 8)?.kind).toBe('place_cannon');
    const opening = ring(8);
    opening.players[0]!.openingPlacement = true;
    expect(think(opening, 8)?.kind).toBe('place_cannon');
  });

  it('saturated, sites for clearance and places where it is three tiles from wall and water', () => {
    const action = think(yard(), 5, saturatedAtOne);
    // The yard's middle, four tiles clear, the nearer of its two such spots to the opponent,
    // rather than against the east wall.
    expect(action).toEqual({ kind: 'place_cannon', player: 0, x: 6, y: 5 });
    // Not saturated, the same bot goes toward the opponent as ever.
    const ranged = think(yard(), 5);
    expect(ranged?.kind).toBe('place_cannon');
    expect((ranged as { x: number }).x).toBeGreaterThan(5);
  });

  it('saturated with no such spot, skips', () => {
    // Nothing in the yard stands five clear.
    const strict: AiConfig = {
      ...saturatedAtOne,
      cannonSkip: { ...saturatedAtOne.cannonSkip, safeClearance: 5 },
    };
    expect(think(yard(), 5, strict)).toEqual({ kind: 'skip_cannons', player: 0 });
  });

  it('the match takes the skip and the cannons left are gone', () => {
    const state = ring(8);
    const action = think(state, 5);
    expect(action).not.toBeNull();
    expect(applyAction(state, action!)).toBeNull();
    expect(state.players[0]!.cannonsToPlace).toBe(0);
    // Told for the statistics' `cannonsSkipped`.
    expect(state.events.filter((e) => e.kind === 'cannons_skipped')).toEqual([
      { kind: 'cannons_skipped', tick: state.tick, player: 0, count: 2 },
    ]);
  });
});
