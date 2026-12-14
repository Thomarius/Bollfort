import { defaultAchievements } from '@bollfort/config';
import { stateFromAscii, type MatchEvent, type MatchState } from '@bollfort/sim';
import type { Progress, Save } from '@bollfort/tournament';
import { describe, expect, it } from 'vitest';

import {
  MatchAchievements,
  RoyaleAchievements,
  matchCounts,
  pagesSeen,
  settleStats,
  tournamentResultOf,
  type SteamStats,
} from './achievements.js';

const params = (query: string): URLSearchParams => new URLSearchParams(query);

const NONE: SteamStats = {
  castles_sealed: 0,
  walls_destroyed: 0,
  towers_bought: 0,
  towers_bought_count: 0,
  ships_sunk: 0,
  upgrades_taken: 0,
  upgrades_taken_count: 0,
  players_outlasted: 0,
};

/** What a match adds, none of it unless named. */
const ADDS = {
  castles_sealed: 0,
  walls_destroyed: 0,
  towers_bought: 0,
  ships_sunk: 0,
  upgrades_taken: 0,
  players_outlasted: 0,
};

function gameOver(state: MatchState, winners: number[]): MatchEvent {
  state.phase = 'game_over';
  state.winners = winners;
  state.draw = false;
  state.endedBy = 'round_cap';
  return { kind: 'game_over', tick: 0, winners, draw: false, endedBy: 'round_cap' };
}

/** The app's side as far as a match goes: what it was asked, and Steam's totals. */
function fakeHost(totals: SteamStats | null = NONE) {
  const asked = {
    achieved: [] as string[],
    stats: [] as SteamStats[],
    progress: [] as [string, number, number][],
  };
  return {
    asked,
    host: {
      achieve: (id: string) => asked.achieved.push(id),
      stats: () => Promise.resolve(totals),
      setStats: (s: SteamStats) => {
        asked.stats.push(s);
        return Promise.resolve(true);
      },
      achievementProgress: (id: string, current: number, max: number) =>
        asked.progress.push([id, current, max]),
    },
  };
}

describe('which matches count', () => {
  it('counts a person’s match, not a watched one nor the demo', () => {
    expect(matchCounts(params(''), 0, false)).toBe(true);
    expect(matchCounts(params(''), -1, false)).toBe(false);
    expect(matchCounts(params(''), 0, true)).toBe(false);
  });

  it('counts nothing with the developer’s parameters in the address', () => {
    for (const query of [
      'snapshot=build',
      'speed=10',
      'autopilot=1',
      'round=5',
      'watch=1',
      'campaign=1',
      'campaign=1&level=4',
      'upgrades=shotSpeed',
      'tower=laser2',
    ]) {
      expect(matchCounts(params(query), 0, false), query).toBe(false);
    }
    expect(matchCounts(params('lang=de&seed=3'), 0, false)).toBe(true);
    // The campaign's screens opened from the address lead on to its real levels.
    expect(matchCounts(params('campaign=menu'), 0, false)).toBe(true);
  });
});

describe('a match’s achievements', () => {
  it('sends each as it is earned, then settles the stats at the end', async () => {
    const { host, asked } = fakeHost();
    const watch = new MatchAchievements(host, 0, [null, 5, 5], []);
    const state = stateFromAscii('1111.2222.3333');
    watch.step(state, [gameOver(state, [0])]);
    await Promise.resolve();
    await Promise.resolve();
    expect(asked.achieved).toEqual(
      expect.arrayContaining(['FIRST_MATCH', 'FIRST_WIN', 'SEASONED', 'UNTOUCHABLE']),
    );
    expect(asked.stats).toHaveLength(1);
  });

  it('skips what is already held', () => {
    const { host, asked } = fakeHost();
    const watch = new MatchAchievements(host, 0, [null, 2], ['FIRST_MATCH', 'FIRST_WIN']);
    const state = stateFromAscii('1111.2222');
    watch.step(state, [gameOver(state, [0])]);
    expect(asked.achieved).not.toContain('FIRST_MATCH');
    expect(asked.achieved).not.toContain('FIRST_WIN');
  });

  it('credits no whole match to a page that rejoined part-way', () => {
    const { host, asked } = fakeHost();
    const watch = new MatchAchievements(host, 0, [null, 2], []);
    const state = stateFromAscii('1111.2222');
    watch.rejoined(state);
    watch.step(state, [gameOver(state, [0])]);
    expect(asked.achieved).not.toContain('UNTOUCHABLE');
    expect(asked.achieved).toContain('FIRST_WIN');
  });

  it('leaves Steam’s stats alone while it has not loaded them', async () => {
    const { host, asked } = fakeHost(null);
    const watch = new MatchAchievements(host, 0, [null, 2], []);
    const state = stateFromAscii('1111.2222');
    watch.step(state, [gameOver(state, [0])]);
    await Promise.resolve();
    expect(asked.stats).toEqual([]);
  });
});

describe('Steam’s stats after a match', () => {
  it('adds the counts, ORs the towers and counts them', () => {
    const { totals } = settleStats(
      defaultAchievements,
      {
        ...NONE,
        castles_sealed: 10,
        walls_destroyed: 100,
        towers_bought: 0b101,
        towers_bought_count: 2,
        ships_sunk: 40,
        upgrades_taken: 0b11,
        upgrades_taken_count: 2,
        players_outlasted: 20,
      },
      {
        castles_sealed: 5,
        walls_destroyed: 30,
        towers_bought: 0b110,
        ships_sunk: 12,
        upgrades_taken: 0b110,
        players_outlasted: 15,
      },
    );
    // The third bit is the Rapid Cannon's, retired (2026-11-20): kept in the mask, not counted.
    expect(totals).toEqual({
      castles_sealed: 15,
      walls_destroyed: 130,
      towers_bought: 0b111,
      towers_bought_count: 2,
      ships_sunk: 52,
      upgrades_taken: 0b111,
      upgrades_taken_count: 3,
      players_outlasted: 35,
    });
  });

  it('unlocks Fully rigged with the sixth upgrade, and Davy Jones at its count', () => {
    const { unlock, progress } = settleStats(
      defaultAchievements,
      { ...NONE, ships_sunk: 290, upgrades_taken: 0b011111, upgrades_taken_count: 5 },
      { ...ADDS, ships_sunk: 10, upgrades_taken: 0b100000 },
    );
    expect(unlock).toEqual(['DAVY_JONES', 'FULLY_RIGGED']);
    expect(progress).toEqual([]);
  });

  it('unlocks a stat’s achievement as its total arrives', () => {
    const { unlock } = settleStats(
      defaultAchievements,
      { ...NONE, castles_sealed: 195 },
      { ...ADDS, castles_sealed: 10 },
    );
    expect(unlock).toEqual(['SEAL_OF_APPROVAL']);
  });

  it('shows progress at each quarter crossed, never at the goal', () => {
    const crossed = settleStats(
      defaultAchievements,
      { ...NONE, walls_destroyed: 600 },
      { ...ADDS, walls_destroyed: 100 },
    );
    expect(crossed.progress).toEqual([{ id: 'DEMOLITION_CREW', current: 700, max: 2500 }]);
    const within = settleStats(
      defaultAchievements,
      { ...NONE, walls_destroyed: 700 },
      { ...ADDS, walls_destroyed: 100 },
    );
    expect(within.progress).toEqual([]);
    const arrived = settleStats(
      defaultAchievements,
      { ...NONE, walls_destroyed: 2400 },
      { ...ADDS, walls_destroyed: 200 },
    );
    expect(arrived.progress).toEqual([]);
    expect(arrived.unlock).toEqual(['DEMOLITION_CREW']);
  });
});

describe('a battle royale’s achievements', () => {
  const players = Array.from({ length: 16 }, (_, id) => ({ isBot: id !== 0 }));
  const said = (round: number, outRound: (id: number) => number | null, winner: number | null) => ({
    type: 'standings' as const,
    round,
    players: players.map((_, id) => {
      const r = outRound(id);
      return {
        score: 0,
        lastPoints: 0,
        out: r === null ? null : { round: r, by: 'cut' as const },
        place: null,
      };
    }),
    winner,
    next: null,
    release: null,
  });

  it('sends each as it is earned, and settles the stats once the person’s game is over', async () => {
    const { host, asked } = fakeHost({ ...NONE, players_outlasted: 140 });
    const watch = new RoyaleAchievements(host, ['FIRST_MATCH']);
    watch.begin({ you: 0, players, graceRounds: 3 });
    watch.standings(said(4, (id) => (id >= 12 ? 4 : null), null));
    expect(asked.achieved).toEqual(['ROYALE_CUT']);
    expect(asked.stats).toEqual([]);
    watch.standings(said(9, (id) => (id === 0 ? null : 8), 0));
    await Promise.resolve();
    await Promise.resolve();
    expect(asked.achieved).toEqual(
      expect.arrayContaining(['ROYALE_CUT', 'ROYALE_FINAL_FIVE', 'ROYALE_WIN', 'ROYALE_OUTLASTED']),
    );
    expect(asked.achieved).not.toContain('FIRST_MATCH');
    expect(asked.stats).toHaveLength(1);
    expect(asked.stats[0]?.players_outlasted).toBe(155);
    // Settled once: the same standings again change nothing.
    watch.standings(said(9, (id) => (id === 0 ? null : 8), 0));
    await Promise.resolve();
    expect(asked.stats).toHaveLength(1);
  });
});

describe('a tournament’s end', () => {
  const match = (teams: number[], order: number[]) => ({ teams, order, scores: null });
  const save = (matches: ReturnType<typeof match>[][]): Save =>
    ({ steps: matches.map((m) => ({ matches: m, byes: [] })) }) as unknown as Save;
  const status = (kind: 'won' | 'out'): Progress =>
    ({ status: kind === 'won' ? { kind } : { kind, step: 1 } }) as unknown as Progress;

  it('counts the host’s team’s matches, and those it won', () => {
    const played = save([
      [match([0, 1], [0, 1]), match([2, 3], [3, 2])],
      [match([0, 3], [3, 0])],
      [match([0, 2], [0, 2])],
    ]);
    expect(tournamentResultOf(played, status('won'))).toEqual({
      champion: true,
      matches: 3,
      won: 2,
    });
    expect(tournamentResultOf(played, status('out')).champion).toBe(false);
  });
});

describe('How to play’s pages', () => {
  it('reads the manual once every page has been shown', () => {
    const all = ['a', 'b', 'c'];
    let seen: string[] = [];
    for (const page of ['a', 'b', 'a']) {
      const after = pagesSeen(seen, page, all);
      seen = after.seen;
      expect(after.every).toBe(false);
    }
    expect(pagesSeen(seen, 'c', all)).toEqual({ seen: ['a', 'b', 'c'], every: true });
  });
});
