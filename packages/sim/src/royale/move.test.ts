import {
  defaultRoyale,
  defaultRuleset,
  defaultTerrainConfig,
  type Ruleset,
} from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { applyAction, hashMatchState, step } from '../match.js';
import { legalCannonPlacements } from '../placement.js';
import { generateIsland } from '../terrain.js';
import { Structure, type MatchState } from '../types.js';
import { dealOrientations } from './battlefield.js';
import { buildBoard, carryOut, type BoardSeat } from './move.js';

/** A board's rules, as the coordinator makes them (`boardRuleset` in @bollfort/royale). */
const RULES: Ruleset = {
  ...defaultRuleset,
  players: { min: 1, max: 8 },
  elimination: { ...defaultRuleset.elimination, continues: 0 },
  scoring: { ...defaultRuleset.scoring, maxRounds: null },
  royale: true,
};
const SEED = 4;
const island = generateIsland(defaultTerrainConfig, SEED);
const orientations = dealOrientations(SEED, 3);

function seat(i: number, carry: BoardSeat['carry'] = null): BoardSeat {
  return {
    orientation: orientations[i] as BoardSeat['orientation'],
    carry,
    name: `p${i}`,
    isBot: true,
    special: null,
  };
}

function fresh(seats: readonly BoardSeat[]): MatchState {
  return buildBoard({
    seed: SEED,
    ruleset: RULES,
    terrainConfig: defaultTerrainConfig,
    royale: defaultRoyale,
    island,
    seats,
    tick: 0,
    round: 0,
    phase: 'intermission',
    pendingPhase: null,
    phaseEndTick: 0,
  });
}

/** Steps until the board stands before its first battle: castles and guns left to the clock. */
function toTheBattle(state: MatchState): void {
  for (let i = 0; i < 5000; i++) {
    if (state.phase === 'cannon_place') {
      // A gun of each player's placed by hand, so the carry has one to carry.
      for (const player of state.players) {
        const spot = legalCannonPlacements(state, player.id)[0];
        if (spot !== undefined && player.cannonsToPlace === 3) {
          applyAction(state, { kind: 'place_cannon', player: player.id, x: spot.x, y: spot.y });
        }
      }
    }
    if (state.phase === 'intermission' && state.pendingPhase === 'combat') return;
    step(state);
  }
  throw new Error('the board never reached its battle');
}

describe("a battle royale's board", () => {
  it('holds a player on their own island before the battle, and never ends the game', () => {
    const home = fresh([seat(0)]);
    toTheBattle(home);
    for (let i = 0; i < 3000; i++) step(home);
    expect(home.phase).toBe('intermission');
    expect(home.pendingPhase).toBe('combat');
    expect(home.players[0]?.eliminated).toBe(false);
    expect(home.winners).toEqual([]);
  });

  it('carries its players out and into another board whole', () => {
    const before = fresh([seat(0), seat(1), seat(2)]);
    toTheBattle(before);
    const carries = before.players.map((p) => carryOut(before, p.id));
    expect(carries.every((c) => c.cannons.length > 0)).toBe(true);
    expect(carries.every((c) => c.structure.includes(Structure.Wall))).toBe(true);

    // Into a board of the three in another order, at the same clock.
    const clock = {
      tick: before.tick,
      round: before.round,
      phase: before.phase,
      pendingPhase: before.pendingPhase,
      phaseEndTick: before.phaseEndTick,
    };
    const build = (order: number[], from: typeof carries): MatchState =>
      buildBoard({
        seed: SEED,
        ruleset: RULES,
        terrainConfig: defaultTerrainConfig,
        royale: defaultRoyale,
        island,
        seats: order.map((i) => seat(i, from[i] as BoardSeat['carry'])),
        ...clock,
      });
    const after = build([2, 0, 1], carries);
    [2, 0, 1].forEach((from, to) => expect(carryOut(after, to)).toEqual(carries[from]));

    // And back as it was: the same board but for its guns' numbering — a match numbers them as
    // they are placed, every player's in turn, a board as it lays each player's down.
    const back = build(
      [0, 1, 2],
      [1, 2, 0].map((seatOnAfter) => carryOut(after, seatOnAfter)),
    );
    expect(hashMatchState(renumbered(back))).toBe(hashMatchState(renumbered(before)));
    // Built from a board the move made, it is that board hash for hash.
    expect(
      hashMatchState(
        build(
          [0, 1, 2],
          [0, 1, 2].map((i) => carryOut(back, i)),
        ),
      ),
    ).toBe(hashMatchState(back));
  });
});

/** A board's guns numbered by owner and place, so two numberings of one board compare alike. */
function renumbered(state: MatchState): MatchState {
  const cannons = [...state.cannons]
    .sort((a, b) => a.owner - b.owner || a.y - b.y || a.x - b.x)
    .map((c, id) => ({ ...c, id }));
  return { ...state, cannons };
}

describe("a battle royale's own board held for the standings (BATTLE_ROYALE §9.3)", () => {
  const HOLD: Ruleset = { ...RULES, royaleHold: true };
  const intermission = Math.ceil(
    ((HOLD.phases.endOfPhasePauseMs + HOLD.phases.transitionBannerMs) * HOLD.tickRateHz) / 1000,
  );

  /** A player's own board after a battle, as the coordinator lays it, stepped to its resolution. */
  function resolved(ruleset: Ruleset): MatchState {
    const before = fresh([seat(0)]);
    toTheBattle(before);
    const home = buildBoard({
      seed: SEED,
      ruleset,
      terrainConfig: defaultTerrainConfig,
      royale: defaultRoyale,
      island,
      seats: [seat(0, carryOut(before, 0))],
      tick: before.tick,
      round: 1,
      phase: 'intermission',
      pendingPhase: 'build',
      phaseEndTick: before.tick + 30,
    });
    for (let i = 0; i < 5000; i++) {
      step(home);
      if (home.phase === 'intermission' && home.pendingPhase !== 'build') return home;
    }
    throw new Error('the board never resolved its build phase');
  }

  it('holds after its resolution, no banner begun, until released', () => {
    const home = resolved(HOLD);
    expect(home.pendingPhase).toBe('cannon_place');
    expect(home.royaleHeld).toBe(true);
    for (let i = 0; i < 1000; i++) step(home);
    expect(home.phase).toBe('intermission');
    expect(home.royaleHeld).toBe(true);
    // Its end a whole intermission ahead: the banner, its last seconds, never begins.
    expect(home.phaseEndTick - home.tick).toBe(intermission);

    // Released for a tick gone, refused; for one to come, the intermission ends there.
    expect(applyAction(home, { kind: 'royale_release', player: 0, phaseEndTick: home.tick })).toBe(
      'wrong_phase',
    );
    const held = hashMatchState(home);
    const end = home.tick + 200;
    expect(applyAction(home, { kind: 'royale_release', player: 0, phaseEndTick: end })).toBeNull();
    expect(home.royaleHeld).toBe(false);
    expect(home.phaseEndTick).toBe(end);
    expect(hashMatchState(home)).not.toBe(held);
    // Once only.
    expect(applyAction(home, { kind: 'royale_release', player: 0, phaseEndTick: end })).toBe(
      'not_held',
    );
    while (home.phase === 'intermission') step(home);
    expect(home.phase).toBe('cannon_place');
    expect(home.tick).toBe(end);
  });

  it('holds nothing without the rule, and a release means nothing there', () => {
    const home = resolved(RULES);
    expect(home.royaleHeld).toBe(false);
    expect(
      applyAction(home, { kind: 'royale_release', player: 0, phaseEndTick: home.tick + 9 }),
    ).toBe('not_held');
    while (home.phase === 'intermission') step(home);
    expect(home.phase).toBe('cannon_place');
  });
});
