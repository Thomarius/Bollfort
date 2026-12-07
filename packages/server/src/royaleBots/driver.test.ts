import { dealPersonalities } from '@bollfort/ai';
import { defaultConfigBundle, type BotSetup, type Personality } from '@bollfort/config';
import type { ServerMessage } from '@bollfort/protocol';
import { Royale } from '@bollfort/royale';
import type { Action } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { RoyaleBotWorker } from './botWorker.js';
import {
  LocalBots,
  PooledBots,
  inProcessTransport,
  type BotsGame,
  type RoyaleBots,
} from './driver.js';
import type { FromBotWorker, ToBotWorker } from './protocol.js';

const bundle = defaultConfigBundle;
const PLAYERS = 8;
const SEED = 11;
const BUDGET = bundle.royale.planning;
// Battlefields of four, so a round brings boards taken down and added both ways.
const ROYALE = { ...bundle.royale, battlefieldMax: 4 };

/** A game of bots alone, and what its pages and its bots' workers are told of it. */
function makeGame(): { game: Royale; message: Extract<ServerMessage, { type: 'royale' }> } {
  const entrants = Array.from({ length: PLAYERS }, (_, id) => ({
    name: `Bot ${id}`,
    isBot: true,
    special: null,
  }));
  const game = new Royale({
    seed: SEED,
    ruleset: bundle.ruleset,
    terrainConfig: bundle.terrain,
    royale: ROYALE,
    entrants,
  });
  return {
    game,
    message: {
      type: 'royale',
      seed: SEED,
      royale: ROYALE,
      players: entrants.map((e) => ({ name: e.name, isBot: true })),
      you: 0,
      nemesis: null,
    },
  };
}

const personalities = dealPersonalities(SEED, new Array<boolean>(PLAYERS).fill(true));
const botsGame: BotsGame = {
  seed: SEED,
  ai: bundle.ai,
  setups: Array.from({ length: PLAYERS }, (_, id): BotSetup => ({
    level: 3 + (id % 6),
    personality: personalities[id] as Personality,
  })),
};
const everyone = new Set(Array.from({ length: PLAYERS }, (_, id) => id));

/** One tick as the room plays it: the bots' actions, no people's, the step, the bots told. */
function tick(game: Royale, bots: RoyaleBots): Map<number, Action[]> {
  if (!bots.ready()) throw new Error(`the bots are not ready for tick ${game.tick}`);
  const taken = bots.take(game);
  const result = game.step();
  bots.stepped(game, new Map(), result, everyone);
  return taken;
}

/** Workers in this thread, each answering through `wrap` (to fail or tamper on cue). */
function pool(
  game: Royale,
  message: Extract<ServerMessage, { type: 'royale' }>,
  count: number,
  wrap: (
    index: number,
    handle: (m: ToBotWorker) => FromBotWorker | null,
  ) => (m: ToBotWorker) => FromBotWorker | null = (_, handle) => handle,
): PooledBots {
  const transports = Array.from({ length: count }, (_, index) => {
    const worker = new RoyaleBotWorker();
    return inProcessTransport(wrap(index, (m) => worker.handle(m)));
  });
  return new PooledBots(
    game,
    message,
    botsGame,
    { worker: BUDGET, room: BUDGET },
    transports,
    everyone,
  );
}

/** Ticks until `rounds` rounds are resolved: battlefields formed, split home, a cut. */
function playRounds(game: Royale, rounds: number, each: () => void): void {
  while (!game.finished && game.round <= rounds && game.tick < 20_000) each();
}

describe('PooledBots', () => {
  it('plays as the room thread does with the same boards on as many budgets', () => {
    const reference = makeGame();
    const pooled = makeGame();
    const local = new LocalBots(botsGame, BUDGET, everyone, 2);
    for (const board of reference.game.boards) local.hold(board);
    const workers = pool(pooled.game, pooled.message, 2);

    let actions = 0;
    let added = 0;
    playRounds(reference.game, 2, () => {
      const boards = reference.game.boards.length;
      const want = tick(reference.game, local);
      const got = tick(pooled.game, workers);
      expect(Object.fromEntries(got)).toEqual(Object.fromEntries(want));
      for (const list of want.values()) actions += list.length;
      if (reference.game.boards.length !== boards) added++;
      expect(pooled.game.hash).toBe(reference.game.hash);
    });
    expect(workers.failures).toEqual([]);
    // The test's worth: the bots acted, and boards came and went.
    expect(reference.game.round).toBeGreaterThan(2);
    expect(actions).toBeGreaterThan(200);
    expect(added).toBeGreaterThan(2);
  }, 120_000);

  it('takes a failed worker’s boards back onto the room’s thread', () => {
    const { game, message } = makeGame();
    let turns = 0;
    const workers = pool(game, message, 2, (index, handle) => (m) => {
      if (index === 1 && m.type === 'turn' && ++turns > 300) {
        return { type: 'failed', version: m.version, tick: m.tick, message: 'thrown' };
      }
      return handle(m);
    });
    const late = new Map<number, number>();
    playRounds(game, 1, () => {
      for (const [board, actions] of tick(game, workers)) {
        if (game.tick > 400) late.set(board, (late.get(board) ?? 0) + actions.length);
      }
    });
    expect(workers.failures).toHaveLength(1);
    expect(workers.failures[0]).toContain('thrown');
    // Every board's bots kept playing after it, the failed worker's half too.
    expect(game.round).toBeGreaterThan(1);
    expect([...late.values()].filter((n) => n > 0).length).toBeGreaterThanOrEqual(PLAYERS / 2);
  }, 120_000);

  it('drops a worker whose board is not the room’s', () => {
    const { game, message } = makeGame();
    const workers = pool(game, message, 2, (index, handle) => (m) => {
      // A board dealt to worker 0 with a score the room's has not.
      if (index === 0 && m.type === 'turn') {
        for (const dealt of m.added) {
          const seat = dealt.snapshot.players[0];
          if (seat !== undefined) seat.score += 1;
        }
      }
      return handle(m);
    });
    for (let t = 0; t < 70; t++) tick(game, workers);
    expect(workers.failures).toHaveLength(1);
    expect(workers.failures[0]).toContain('out of step');
  });
});
