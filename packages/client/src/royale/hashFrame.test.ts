import { defaultConfigBundle } from '@bollfort/config';
import { Royale } from '@bollfort/royale';
import { describe, expect, it } from 'vitest';

import { boardFrame, gunKey } from './hashFrame.js';

describe("a battle royale's board as decoration reads it", () => {
  it("reads an island's tiles alike on its own board and on a battlefield", () => {
    const entrants = Array.from({ length: 4 }, (_, i) => ({
      name: `p${i}`,
      isBot: true,
      special: null,
    }));
    const game = new Royale({
      seed: 3,
      ruleset: defaultConfigBundle.ruleset,
      terrainConfig: defaultConfigBundle.terrain,
      royale: defaultConfigBundle.royale,
      entrants,
    });
    const home = game.preview([2]);
    const field = game.preview([0, 3, 2, 1]);
    const onHome = boardFrame(home, [2]);
    const onField = boardFrame(field, [0, 3, 2, 1]);
    // Every land tile of player 2's island reads the same in both.
    const keys = (state: typeof home, frame: typeof onHome, island: number): string[] => {
      const out: string[] = [];
      for (let i = 0; i < state.islandId.length; i++) {
        if (state.islandId[i] !== island) continue;
        out.push(gunKey(frame, i % state.width, Math.floor(i / state.width)));
      }
      return out.sort();
    };
    const homeIsland = home.players[0]?.islandId ?? -1;
    const fieldIsland = field.players[2]?.islandId ?? -1;
    expect(keys(home, onHome, homeIsland)).toEqual(keys(field, onField, fieldIsland));
    // Another player's island reads otherwise.
    expect(keys(field, onField, field.players[0]?.islandId ?? -1)).not.toEqual(
      keys(field, onField, fieldIsland),
    );
  });
});
