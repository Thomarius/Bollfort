import { Bot } from '@bollfort/ai';
import { defaultConfigBundle } from '@bollfort/config';
import { Rng, hashMatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { LocalRoyale } from './localRoyale.js';

/** A small game: battlefields of three, the cut from round 2. */
const royale = { ...defaultConfigBundle.royale, battlefieldMax: 3, graceRounds: 1 };

describe('a battle royale on this computer', () => {
  it('shows the person one board at a time, swapped only when the screen takes it', () => {
    const local = new LocalRoyale({
      seed: 4,
      players: 6,
      levels: { min: 4, max: 6 },
      name: 'Ada',
      special: null,
      royale,
    });
    expect(local.kind).toBe('home');
    expect(local.members).toEqual([0]);
    // The person played by a bot of their own through `submit`, as the screen's moves come.
    let bot = new Bot(local.humanPlayer, undefined, undefined, undefined, { plansAhead: false });
    const rng = new Rng(1);
    const kinds: string[] = [];
    let waited = 0;
    for (let frame = 0; frame < 200_000 && !local.finished; frame++) {
      if (local.pendingKind !== null) {
        // The screen may keep it waiting a few frames, as its camera closes in.
        if (++waited < 5) {
          local.advance(1000 / 30);
          continue;
        }
        waited = 0;
        const shown = local.state;
        const pending = local.pendingBoard;
        expect(local.takeBoard()).toBe(true);
        expect(local.state).toBe(pending?.state);
        expect(local.state).not.toBe(shown);
        kinds.push(local.kind);
        bot = new Bot(local.humanPlayer, undefined, undefined, undefined, { plansAhead: false });
      }
      const action = bot.think(local.state, rng);
      if (action !== null) local.submit(action);
      local.advance(1000 / 30);
      // The board shown is the game's own for the person, once taken.
      const where = local.game.seatOf(local.you);
      if (where !== null && local.pendingKind === null) {
        expect(hashMatchState(where.board.state)).toBe(hashMatchState(local.state));
      }
    }
    expect(local.finished).toBe(true);
    expect(kinds[0]).toBe('battlefield');
    expect(kinds).toContain('home');
    expect(local.players[local.you]?.place).not.toBeNull();
  }, 180_000);
});
