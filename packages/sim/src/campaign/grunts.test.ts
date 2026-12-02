import { describe, expect, it } from 'vitest';
import type { CampaignLevelRules, Ruleset } from '@bollfort/config';

import { canPlaceCannon, cellsRefusal } from '../placement.js';
import { fire, resolveImpacts } from '../shots.js';
import { campaignLevelRuleset, stateFromAscii } from '../testing.js';
import { Structure, type MatchState, type PlayerState } from '../types.js';
import { applyEnclosure } from '../enclosure.js';
import {
  advanceGrunts,
  clearRing,
  clearWalledIn,
  gruntAllowance,
  openGruntsBattle,
  openGruntsBuild,
} from './grunts.js';
import { copyCampaign, type CampaignState, type Grunt } from './state.js';

function rules(change: (c: CampaignLevelRules) => CampaignLevelRules = (c) => c): Ruleset {
  const ruleset = campaignLevelRuleset();
  return { ...ruleset, campaign: change(ruleset.campaign as CampaignLevelRules) };
}

function fleet(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

function grunts(state: MatchState): [number, number, number][] {
  return fleet(state).grunts.map((g: Grunt) => [g.x, g.y, g.facing]);
}

/** Runs the grunts' part of each tick for `n` ticks. */
function run(state: MatchState, n: number): void {
  for (let t = 0; t < n; t++) {
    state.tick++;
    advanceGrunts(state);
  }
}

function building(state: MatchState): MatchState {
  state.phase = 'build';
  state.phaseEndTick = 10_000;
  return state;
}

// The step is 1600 ms: 48 ticks.
const STEP = 48;

describe('the grunts', () => {
  it('come ashore from a transport at the coast, one at a time, while the allowance lasts', () => {
    const state = building(
      stateFromAscii(
        `
        ............
        .SS.........
        .SS.........
        ,,,,,,,,,,,,
        ,,,,,,,,,@@,
        ,,,,,,,,,@@,
        `,
        rules(),
      ),
    );
    fleet(state).ships = fleet(state).ships.map((s) => ({ ...s, kind: 'transport' }));
    openGruntsBuild(state, 0);
    expect(fleet(state).gruntsLeft).toBe(5);
    fleet(state).gruntsLeft = 2;
    run(state, 1);
    // The first free tile round it, clockwise from above its top left: the shore at its far
    // corner, facing away from it.
    expect(grunts(state)).toEqual([[3, 3, 1]]);
    // 1866 ms later (56 ticks), the next, beside the first.
    run(state, 55);
    expect(grunts(state)).toHaveLength(1);
    run(state, 1);
    // The first has walked on towards the castle meanwhile, so the next lands where it did.
    expect(grunts(state).map(([x, y]) => [x, y])).toEqual([
      [4, 3],
      [3, 3],
    ]);
    // The allowance spent, no more come.
    run(state, 200);
    expect(fleet(state).gruntsLeft).toBe(0);
    expect(fleet(state).grunts.length).toBeGreaterThanOrEqual(2);
    expect(state.events.filter((e) => e.kind === 'grunt_landed')).toHaveLength(2);
    // Each names the transport that put it ashore (Return to sender, STEAM_ACHIEVEMENTS §4.3).
    const landed = state.events.flatMap((e) => (e.kind === 'grunt_landed' ? [e.from] : []));
    expect(landed.every((from) => from === fleet(state).ships[0]?.id)).toBe(true);
  });

  it('walk towards the nearest castle and stop facing it', () => {
    const state = building(
      stateFromAscii(
        `
        ,,,,,,,,,,
        ,m,,,,,@@,
        ,,,,,,,@@,
        ,,,,,,,,,,
        `,
        rules(),
      ),
    );
    run(state, STEP * 4);
    // East along its row, a tile a step: four steps, then the castle ahead stops it.
    expect(grunts(state)).toEqual([[5, 1, 1]]);
    run(state, STEP * 3);
    expect(grunts(state)).toEqual([[6, 1, 1]]);
  });

  it('slide along a wall, the counter-clockwise way first, and never back', () => {
    const state = building(
      stateFromAscii(
        `
        ,,,,,,,,,,
        ,,,#,,,,,,
        ,m,#,,,@@,
        ,,,#,,,@@,
        ,,,,,,,,,,
        `,
        rules(),
      ),
    );
    run(state, STEP);
    expect(grunts(state)).toEqual([[2, 2, 1]]);
    // The wall ahead: a quarter turn counter-clockwise, north, along it.
    run(state, STEP);
    expect(grunts(state)).toEqual([[2, 1, 0]]);
    // Hemmed in by the wall, the edge and nothing behind it: it faces the castle and waits.
    const boxed = building(
      stateFromAscii(
        `
        ###,,,,,
        #m#,,@@,
        ###,,@@,
        `,
        rules(),
      ),
    );
    run(boxed, STEP * 2);
    expect(grunts(boxed)).toEqual([[1, 1, 1]]);
  });

  it('strike the wall they face once in a battle, at a moment drawn for each', () => {
    const state = stateFromAscii(
      `
      ,,,,,,,,,
      ,m#,,@@,,
      ,,#,,@@,,
      `,
      rules(),
    );
    fleet(state).grunts = fleet(state).grunts.map((g) => ({ ...g, facing: 1 }));
    const wall = 1 * state.width + 2;
    // Between phases nothing moves or smashes.
    state.phase = 'cannon_place';
    run(state, 300);
    expect(state.structure[wall]).toBe(Structure.Wall);
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    const opened = state.tick;
    openGruntsBattle(state);
    const due = fleet(state).grunts[0]?.nextActTick as number;
    // Within the window, 500 to 9500 ms of the battle: 15 to 285 ticks.
    expect(due - opened).toBeGreaterThanOrEqual(15);
    expect(due - opened).toBeLessThanOrEqual(285);
    run(state, due - opened - 1);
    expect(state.structure[wall]).toBe(Structure.Wall);
    run(state, 1);
    expect(state.structure[wall]).toBe(Structure.Empty);
    expect(fleet(state).struck).toEqual([wall]);
    expect(state.events).toContainEqual({
      kind: 'wall_smashed',
      tick: state.tick,
      gruntId: 0,
      tile: wall,
    });
    // Never twice: the wall raised again stands to the battle's end.
    state.structure[wall] = Structure.Wall;
    state.owner[wall] = 1;
    run(state, state.phaseEndTick - state.tick);
    expect(state.structure[wall]).toBe(Structure.Wall);
  });

  it('strike one by one, each grunt at its own moment', () => {
    const state = stateFromAscii(',,,,,,,,\n,mmmmmm,\n,,,,,,,,', rules());
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openGruntsBattle(state);
    const due = new Set(fleet(state).grunts.map((g) => g.nextActTick));
    expect(due.size).toBeGreaterThan(1);
  });

  it('bring more beside them from the allowance', () => {
    const state = building(stateFromAscii(',,,,,\n,,m,,\n,,,,,', rules()));
    openGruntsBuild(state, 7);
    // The table's last entry from the eighth round on.
    expect(fleet(state).gruntsLeft).toBe(13);
    run(state, 351);
    expect(fleet(state).grunts).toHaveLength(1);
    run(state, 1);
    expect(fleet(state).grunts).toHaveLength(2);
    expect(fleet(state).gruntsLeft).toBe(12);
  });

  it('block pieces and guns where they stand', () => {
    const state = stateFromAscii(
      `
      ##########
      #,,,,,,,,#
      #,m,,,,,,#
      #,,,@@,,,#
      #,,,@@,,,#
      ##########
      `,
      rules(),
    );
    const player = state.players[0] as PlayerState;
    expect(cellsRefusal(state, player, [[0, 0]], 2, 2)).toBe('grunt');
    expect(cellsRefusal(state, player, [[0, 0]], 3, 2)).toBeNull();
    state.phase = 'cannon_place';
    player.cannonsToPlace = 1;
    state.territory.fill(player.islandId);
    expect(canPlaceCannon(state, 0, 1, 1)).toBe('grunt');
    expect(canPlaceCannon(state, 0, 6, 1)).toBeNull();
  });

  it('die where a shot lands, for points', () => {
    const state = stateFromAscii(
      `
      ,,,,,,,,,,,
      ,**,,,,,m,,
      ,**,,,,,,,,
      `,
      rules(),
    );
    const result = fire(state, 0, 8, 1);
    if ('shot' in result) state.tick = result.shot.impactTick;
    resolveImpacts(state);
    expect(fleet(state).grunts).toHaveLength(0);
    expect(state.players[0]?.score).toBe(10);
  });

  it('are cleared from a ring about to be raised', () => {
    const state = stateFromAscii(',m,,,,m\n,,,,,,,', rules());
    clearRing(state, 0, 0, 3, 1);
    expect(grunts(state)).toEqual([[6, 0, 0]]);
  });

  it('come more for more players, by the factor', () => {
    const state = stateFromAscii(
      ',,,',
      rules((c) => ({ ...c, grunts: { ...c.grunts, factor: 1.5 } })),
    );
    expect([0, 3, 20].map((r) => gruntAllowance(state, r))).toEqual([8, 12, 20]);
  });

  it("are a copy's own when the match is copied to be stepped ahead", () => {
    // A bot's rollout plays build phases out ahead: sharing the campaign, it landed and walked
    // grunts in the match itself.
    const state = building(stateFromAscii(',,,,,\n,,m,,\n,,,,,', rules()));
    const ahead: MatchState = { ...state, campaign: copyCampaign(fleet(state)) };
    fleet(ahead).gruntsLeft = 3;
    run(ahead, 400);
    expect(fleet(ahead).grunts.length).toBeGreaterThan(1);
    expect(grunts(state)).toEqual([[2, 1, 0]]);
    expect(fleet(state).gruntsLeft).toBe(0);
  });

  it('are cleared when a wall closes round them, pockets too, for the builder', () => {
    const state = stateFromAscii(
      `
      ,,,,,,,,,,,,,,,,
      ,######,,####,m,
      ,#,,,,#,,#,,#,,,
      ,#,@@m#,,#m,#,,,
      ,#,@@,#,,####,,,
      ,######,,,,,,,,,
      `,
      rules(),
    );
    // The castle is the player's: a castle nobody chose is nobody's (CAMPAIGN §6.1).
    (state.players[0] as PlayerState).startingCastleId = 0;
    applyEnclosure(state);
    clearWalledIn(state, 0);
    // The one by the castle and the one in the pocket beside it; the one outside stands.
    expect(grunts(state)).toEqual([[14, 1, 0]]);
    expect(state.players[0]?.score).toBe(20);
    expect(state.events.filter((e) => e.kind === 'grunt_killed')).toEqual([
      {
        kind: 'grunt_killed',
        tick: 0,
        gruntId: 1,
        x: 5,
        y: 3,
        player: 0,
        points: 10,
        how: 'walled',
        by: { kind: 'piece', id: -1 },
      },
      {
        kind: 'grunt_killed',
        tick: 0,
        gruntId: 2,
        x: 10,
        y: 3,
        player: 0,
        points: 10,
        how: 'walled',
        by: { kind: 'piece', id: -1 },
      },
    ]);
  });

  it('keep facing the way they last walked as a battle opens', () => {
    // It slid along the wall and faces north, along it: it strikes nothing.
    const state = stateFromAscii(
      `
      ,,,,,,,,,,
      ,,,#######
      ,,m#,,,,,,
      ,,,#,@@,,,
      ,,,#,@@,,,
      `,
      rules(),
    );
    fleet(state).grunts = fleet(state).grunts.map((g) => ({ ...g, facing: 0 }));
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openGruntsBattle(state);
    expect(grunts(state)).toEqual([[2, 2, 0]]);
    run(state, 300);
    expect(state.structure[2 * state.width + 3]).toBe(Structure.Wall);
  });

  it('take a castle nobody held: gone from the map, its ground plain land', () => {
    const state = stateFromAscii(
      `
      ,,,,,,,,
      ,,m@@,,,
      ,,,@@,,,
      ,,,,,,,,
      `,
      rules(),
    );
    fleet(state).grunts = fleet(state).grunts.map((g) => ({ ...g, facing: 1 }));
    const castle = { ...(state.castles[0] as (typeof state.castles)[number]) };
    expect(castle.enclosed).toBe(false);
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openGruntsBattle(state);
    run(state, 300);
    expect(state.castles).toEqual([]);
    for (const i of [1 * state.width + 3, 1 * state.width + 4, 2 * state.width + 3]) {
      expect(state.structure[i]).toBe(Structure.Empty);
    }
    expect(fleet(state).castlesTaken).toBe(1);
    expect(state.events.filter((e) => e.kind === 'castle_taken')).toEqual([
      expect.objectContaining({ kind: 'castle_taken', gruntId: 0, castle }),
    ]);
  });

  it('leave a castle held at the resolution before the battle standing', () => {
    const state = stateFromAscii(',,,,,,,,\n,,m@@,,,\n,,,@@,,,\n,,,,,,,,', rules());
    fleet(state).grunts = fleet(state).grunts.map((g) => ({ ...g, facing: 1 }));
    (state.castles[0] as (typeof state.castles)[number]).enclosed = true;
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openGruntsBattle(state);
    run(state, 300);
    expect(state.castles).toHaveLength(1);
    expect(fleet(state).castlesTaken).toBe(0);
  });

  it('make for the next castle once the nearest is taken', () => {
    const state = stateFromAscii(
      `
      ,,,,,,,,,,,,,,
      ,,m@@,,,,,,@@,
      ,,,@@,,,,,,@@,
      ,,,,,,,,,,,,,,
      `,
      rules(),
    );
    fleet(state).grunts = fleet(state).grunts.map((g) => ({ ...g, facing: 1 }));
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openGruntsBattle(state);
    run(state, 300);
    expect(state.castles).toHaveLength(1);
    building(state);
    openGruntsBuild(state, 0);
    run(state, STEP);
    // Off towards the far castle: east, over the ground the first one stood on.
    expect(grunts(state)).toEqual([[3, 1, 1]]);
  });

  it("clear a ring's square of walls and ice as well as grunts", () => {
    const state = stateFromAscii(',##,,m\n,#m,,,\n,,,,,,', rules());
    state.frozen = [
      { tile: 2 * state.width + 1, share: 1, throughOvertime: true, thawTick: 0, buildsLeft: 2 },
      { tile: 2 * state.width + 5, share: 1, throughOvertime: true, thawTick: 0, buildsLeft: 2 },
    ];
    clearRing(state, 0, 0, 3, 2);
    expect(state.structure.filter((t) => t === Structure.Wall)).toHaveLength(0);
    expect(grunts(state)).toEqual([[5, 0, 0]]);
    expect(state.frozen.map((f) => f.tile)).toEqual([2 * state.width + 5]);
  });
});
