import {
  BALANCED,
  RulesetSchema,
  applyMutators,
  defaultAiConfig,
  defaultMutators,
  defaultRuleset,
  defaultTerrainConfig,
  mutatorsProblem,
  type Ruleset,
} from '@bollfort/config';
import {
  Rng,
  applyAction,
  createMatch,
  drainEvents,
  hashMatchState,
  step,
  type Action,
} from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Bot } from './bot.js';
import { tableSlots } from './planning.js';

/**
 * Bots through whole matches under each mutator (docs/MUTATORS.md §3): legal play, a match that
 * ends, and the same match again from its actions on rules that went through JSON, as a recording
 * replays them. Not how well the bots play, only that nothing breaks.
 */

const MAX_TICKS = 40_000;

/** A match of three bots on the rules, its actions by tick, its end and its hash. */
function play(ruleset: Ruleset): { log: Action[][]; phase: string; round: number; hash: string } {
  const state = createMatch({
    seed: 5,
    ruleset,
    terrainConfig: defaultTerrainConfig,
    players: [0, 1, 2].map((i) => ({ name: `b${i}`, isBot: true })),
  });
  const rng = new Rng(5);
  const slots = tableSlots(defaultAiConfig);
  // No planning ahead: a whole match planning every strategy unbudgeted runs for minutes.
  const bots = [0, 1, 2].map(
    (id) =>
      new Bot(id, { level: 5, personality: BALANCED }, defaultAiConfig, slots, {
        plansAhead: false,
      }),
  );
  const log: Action[][] = [];
  while (state.phase !== 'game_over' && state.tick < MAX_TICKS) {
    const taken: Action[] = [];
    for (const player of state.players) {
      const action = bots[player.id]?.think(state, rng) ?? null;
      if (action === null) continue;
      expect(applyAction(state, action)).toBeNull();
      taken.push(action);
    }
    log.push(taken);
    step(state);
    drainEvents(state);
  }
  return { log, phase: state.phase, round: state.round, hash: hashMatchState(state) };
}

/** The match again from its actions alone, on the rules as a recording's header carries them. */
function replay(ruleset: Ruleset, log: readonly Action[][]): string {
  const state = createMatch({
    seed: 5,
    ruleset: RulesetSchema.parse(JSON.parse(JSON.stringify(ruleset))),
    terrainConfig: defaultTerrainConfig,
    players: [0, 1, 2].map((i) => ({ name: `b${i}`, isBot: true })),
  });
  for (const taken of log) {
    for (const action of taken) applyAction(state, action);
    step(state);
    drainEvents(state);
  }
  return hashMatchState(state);
}

/** Each mutator alone, short matches where the mutator leaves the rounds alone; then all at once. */
const ids = Object.keys(defaultMutators);
const all = ids.filter(
  (id, i) => mutatorsProblem(defaultMutators, [...ids.slice(0, i), id]) === null,
);
const cases: [string, string[]][] = [
  ...ids.map((id): [string, string[]] => [id, [id]]),
  ['all', all],
];

describe('bots under mutators', () => {
  it.each(cases)(
    'play %s through to the end, and it replays',
    (_, chosen) => {
      const short = { ...defaultRuleset, scoring: { ...defaultRuleset.scoring, maxRounds: 4 } };
      const ruleset = applyMutators(short, chosen, defaultMutators);
      expect(ruleset.mutators).toEqual(chosen);
      const match = play(ruleset);
      expect(match.phase).toBe('game_over');
      expect(replay(ruleset, match.log)).toBe(match.hash);
    },
    120_000,
  );
});
