import { describe, expect, it } from 'vitest';
import type { CampaignLevelRules, Ruleset } from '@bollfort/config';

import { applyAction } from '../match.js';
import { cellsRefusal } from '../placement.js';
import { fire, resolveImpacts } from '../shots.js';
import { campaignLevelRuleset, stateFromAscii } from '../testing.js';
import { Structure, type MatchState, type PlayerState } from '../types.js';
import { advanceFleet } from './fleet.js';
import { expireMines, mineTile } from './mines.js';
import type { CampaignState } from './state.js';

/** CA18's upgrades, Sea mines and the Icebreaker (docs/CAMPAIGN.md §10.1). */

type Upgrades = CampaignLevelRules['upgrades'][number];

function rules(change: Partial<Upgrades>): Ruleset {
  const ruleset = campaignLevelRuleset();
  const campaign = ruleset.campaign as CampaignLevelRules;
  return {
    ...ruleset,
    campaign: {
      ...campaign,
      upgrades: [
        {
          taken: [],
          shotSpeed: 1,
          firstHitExtra: 0,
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
          ...change,
        },
      ],
    },
  };
}

function fleet(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

/** Fires player 0's gun at (x, y) and lands the shot. */
function shootAt(state: MatchState, x: number, y: number): void {
  const result = fire(state, 0, x, y);
  if (!('shot' in result)) throw new Error(`no shot: ${result.rejection}`);
  state.tick = result.shot.impactTick;
  resolveImpacts(state);
}

// A ring round a castle, a gun inside it, and the sea to the west with a raider in it.
const SEA = `
  ..........,,,,,,,,,
  ..........,######,,
  ..........,#,,,,#,,
  ..........,#,@@,#,,
  ..SS......,#,@@,#,,
  ..SS......,#**,,#,,
  ..........,#**,,#,,
  ..........,######,,
  ..........,,,,,,,,,
`;

describe('Sea mines', () => {
  it('leave a shell that strikes nothing in the sea as a mine, one a tile', () => {
    const state = stateFromAscii(SEA, rules({ seaMines: 0 }));
    shootAt(state, 6, 2);
    expect(fleet(state).mines).toEqual([
      { tile: 2 * state.width + 6, owner: 0, round: state.round },
    ]);
    // A second on the same tile goes to its first free neighbour: north, then east.
    shootAt(state, 6, 2);
    shootAt(state, 6, 2);
    expect(
      fleet(state).mines.map((m) => [m.tile % state.width, Math.floor(m.tile / state.width)]),
    ).toEqual([
      [6, 2],
      [6, 1],
      [7, 2],
    ]);
    // Never on land.
    expect(mineTile(state, 2 * state.width + 12)).toBeNull();
    expect(state.events.filter((e) => e.kind === 'mine_laid')).toHaveLength(3);
  });

  it('keeps at most so many of a player’s, the oldest going for a new one', () => {
    const state = stateFromAscii(SEA, rules({ seaMines: 0, seaMinesMax: 2 }));
    shootAt(state, 6, 1);
    shootAt(state, 6, 3);
    shootAt(state, 6, 7);
    const at = (m: { tile: number }): number[] => [
      m.tile % state.width,
      Math.floor(m.tile / state.width),
    ];
    expect(fleet(state).mines.map(at)).toEqual([
      [6, 3],
      [6, 7],
    ]);
  });

  it('lays nothing without the upgrade, nor where the shell strikes a ship', () => {
    const plain = stateFromAscii(SEA, rules({}));
    shootAt(plain, 6, 2);
    expect(fleet(plain).mines).toEqual([]);
    const mined = stateFromAscii(SEA, rules({ seaMines: 0 }));
    shootAt(mined, 3, 5);
    expect(fleet(mined).mines).toEqual([]);
    expect(fleet(mined).ships[0]?.hits).toBe(1);
  });

  it('strike the ship that sails into their reach, as the layer’s shell, and are gone', () => {
    const state = stateFromAscii(SEA, rules({ seaMines: 0 }));
    shootAt(state, 7, 5);
    expect(fleet(state).mines).toHaveLength(1);
    const score = state.players[0]?.score ?? 0;
    // The raider sails east along rows 4–5: its footprint grown by half a tile reaches (7, 5)
    // once its corner has passed x = 4.5.
    state.phase = 'combat';
    state.phaseEndTick = 10_000;
    const start = state.tick;
    fleet(state).ships = fleet(state).ships.map((s) => ({
      ...s,
      run: { dx: 1, dy: 0, tiles: 6, startTick: start, ticksPerTile: 32 },
    }));
    for (let t = 0; t < 6 * 32; t++) {
      state.tick++;
      advanceFleet(state);
      if (fleet(state).mines.length === 0) break;
    }
    expect(fleet(state).mines).toEqual([]);
    expect(fleet(state).ships[0]?.hits).toBe(1);
    expect(state.players[0]?.score).toBeGreaterThan(score);
    expect(state.events.some((e) => e.kind === 'mine_struck' && e.player === 0)).toBe(true);
  });

  it('last the battles the lever gives, or the whole level at 0', () => {
    const forLevel = stateFromAscii(SEA, rules({ seaMines: 0 }));
    shootAt(forLevel, 6, 2);
    forLevel.round += 5;
    expireMines(forLevel);
    expect(fleet(forLevel).mines).toHaveLength(1);
    const oneBattle = stateFromAscii(SEA, rules({ seaMines: 1 }));
    shootAt(oneBattle, 6, 2);
    // The build phase after the battle it was laid in.
    expireMines(oneBattle);
    expect(fleet(oneBattle).mines).toEqual([]);
  });
});

// The team's ground with a grunt inside a ring.
const LAND = `
  ##########
  #,,,,,,,,#
  #,m,,,,,,#
  #,,,@@,,,#
  #,,,@@,,,#
  ##########
`;

function freeze(state: MatchState, x: number, y: number): void {
  state.frozen = [
    ...state.frozen,
    { tile: y * state.width + x, share: 1, throughOvertime: true, thawTick: 10_000, buildsLeft: 2 },
  ];
}

describe('The Icebreaker', () => {
  it('lets the player’s pieces go on ice, never on grunts', () => {
    const plain = stateFromAscii(LAND, rules({}));
    plain.phase = 'build';
    freeze(plain, 6, 2);
    const player = plain.players[0] as PlayerState;
    expect(cellsRefusal(plain, player, [[0, 0]], 6, 2)).toBe('frozen');

    const breaker = stateFromAscii(LAND, rules({ icebreaker: true }));
    breaker.phase = 'build';
    freeze(breaker, 6, 2);
    const owner = breaker.players[0] as PlayerState;
    expect(cellsRefusal(breaker, owner, [[0, 0]], 6, 2)).toBeNull();
    expect(cellsRefusal(breaker, owner, [[0, 0]], 2, 2)).toBe('grunt');
  });

  it('thaws the ice under a piece, which takes the wall', () => {
    const ruleset = rules({ icebreaker: true });
    // A single block, as the tutorial's script deals them.
    const state = stateFromAscii(LAND, {
      ...ruleset,
      build: { ...ruleset.build, pieceScript: ['i1'] },
    });
    state.phase = 'build';
    state.phaseEndTick = 10_000;
    freeze(state, 6, 2);
    expect(
      applyAction(state, { kind: 'place_piece', player: 0, x: 6, y: 2, rotation: 0 }),
    ).toBeNull();
    expect(state.frozen).toEqual([]);
    expect(state.structure[2 * state.width + 6]).toBe(Structure.Wall);
  });
});
