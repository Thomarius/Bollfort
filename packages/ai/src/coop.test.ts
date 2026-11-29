import { BALANCED, defaultAiConfig, defaultTerrainConfig, type Ruleset } from '@bollfort/config';
import { Rng, campaignLevelRuleset, createMatch, step } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Bot } from './bot.js';
import { tableSlots } from './planning.js';
import { takeBotTurns } from './seating.js';

/** A level with a fleet of raiders and transports that is never beaten by its threat. */
function lastingLevel(): Ruleset {
  const ruleset = campaignLevelRuleset();
  const campaign = ruleset.campaign!;
  return {
    ...ruleset,
    campaign: {
      ...campaign,
      maxRounds: 9,
      threshold: 0,
      fleet: { ...campaign.fleet, pool: [60, 30, 0] },
    },
  };
}

/**
 * A co-op team of bots on one campaign island plans its build phases as one (the user's,
 * 2026-11-29): the first bot plays every member's pieces out, each lays its own share, and the
 * plan comes true piece for piece — where bots planning alone were undone by each other's pieces
 * in every phase.
 */
describe('a co-op team of bots', () => {
  it('chooses castles apart and lays one plan between them, never leaving it', () => {
    const state = createMatch({
      seed: 11,
      ruleset: lastingLevel(),
      terrainConfig: defaultTerrainConfig,
      players: [
        { name: 'Bot 1', isBot: true, team: 0 },
        { name: 'Bot 2', isBot: true, team: 0 },
      ],
    });
    const slots = tableSlots(defaultAiConfig);
    const bots = state.players.map(
      (p) => new Bot(p.id, { level: 6, personality: BALANCED }, defaultAiConfig, slots),
    );
    const rng = new Rng(11);
    const plans = new Set<unknown>();
    while (state.phase !== 'game_over' && state.round < 4 && state.tick < 60_000) {
      takeBotTurns(state, rng, (player) => bots[player]);
      for (const bot of bots) if (bot.lastPlan !== null) plans.add(bot.lastPlan);
      step(state);
    }

    // Three build phases played, the level still on.
    expect(state.round).toBe(4);
    const [first, second] = state.players;
    expect(first?.startingCastleId).not.toBeNull();
    expect(second?.startingCastleId).not.toBe(first?.startingCastleId);
    expect(plans.size).toBeGreaterThan(0);
    // One plan a phase for both, with pieces of each in it.
    expect(bots[0]?.lastPlan).toBe(bots[1]?.lastPlan);
    const layers = new Set(bots[0]?.lastPlan?.placements.map((p) => p.player));
    expect([...layers].sort()).toEqual([0, 1]);
    expect(bots.map((b) => b.diverged)).toEqual([0, 0]);
  }, 120_000);
});
