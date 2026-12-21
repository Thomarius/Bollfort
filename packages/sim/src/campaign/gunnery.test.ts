import { describe, expect, it } from 'vitest';
import type { CampaignLevelRules, Ruleset } from '@bollfort/config';

import { fire, resolveImpacts } from '../shots.js';
import { inFlight } from '../subwoofer.js';
import { campaignLevelRuleset, stateFromAscii } from '../testing.js';
import { Structure, type MatchState } from '../types.js';
import { fireFleet, fleetTarget, landFleetShots, openFire, shipStruck } from './gunnery.js';
import type { CampaignState, Ship } from './state.js';

function rules(change: (c: CampaignLevelRules) => CampaignLevelRules = (c) => c): Ruleset {
  const ruleset = campaignLevelRuleset();
  return { ...ruleset, campaign: change(ruleset.campaign as CampaignLevelRules) };
}

function fleet(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

function xy(state: MatchState, i: number | null): [number, number] | null {
  return i === null ? null : [i % state.width, Math.floor(i / state.width)];
}

// A ring round a castle, a gun inside it, and the sea to the west with ships in it.
const BOARD = `
  ..........,,,,,,,,,
  SS........,######,,
  SS........,#,,,,#,,
  ..........,#,@@,#,,
  ..SS......,#,@@,#,,
  ..SS......,#**,,#,,
  ..........,#**,,#,,
  ..........,######,,
  ..........,,,,,,,,,
`;

describe("the fleet's guns", () => {
  it('aims at the middle of a run, beside what it guards, away from what it struck', () => {
    const state = stateFromAscii(BOARD, rules());
    // Every tile of the ring has two wall neighbours; those beside the gun score its 5 more,
    // the first of them in columns left to right, each top to bottom.
    expect(xy(state, fleetTarget(state))).toEqual([11, 5]);
    // The last aimed at are skipped: the next beside the gun is below it.
    fleet(state).aimed = [5 * state.width + 11, 6 * state.width + 11];
    expect(xy(state, fleetTarget(state))).toEqual([12, 7]);
    // A tile struck this battle takes 12 off each of its neighbours: the fire spreads.
    fleet(state).aimed = [];
    fleet(state).struck = [4 * state.width + 11];
    expect(xy(state, fleetTarget(state))).toEqual([11, 6]);
    // No wall left: nothing to aim at.
    state.structure.fill(Structure.Empty);
    expect(fleetTarget(state)).toBeNull();
  });

  it('hands a target to one ship at a time, in turn, which fires at once and hits exactly', () => {
    const state = stateFromAscii(BOARD, rules());
    state.phaseEndTick = 300;
    openFire(state);
    // 733 ms is 22 ticks.
    expect(fleet(state).nextFireTick).toBe(22);
    for (let t = 1; t <= 22; t++) {
      state.tick = t;
      fireFleet(state);
    }
    expect(fleet(state).shots).toHaveLength(1);
    const shot = fleet(state).shots[0];
    expect(shot).toMatchObject({ shipId: 0, toX: 11, toY: 5, launchTick: 22 });
    // From the ship's middle, in 1/256 of a tile.
    expect([shot?.fromX, shot?.fromY]).toEqual([256, 2 * 256]);
    // The next turn goes to the other ship, the first having its shot in the air.
    state.tick = 44;
    fireFleet(state);
    expect(fleet(state).shots.map((s) => s.shipId)).toEqual([0, 1]);
    expect(inFlight(state)).toBe(true);

    // It lands where it was aimed and clears the wall; the ship may fire again.
    state.tick = shot?.impactTick as number;
    landFleetShots(state);
    expect(state.structure[5 * state.width + 11]).toBe(Structure.Empty);
    expect(fleet(state).struck).toEqual([5 * state.width + 11]);
    expect(fleet(state).ships[0]?.shotId).toBeNull();
    expect(state.events.map((e) => e.kind)).toEqual(['fleet_fired', 'fleet_fired', 'fleet_landed']);
  });

  it('aims at a Fortified Tower as at wall, and its shot there clears nothing', () => {
    // The ring's west side beside the gun is the tower's stone.
    const state = stateFromAscii(
      `
  ..........,,,,,,,,,
  SS........,######,,
  SS........,#,,,,#,,
  ..........,#,@@,#,,
  ..SS......,#,@@,#,,
  ..SS......,K**,,#,,
  ..........,K**,,#,,
  ..........,######,,
  ..........,,,,,,,,,
`,
      rules(),
    );
    expect(xy(state, fleetTarget(state))).toEqual([11, 5]);
    state.phaseEndTick = 300;
    openFire(state);
    for (let t = 1; t <= 22; t++) {
      state.tick = t;
      fireFleet(state);
    }
    const shot = fleet(state).shots[0];
    state.tick = shot?.impactTick as number;
    landFleetShots(state);
    expect(state.structure[5 * state.width + 11]).toBe(Structure.Stone);
    expect(state.events.find((e) => e.kind === 'fleet_landed')).toMatchObject({ destroyed: null });
    // Struck for this battle: passed by from now on, even once the last aimed at are forgotten.
    expect(fleet(state).struck).toEqual([5 * state.width + 11]);
    fleet(state).aimed = [];
    expect(xy(state, fleetTarget(state))).not.toEqual([11, 5]);
    // Without the rule, it may be aimed at again as soon as it is no longer among the last.
    const rules0 = state.ruleset.campaign as CampaignLevelRules;
    state.ruleset = {
      ...state.ruleset,
      campaign: {
        ...rules0,
        fleet: { ...rules0.fleet, aim: { ...rules0.fleet.aim, stoneOncePerBattle: false } },
      },
    };
    expect(xy(state, fleetTarget(state))).toEqual([11, 5]);
  });

  it('lets the distance from the ship firing play a role, so each fires at the wall near it', () => {
    // Two rings alike, a ship off each: by score alone the tie goes to the left one, by scan order.
    const board = `
      SS..........................SS
      SS..........................SS
      ..,######,,,,,,,,,,,,,######,..
      ..,#,,,,#,,,,,,,,,,,,,#,,,,#,..
      ..,#,@@,#,,,,,,,,,,,,,#,@@,#,..
      ..,#,@@,#,,,,,,,,,,,,,#,@@,#,..
      ..,#,,,,#,,,,,,,,,,,,,#,,,,#,..
      ..,######,,,,,,,,,,,,,######,..
      ..............................
    `;
    const withTile = (perTile: number): Ruleset =>
      rules((c) => ({ ...c, fleet: { ...c.fleet, aim: { ...c.fleet.aim, perTile } } }));
    const left = stateFromAscii(board, withTile(0));
    const east = { x: 29 * 256, y: 1 * 256 };
    // Without it, the left ring whichever ship fires.
    expect(xy(left, fleetTarget(left, east))![0]).toBeLessThan(10);
    const near = stateFromAscii(board, withTile(0.5));
    expect(xy(near, fleetTarget(near, east))![0]).toBeGreaterThan(20);
    expect(xy(near, fleetTarget(near, { x: 1 * 256, y: 1 * 256 }))![0]).toBeLessThan(10);
  });

  it('moves on to a castle hit less this battle, not round one castle’s ring', () => {
    const board = `
      ..............................
      ..,######,,,,,,,,,,,,,######,..
      ..,#,,,,#,,,,,,,,,,,,,#,,,,#,..
      ..,#,@@,#,,,,,,,,,,,,,#,@@,#,..
      ..,#,@@,#,,,,,,,,,,,,,#,@@,#,..
      ..,#,,,,#,,,,,,,,,,,,,#,,,,#,..
      ..,######,,,,,,,,,,,,,######,..
      ..............................
    `;
    const state = stateFromAscii(
      board,
      rules((c) => ({
        ...c,
        fleet: { ...c.fleet, aim: { ...c.fleet.aim, perTile: 0, perCastleHit: 2 } },
      })),
    );
    expect(xy(state, fleetTarget(state))![0]).toBeLessThan(10);
    // One hit on the left ring's far corner, its neighbours untouched: the right ring's turn.
    fleet(state).struck = [6 * state.width + 8];
    expect(xy(state, fleetTarget(state))![0]).toBeGreaterThan(20);
  });

  it('holds its fire outside a battle', () => {
    const state = stateFromAscii(BOARD, rules());
    state.phase = 'build';
    state.tick = 100;
    fireFleet(state);
    expect(fleet(state).shots).toHaveLength(0);
  });

  it('is hit by a shot landing within half a tile of it, at the lowest id', () => {
    const state = stateFromAscii(BOARD, rules());
    // The first ship stands on (0..1, 1..2): the tiles under it are hit, not those beside them.
    expect(shipStruck(state, 1, 2)?.id).toBe(0);
    expect(shipStruck(state, 2, 2)).toBeNull();
    // Sailing east, a quarter of the way into its next tile: the tile it is entering is hit.
    fleet(state).ships = fleet(state).ships.map((s) =>
      s.id === 0 ? { ...s, run: { dx: 1, dy: 0, tiles: 3, startTick: 0, ticksPerTile: 64 } } : s,
    );
    state.tick = 16;
    expect(shipStruck(state, 2, 2)?.id).toBe(0);
    expect(shipStruck(state, 3, 2)).toBeNull();
  });

  it('takes its hits, sinks at its count, and scores them for its sinker', () => {
    const state = stateFromAscii(
      BOARD,
      rules((c) => ({ ...c, scoring: { ...c.scoring, multiplier: 1.5 } })),
    );
    const shootAt = (x: number, y: number): void => {
      const result = fire(state, 0, x, y);
      expect('shot' in result).toBe(true);
      if ('shot' in result) state.tick = result.shot.impactTick;
      resolveImpacts(state);
    };
    // A raider takes two hits: 10 points each, 20 more for sinking it, all half again on Veteran.
    shootAt(2, 4);
    expect(fleet(state).ships.find((s) => s.id === 1)?.hits).toBe(1);
    expect(state.players[0]?.score).toBe(15);
    shootAt(3, 5);
    expect(fleet(state).ships.map((s: Ship) => s.id)).toEqual([0]);
    expect(state.players[0]?.score).toBe(15 + 15 + 30);
    const sunk = state.events.find((e) => e.kind === 'ship_sunk');
    expect(sunk).toMatchObject({ player: 0, points: 45, x: 2 * 256, y: 4 * 256 });
  });

  it("counts the first hit on a ship for more with its shooter's upgrade", () => {
    const state = stateFromAscii(
      BOARD,
      rules((c) => ({
        ...c,
        upgrades: [
          {
            taken: ['firstHit'],
            shotSpeed: 1,
            firstHitExtra: 1,
            openingCannons: 0,
            roundCannons: 0,
            tower: null,
            towerDiscount: 0,
            seaMines: null,
            seaMinesMax: 30,
            icebreaker: false,
            weakHulls: 0,
            gruntCull: 0,
            masonry: 0,
            lookouts: 0,
            chisel: 0,
          },
        ],
      })),
    );
    // A raider takes two hits: the first counts two, and sinks it at once.
    const result = fire(state, 0, 2, 4);
    if (!('shot' in result)) throw new Error('no shot');
    state.tick = result.shot.impactTick;
    resolveImpacts(state);
    expect(fleet(state).ships.map((s: Ship) => s.id)).toEqual([0]);
    expect(state.events.find((e) => e.kind === 'ship_hit')).toMatchObject({ hits: 2, sunk: true });
  });

  it("lets a campaign's guns fire anywhere, and never at the team's own wall", () => {
    const state = stateFromAscii(BOARD, rules());
    // The team's own wall and the open sea: versus play would refuse the first.
    const own = fire(state, 0, 16, 3);
    expect('shot' in own).toBe(true);
    if ('shot' in own) state.tick = own.shot.impactTick;
    resolveImpacts(state);
    expect(state.structure[3 * state.width + 16]).toBe(Structure.Wall);
    expect('shot' in fire(state, 0, 6, 8)).toBe(true);
  });
});
