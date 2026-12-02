import { describe, expect, it } from 'vitest';
import type { CampaignLevelRules, CampaignScript, Ruleset } from '@bollfort/config';

import { campaignLevelRuleset, stateFromAscii } from '../testing.js';
import type { MatchState } from '../types.js';
import { advanceFleet, formWave, openBattle } from './fleet.js';
import { openGruntsBattle } from './grunts.js';
import { landFleetShots } from './gunnery.js';
import type { CampaignState } from './state.js';

/**
 * A level played by a script (docs/CAMPAIGN_TUTORIAL.md §5, the campaign's training): its ships
 * come where and when it says, sail its runs, fire at its targets and then into the water, and its
 * grunts strike when it says — none of it drawn by chance.
 */

const SEA = `
  ,,,,,,,,,,,,,,,,,,
  ..............,,,,
  ..............,,,,
  ,,,,#####,,,,,,,,,
  ,,,,#,,,#,,,,@@,,,
  ,,,,#####,,,,@@,,,
`;

const SCRIPT: CampaignScript = {
  ships: [
    {
      kind: 'raider',
      round: 0,
      x: 1,
      y: 1,
      runs: [
        { dx: 1, dy: 0, tiles: 4, tileMs: 500 },
        { dx: -1, dy: 0, tiles: 4, tileMs: 500 },
      ],
      restMs: 1000,
    },
    { kind: 'transport', round: 1, x: 10, y: 1, runs: [], restMs: 0 },
  ],
  shots: [
    [
      { x: 5, y: 3 },
      { x: 6, y: 3 },
    ],
  ],
  splashes: [
    { x: 12, y: 2 },
    { x: 13, y: 1 },
  ],
  smashMs: [1500, null],
};

function rules(): Ruleset {
  const ruleset = campaignLevelRuleset();
  const level = ruleset.campaign as CampaignLevelRules;
  return {
    ...ruleset,
    campaign: { ...level, fleet: { ...level.fleet, pool: [1, 1, 0] }, script: SCRIPT },
  };
}

function fleet(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

function battle(state: MatchState, ticks: number): MatchState {
  state.phase = 'combat';
  state.phaseEndTick = state.tick + ticks;
  return state;
}

describe('a scripted fleet', () => {
  it('brings each ship in the round the script names, on its tile, from the pool', () => {
    const state = stateFromAscii(SEA, rules());
    state.round = 0;
    formWave(state);
    expect(fleet(state).ships.map((s) => [s.id, s.kind, s.x, s.y])).toEqual([[0, 'raider', 1, 1]]);
    expect(fleet(state).pool).toEqual([0, 1, 0]);
    // Nothing waits in a wave to come later at a spawn point.
    expect(fleet(state).wave).toEqual([0, 0, 0]);
    state.round = 1;
    formWave(state);
    expect(fleet(state).ships.map((s) => s.kind)).toEqual(['raider', 'transport']);
    expect(fleet(state).pool).toEqual([0, 0, 0]);
  });

  it('sails its runs in turn, however long the battle, and a ship with none stays', () => {
    const state = battle(stateFromAscii(SEA, rules()), 10);
    state.round = 1;
    formWave(state);
    openBattle(state);
    // Four tiles at 500 ms, though a battle of ten ticks would have cut a drawn run short.
    expect(fleet(state).ships[0]!.run).toMatchObject({ dx: 1, dy: 0, tiles: 4, ticksPerTile: 15 });
    expect(fleet(state).ships[1]!.run).toBeNull();
    // Its run done, it rests the script's second and comes back the other way.
    state.phaseEndTick = 1000;
    for (let t = 0; t < 4 * 15 + 30 + 1; t++) {
      state.tick++;
      advanceFleet(state);
    }
    expect(fleet(state).ships[0]).toMatchObject({ x: 5, y: 1, runs: 2 });
    expect(fleet(state).ships[0]!.run).toMatchObject({ dx: -1, tiles: 4 });
  });

  it('fires at the battle’s targets in order, then into the water in turn', () => {
    const state = battle(stateFromAscii(SEA, rules()), 3000);
    state.round = 0;
    formWave(state);
    state.round = 1;
    openBattle(state);
    const fired: [number, number][] = [];
    for (let t = 0; t < 30 * 20 && fired.length < 5; t++) {
      state.tick++;
      landFleetShots(state);
      advanceFleet(state);
      for (const event of state.events.splice(0)) {
        if (event.kind === 'fleet_fired') fired.push([event.shot.toX, event.shot.toY]);
      }
    }
    expect(fired).toEqual([
      [5, 3],
      [6, 3],
      [12, 2],
      [13, 1],
      [12, 2],
    ]);
  });

  it('times each grunt’s blow as the script says, and leaves the rest without one', () => {
    const state = battle(stateFromAscii(SEA, rules()), 300);
    const grunt = { y: 4, facing: 0, nextStepTick: 0, nextActTick: -1, nextBreedTick: 0 };
    fleet(state).grunts = [
      { ...grunt, id: 0, x: 2 },
      { ...grunt, id: 1, x: 3 },
    ];
    openGruntsBattle(state);
    expect(fleet(state).grunts.map((g) => g.nextActTick)).toEqual([state.tick + 45, -1]);
  });
});
