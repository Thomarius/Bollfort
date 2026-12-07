import { dealPersonalities } from '@bollfort/ai';
import { defaultConfigBundle, type BotSetup, type Personality } from '@bollfort/config';
import { Royale } from '@bollfort/royale';
import { describe, expect, it } from 'vitest';

import { LocalBots, PooledBots, type RoyaleBots } from './driver.js';
import { nodeWorkerTransport } from './nodeTransport.js';

const bundle = defaultConfigBundle;
const PLAYERS = 4;
const SEED = 3;
const BUDGET = bundle.royale.planning;
const ROYALE = { ...bundle.royale, battlefieldMax: 4 };
const everyone = new Set(Array.from({ length: PLAYERS }, (_, id) => id));
const personalities = dealPersonalities(SEED, new Array<boolean>(PLAYERS).fill(true));
const setups = Array.from({ length: PLAYERS }, (_, id): BotSetup => ({
  level: 4 + id,
  personality: personalities[id] as Personality,
}));

function makeGame(): Royale {
  return new Royale({
    seed: SEED,
    ruleset: bundle.ruleset,
    terrainConfig: bundle.terrain,
    royale: ROYALE,
    entrants: setups.map((_, id) => ({ name: `Bot ${id}`, isBot: true, special: null })),
  });
}

/** Resolves once the bots are ready for the tick, as a room's ticks wait. */
async function whenReady(bots: RoyaleBots): Promise<void> {
  const until = Date.now() + 30_000;
  while (!bots.ready()) {
    if (Date.now() > until) throw new Error('the worker never answered');
    await new Promise((done) => setTimeout(done, 1));
  }
}

describe('a bots’ worker on a Node thread', () => {
  it('plays as the room’s thread does on the same budget', async () => {
    const reference = makeGame();
    const local = new LocalBots({ seed: SEED, ai: bundle.ai, setups }, BUDGET, everyone);
    for (const board of reference.boards) local.hold(board);

    const game = makeGame();
    const pooled = new PooledBots(game, {
      gameMessage: {
        type: 'royale',
        seed: SEED,
        royale: ROYALE,
        players: setups.map((_, id) => ({ name: `Bot ${id}`, isBot: true })),
        you: 0,
        nemesis: null,
      },
      botsGame: { seed: SEED, ai: bundle.ai, setups },
      budget: { worker: BUDGET, room: BUDGET },
      transports: [nodeWorkerTransport()],
      botPlayed: everyone,
      waits: { waitMs: 5_000, startWaitMs: 30_000 },
    });
    try {
      let actions = 0;
      for (let t = 0; t < 600; t++) {
        const want = local.take(reference);
        local.stepped(reference, new Map(), reference.step(), everyone);
        await whenReady(pooled);
        const got = pooled.take(game);
        pooled.stepped(game, new Map(), game.step(), everyone);
        expect(Object.fromEntries(got)).toEqual(Object.fromEntries(want));
        for (const list of want.values()) actions += list.length;
      }
      expect(game.hash).toBe(reference.hash);
      expect(pooled.failures).toEqual([]);
      expect(actions).toBeGreaterThan(20);
    } finally {
      pooled.dispose();
    }
  }, 120_000);
});
