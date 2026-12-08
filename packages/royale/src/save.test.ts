import { Bot, PlanningSlots, takeBotTurns } from '@bollfort/ai';
import { BALANCED, defaultConfigBundle, defaultRoyale } from '@bollfort/config';
import { RoyaleSaveSchema } from '@bollfort/protocol';
import { streamFor } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Royale, type Board, type RoyaleStep } from './royale.js';

/**
 * A game of bots to its end, its fingerprint every 30 ticks and at the end. With `handOver`, the
 * game is saved at every resolution's hold — the tick after it, its releases applied, as a room
 * would hand it over (BATTLE_ROYALE §11.5) — sent through JSON and the wire's schema, and restored;
 * the bots, which a harness keeps by board, play on against the restored boards.
 */
function play(seed: number, duos: boolean, handOver: boolean): { hashes: string[]; saves: number } {
  const players = duos ? 8 : 6;
  let royale = new Royale({
    seed,
    ruleset: defaultConfigBundle.ruleset,
    terrainConfig: defaultConfigBundle.terrain,
    royale: { ...defaultRoyale, battlefieldMax: duos ? 6 : 3, graceRounds: 1 },
    entrants: Array.from({ length: players }, (_, i) => ({
      name: `b${i}`,
      isBot: true,
      special: null,
      ...(duos ? { team: Math.floor(i / 2) } : {}),
    })),
  });
  const tables = new Map<number, Bot[]>();
  const seat = (board: Board): void => {
    const slots = new PlanningSlots();
    tables.set(
      board.id,
      board.members.map(
        (id, p) =>
          new Bot(
            p,
            duos && id % 2 === 1 ? { level: 1, personality: BALANCED } : undefined,
            undefined,
            slots,
            {
              plansAhead: false,
            },
          ),
      ),
    );
  };
  royale.boards.forEach(seat);
  const rng = streamFor(seed, 'bots');
  let own: RoyaleStep['actions'] = new Map();
  let resolved = false;
  let saves = 0;
  const hashes: string[] = [];
  while (!royale.finished && royale.tick < 60_000) {
    for (const board of royale.boards) {
      const bots = tables.get(board.id) as Bot[];
      takeBotTurns(board.state, rng, (p) => bots[p]);
    }
    royale.applyOwn(own);
    if (handOver && resolved) {
      const wire = JSON.parse(JSON.stringify(royale.save())) as unknown;
      royale = Royale.restore(RoyaleSaveSchema.parse(wire));
      saves++;
    }
    const result = royale.step();
    result.removed.forEach((id) => tables.delete(id));
    result.added.forEach(seat);
    own = result.actions;
    resolved = result.resolved !== null;
    if (royale.tick % 30 === 0) hashes.push(royale.hash);
  }
  hashes.push(royale.hash);
  expect(royale.finished).toBe(true);
  return { hashes, saves };
}

describe('a battle royale saved and restored (BRH2)', () => {
  it.each([
    ['Solo', false],
    ['Duos', true],
  ])(
    '%s plays on hash for hash with the game never interrupted',
    (_, duos) => {
      const unbroken = play(4, duos, false);
      const handed = play(4, duos, true);
      expect(handed.saves).toBeGreaterThan(1);
      expect(handed.hashes).toEqual(unbroken.hashes);
    },
    300_000,
  );

  it('carries every field of a game mid-battle, the save of its restore the same', () => {
    const royale = new Royale({
      seed: 9,
      ruleset: defaultConfigBundle.ruleset,
      terrainConfig: defaultConfigBundle.terrain,
      royale: { ...defaultRoyale, battlefieldMax: 3 },
      entrants: Array.from({ length: 6 }, (_, i) => ({
        name: `b${i}`,
        isBot: true,
        special: null,
      })),
    });
    // Stepped as a driver steps it, the coordinator's releases applied before each next step.
    const advance = (game: Royale, own: RoyaleStep['actions']): RoyaleStep['actions'] => {
      game.applyOwn(own);
      return game.step().actions;
    };
    // Into the second battle, so that who met whom in the first is held too.
    const inBattle = (): boolean => royale.boards.some((b) => b.kind === 'battlefield');
    let own: RoyaleStep['actions'] = new Map();
    while (!(royale.round >= 2 && inBattle()) && royale.tick < 30_000) own = advance(royale, own);
    for (let i = 0; i < 100; i++) own = advance(royale, own);
    expect(inBattle()).toBe(true);
    expect(royale.round).toBeGreaterThanOrEqual(2);
    expect(royale.save().met.length).toBeGreaterThan(0);
    const save = royale.save();
    const restored = Royale.restore(RoyaleSaveSchema.parse(JSON.parse(JSON.stringify(save))));
    expect(restored.save()).toEqual(save);
    expect(restored.hash).toBe(royale.hash);
    // On through the battle, the next resolution's hold and its release.
    let restoredOwn = own;
    for (let i = 0; i < 3000; i++) {
      own = advance(royale, own);
      restoredOwn = advance(restored, restoredOwn);
    }
    expect(royale.round).toBeGreaterThanOrEqual(3);
    expect(restored.hash).toBe(royale.hash);
  });
});
