import { defaultRoyale } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { standingsFor, type StandingPlayer } from './standings.js';

function field(scores: number[]): StandingPlayer[] {
  return scores.map((score, id) => ({
    id,
    name: `p${id}`,
    score,
    lastPoints: 0,
    out: null,
    place: null,
  }));
}

describe("a battle royale's standings", () => {
  it('rank the player among those left, with no cut through the opening rounds', () => {
    const players = field([300, 500, 100, 400]);
    const s = standingsFor(players, 0, 2, 1, defaultRoyale, false);
    expect(s).toMatchObject({ rank: 3, alive: 4, total: 4, cut: 0, danger: false, final: null });
  });

  it('draw the cut line, a quarter of those left at the least one, the player below it in danger', () => {
    const players = field([100, 500, 300, 400, 200, 600, 700, 800]);
    const s = standingsFor(players, 0, 4, 1, defaultRoyale, false);
    expect(s.cut).toBe(2);
    expect(s.rank).toBe(8);
    expect(s.danger).toBe(true);
    expect(standingsFor(players, 7, 4, 1, defaultRoyale, false).danger).toBe(false);
  });

  it('name who went out last, worst first, and the player their place once out', () => {
    const players = field([100, 500, 300, 400]);
    players[0] = { ...(players[0] as StandingPlayer), out: { round: 4, by: 'cut' }, place: 4 };
    players[2] = { ...(players[2] as StandingPlayer), out: { round: 4, by: 'failed' }, place: 3 };
    players[3] = { ...(players[3] as StandingPlayer), out: { round: 2, by: 'failed' }, place: 5 };
    const s = standingsFor(players, 0, 5, 1, defaultRoyale, false);
    expect(s.lastOut).toEqual([
      { name: 'p0', by: 'cut' },
      { name: 'p2', by: 'failed' },
    ]);
    expect(s.final).toEqual({ place: 4, score: 100, won: false });
    expect(s.alive).toBe(1);
  });
});

describe("a battle royale's colours", () => {
  it('give the person the first on every board, and every board all eight', async () => {
    const { seatColours } = await import('./colours.js');
    expect(seatColours([0], 0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(seatColours([5, 9, 0, 2], 0)).toEqual([1, 2, 0, 3, 4, 5, 6, 7]);
  });
});

describe("a battle royale's archnemesis in the standings", () => {
  it('ranks him among those left, and says when he is out', async () => {
    const { defaultRoyale } = await import('@bollfort/config');
    const { standingsFor } = await import('./standings.js');
    const players = [100, 500, 300].map((score, id) => ({
      id,
      name: id === 2 ? 'Nemesis' : `p${id}`,
      score,
      lastPoints: 0,
      out: null as null | { round: number; by: 'cut' | 'failed' },
      place: null as number | null,
    }));
    expect(standingsFor(players, 0, 2, 1, defaultRoyale, false, 2).nemesis).toEqual({
      name: 'Nemesis',
      rank: 2,
    });
    players[2] = { ...players[2]!, out: { round: 4, by: 'cut' }, place: 3 };
    expect(standingsFor(players, 0, 5, 1, defaultRoyale, false, 2).nemesis?.rank).toBeNull();
    expect(standingsFor(players, 0, 5, 1, defaultRoyale, false).nemesis).toBeNull();
  });
});
