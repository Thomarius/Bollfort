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
    expect(s.final).toEqual({ place: 4, score: 100, won: false, why: 'cut' });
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

describe("a battle royale's standings in duos", () => {
  /** Four teams of two, players 2t and 2t + 1. */
  function teams(scores: number[]): StandingPlayer[] {
    return scores.map((score, id) => ({
      id,
      name: `p${id}`,
      score,
      lastPoints: 0,
      out: null,
      place: null,
      team: Math.floor(id / 2),
    }));
  }

  it('rank and cut by team, a partner out alone still counted with the team', () => {
    const players = teams([100, 100, 300, 0, 250, 0, 90, 90]);
    players[3] = { ...(players[3] as StandingPlayer), out: { round: 3, by: 'failed' } };
    const s = standingsFor(players, 2, 4, 1, defaultRoyale, false);
    // Team 1 (300 + an out partner's 0) leads; 250, 200, 180 behind.
    expect(s).toMatchObject({ duos: true, rank: 1, alive: 4, total: 4, cut: 1, final: null });
    expect(standingsFor(players, 6, 4, 1, defaultRoyale, false).danger).toBe(true);
    // Those still in, by team, each with the team's rank; the out partner not among them.
    expect(s.ranking.map((r) => [r.id, r.rank])).toEqual([
      [2, 1],
      [4, 2],
      [5, 2],
      [0, 3],
      [1, 3],
      [6, 4],
      [7, 4],
    ]);
  });

  it('place a team whole, and name it as a pair once it is out', () => {
    const players = teams([100, 100, 300, 0, 250, 0, 90, 90]);
    for (const id of [6, 7]) {
      players[id] = { ...(players[id] as StandingPlayer), out: { round: 4, by: 'cut' }, place: 4 };
    }
    const s = standingsFor(players, 7, 5, 1, defaultRoyale, false);
    expect(s.lastOut).toEqual([{ name: 'p6 & p7', by: 'cut' }]);
    expect(s.final).toEqual({ place: 4, score: 180, won: false, why: 'teamCut' });
    expect(s.alive).toBe(3);
  });
});

describe("a battle royale's colours in duos", () => {
  it("give the person's team the first family on every board, the others the next", async () => {
    const { boardPalette } = await import('./colours.js');
    const teamOf = (id: number): number => Math.floor(id / 2);
    const palette = boardPalette([4, 5, 0, 1, 6, 7], 1, teamOf);
    expect(palette.colours).toBeUndefined();
    expect(palette.state.players.map((p) => p.team)).toEqual([1, 1, 0, 0, 2, 2, 3, 3]);
    expect(boardPalette([0, 1], 0, teamOf).state.players.map((p) => p.team)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
    expect(boardPalette([5, 0], 0, null).colours).toEqual([1, 0, 2, 3, 4, 5, 6, 7]);
  });
});

describe('why a battle royale ended for the person', () => {
  const out = (round: number, by: 'cut' | 'failed', place: number | null = null) => ({
    out: { round, by },
    place,
  });

  it('says how they went, alone in Solo', () => {
    const players = field([100, 500, 300]);
    players[0] = { ...(players[0] as StandingPlayer), ...out(4, 'cut', 3) };
    players[2] = { ...(players[2] as StandingPlayer), ...out(2, 'failed', 4) };
    expect(standingsFor(players, 0, 5, 1, defaultRoyale, false).final?.why).toBe('cut');
    expect(standingsFor(players, 2, 5, 1, defaultRoyale, false).final?.why).toBe('failed');
  });

  it('says which castle fell, or that the team was cut, in duos', () => {
    const duo = (a: Partial<StandingPlayer>, b: Partial<StandingPlayer>): StandingPlayer[] => [
      { id: 0, name: 'Ada', score: 100, lastPoints: 0, out: null, place: null, team: 0, ...a },
      { id: 1, name: 'Bo', score: 100, lastPoints: 0, out: null, place: null, team: 0, ...b },
      { id: 2, name: 'Cy', score: 900, lastPoints: 0, out: null, place: null, team: 1 },
      { id: 3, name: 'Di', score: 900, lastPoints: 0, out: null, place: null, team: 1 },
    ];
    const why = (players: StandingPlayer[]): string | null | undefined =>
      standingsFor(players, 0, 6, 1, defaultRoyale, false).final?.why;
    // Ada out before, Bo's castle fell last.
    expect(why(duo(out(3, 'failed', 2), out(5, 'failed', 2)))).toBe('teamFailedPartner');
    expect(why(duo(out(5, 'failed', 2), out(3, 'failed', 2)))).toBe('teamFailedYou');
    expect(why(duo(out(5, 'failed', 2), out(5, 'failed', 2)))).toBe('teamFailedBoth');
    expect(why(duo(out(3, 'failed', 2), out(5, 'cut', 2)))).toBe('teamCut');
    // Out alone, the team still in: no end yet.
    expect(standingsFor(duo(out(3, 'failed'), {}), 0, 6, 1, defaultRoyale, false).final).toBeNull();
  });
});

describe("a duo's partner going out alone", () => {
  it('tells the one still in to fight on, and the one out that they watch', async () => {
    const { partnerNotice } = await import('./standings.js');
    const none = new Set<number>();
    expect(partnerNotice(none, new Set([1]), 0, [0, 1])).toBe('partnerOut');
    expect(partnerNotice(none, new Set([0]), 0, [0, 1])).toBe('youOutAlone');
    // Nothing new, the whole team out (the end card's), or Solo: nothing said.
    expect(partnerNotice(new Set([1]), new Set([1, 5]), 0, [0, 1])).toBeNull();
    expect(partnerNotice(new Set([1]), new Set([0, 1]), 0, [0, 1])).toBeNull();
    expect(partnerNotice(none, new Set([0]), 0, [0])).toBeNull();
  });
});
