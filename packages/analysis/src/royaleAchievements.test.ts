import { defaultAchievements } from '@bollfort/config';
import {
  Structure,
  stateFromAscii,
  type MatchEvent,
  type MatchState,
  type Phase,
  type Shot,
} from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import {
  RoyaleAchievementWatcher,
  type RoyaleEntrantView,
  type RoyaleStandingsView,
} from './royaleAchievements.js';

/** Sixteen players, the person player 0; in Duos teams of two in order. */
function entrants(n = 16, duos = false): RoyaleEntrantView[] {
  return Array.from({ length: n }, (_, id) => ({
    isBot: id !== 0,
    ...(duos ? { team: Math.floor(id / 2) } : {}),
  }));
}

function watcher(players = entrants()): RoyaleAchievementWatcher {
  return new RoyaleAchievementWatcher(defaultAchievements, { you: 0, players, graceRounds: 3 });
}

type Out = { round: number; by: 'failed' | 'cut' } | null;

/** The standings after `round`, these players out (and placed, as the coordinator places them). */
function standings(
  n: number,
  round: number,
  out: Record<number, Out & object>,
  places: Record<number, number> = {},
  winner: number | null = null,
): RoyaleStandingsView {
  return {
    round,
    players: Array.from({ length: n }, (_, id) => ({
      out: out[id] ?? null,
      place: places[id] ?? null,
    })),
    winner,
  };
}

/** Players 1..k out in `round`, by the cut. */
function outs(from: number, to: number, round: number): Record<number, Out & object> {
  const out: Record<number, Out & object> = {};
  for (let id = from; id <= to; id++) out[id] = { round, by: 'cut' };
  return out;
}

describe('a battle royale’s places', () => {
  it('make the cut in the first round with one, and only in a game of sixteen or more', () => {
    const big = watcher();
    big.standings(standings(16, 3, {}));
    expect(big.unlocked).toEqual([]);
    big.standings(standings(16, 4, outs(12, 15, 4)));
    expect(big.unlocked).toEqual(['ROYALE_CUT']);
    expect(big.done).toBe(false);

    const small = watcher(entrants(15));
    small.standings(standings(15, 4, outs(12, 14, 4)));
    expect(small.unlocked).toEqual([]);
  });

  it('are the final five while among the last five left, or placed fifth or better', () => {
    const among = watcher();
    among.standings(standings(16, 8, outs(5, 15, 7)));
    expect(among.unlocked).toContain('ROYALE_FINAL_FIVE');

    const sixth = watcher();
    sixth.standings(standings(16, 8, { ...outs(6, 15, 7), 0: { round: 8, by: 'cut' } }, { 0: 6 }));
    expect(sixth.unlocked).not.toContain('ROYALE_FINAL_FIVE');
    expect(sixth.done).toBe(true);
    expect(sixth.unlocked).toContain('FIRST_MATCH');

    const fourth = watcher();
    fourth.standings(
      standings(16, 9, { ...outs(4, 15, 8), 0: { round: 9, by: 'failed' } }, { 0: 4 }),
    );
    expect(fourth.unlocked).toContain('ROYALE_FINAL_FIVE');
  });

  it('are Last castle standing for the Solo winner, who outlasted everyone', () => {
    const won = watcher();
    won.standings(standings(16, 12, outs(1, 15, 11), { 0: 1 }, 0));
    expect(won.unlocked).toEqual(
      expect.arrayContaining(['ROYALE_CUT', 'ROYALE_FINAL_FIVE', 'ROYALE_WIN', 'FIRST_MATCH']),
    );
    expect(won.unlocked).not.toContain('ROYALE_SIDE_BY_SIDE');
    expect(won.done).toBe(true);
    expect(won.stats.players_outlasted).toBe(15);
  });

  it('count those out before the person as outlasted, not those out with them', () => {
    const out = watcher();
    out.standings(
      standings(16, 6, { ...outs(10, 15, 5), ...outs(7, 9, 6), 0: { round: 6, by: 'cut' } }),
    );
    expect(out.done).toBe(true);
    expect(out.stats.players_outlasted).toBe(6);
  });

  it('are Side by side for a duo who win with both still in, not with one out', () => {
    const both = watcher(entrants(16, true));
    both.standings(standings(16, 10, outs(2, 15, 9), { 0: 1, 1: 1 }, 0));
    expect(both.unlocked).toEqual(
      expect.arrayContaining(['ROYALE_SIDE_BY_SIDE', 'ROYALE_FINAL_FIVE']),
    );
    expect(both.unlocked).not.toContain('ROYALE_WIN');
    expect(both.stats.players_outlasted).toBe(14);

    const alone = watcher(entrants(16, true));
    // The person out in round 5, their partner winning on: the person outlasted those out before.
    alone.standings(standings(16, 5, { ...outs(12, 15, 4), 0: { round: 5, by: 'failed' } }));
    expect(alone.done).toBe(false);
    alone.standings(
      standings(
        16,
        10,
        { ...outs(2, 15, 9), ...outs(12, 15, 4), 0: { round: 5, by: 'failed' } },
        { 0: 1, 1: 1 },
        1,
      ),
    );
    expect(alone.done).toBe(true);
    expect(alone.unlocked).not.toContain('ROYALE_SIDE_BY_SIDE');
    expect(alone.stats.players_outlasted).toBe(4);
  });

  it('read a duo’s last few by teams', () => {
    // Three teams left, the person's among them.
    const three = watcher(entrants(16, true));
    three.standings(standings(16, 8, outs(6, 15, 7)));
    expect(three.unlocked).toContain('ROYALE_FINAL_FIVE');
    // Four teams left.
    const four = watcher(entrants(16, true));
    four.standings(standings(16, 8, outs(8, 15, 7)));
    expect(four.unlocked).not.toContain('ROYALE_FINAL_FIVE');
  });

  it('are Among friends only with another person in the game', () => {
    const players = entrants();
    players[5] = { isBot: false };
    const friends = watcher(players);
    friends.standings(standings(16, 6, { ...outs(1, 15, 5), 0: { round: 6, by: 'cut' } }));
    expect(friends.unlocked).toContain('AMONG_FRIENDS');
    const alone = watcher();
    alone.standings(standings(16, 6, { ...outs(1, 15, 5), 0: { round: 6, by: 'cut' } }));
    expect(alone.unlocked).not.toContain('AMONG_FRIENDS');
  });
});

/** Three islands in a row, player 0's, 1's and 2's: the battlefield of round 4. */
function battle(): MatchState {
  const state = stateFromAscii('1111.2222.3333');
  state.round = 4;
  return state;
}

function phase(name: Phase): MatchEvent {
  return {
    kind: 'phase_changed',
    tick: 0,
    phase: name,
    round: 1,
    phaseEndTick: 1000,
    pendingPhase: null,
  };
}

let nextShot = 1;
function fire(
  royale: RoyaleAchievementWatcher,
  board: { id: number; kind: 'home' | 'battlefield'; members: number[] },
  state: MatchState,
  owner: number,
  destroyed: number[],
): void {
  const shot: Shot = {
    id: nextShot++,
    cannonId: 0,
    owner,
    kind: 'cannon',
    cost: 3,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    launchTick: 0,
    impactTick: 10,
  };
  royale.observe(board, state, [{ kind: 'shot_fired', tick: 0, shot }]);
  for (const tile of destroyed) state.structure[tile] = Structure.Empty;
  royale.observe(board, state, [
    { kind: 'shot_impact', tick: 10, shotId: shot.id, x: 0, y: 0, destroyed },
  ]);
}

describe('a battle royale’s boards', () => {
  it('count versus play’s feats for the person’s seat, wherever it sits', () => {
    const royale = watcher();
    // The person sits second on this battlefield, beside players 9 and 4.
    const field = { id: 7, kind: 'battlefield' as const, members: [9, 0, 4] };
    const state = battle();
    royale.observe(field, state, [phase('combat')]);
    fire(royale, field, state, 1, [0, 1]);
    expect(royale.stats.walls_destroyed).toBe(2);
    // Player 9's walls, by seat 0's shots, are not the person's.
    fire(royale, field, state, 0, [10]);
    expect(royale.stats.walls_destroyed).toBe(2);
  });

  it('read Lights out from the standings: a rival out after the battle the person took most of', () => {
    const royale = watcher();
    const field = { id: 7, kind: 'battlefield' as const, members: [0, 9, 4] };
    const state = battle();
    royale.observe(field, state, [phase('combat')]);
    fire(royale, field, state, 0, [5, 6]);
    fire(royale, field, state, 2, [7]);
    // The standings in effect before the release, the round before's.
    royale.standings(standings(16, 3, {}));
    // Player 4 out too, whose walls the person never touched.
    royale.standings(
      standings(16, 4, { 9: { round: 4, by: 'failed' }, 4: { round: 4, by: 'cut' } }),
    );
    expect(royale.unlocked).toContain('LIGHTS_OUT');
  });

  it('read Lights out from the battle’s own round, never from an earlier one', () => {
    const royale = watcher();
    const field = { id: 7, kind: 'battlefield' as const, members: [0, 9, 4] };
    const state = battle();
    royale.observe(field, state, [phase('combat')]);
    fire(royale, field, state, 0, [5, 6]);
    // The standings before the release still say round 3's, then round 4's arrive.
    royale.standings(standings(16, 3, {}));
    royale.standings(standings(16, 5, { 9: { round: 5, by: 'failed' } }));
    expect(royale.unlocked).not.toContain('LIGHTS_OUT');
  });

  it('read Cold shoulder from a rival failing after the person froze their tile', () => {
    const royale = watcher();
    const field = { id: 7, kind: 'battlefield' as const, members: [0, 9, 4] };
    const state = battle();
    royale.observe(field, state, [
      phase('combat'),
      { kind: 'tile_frozen', tick: 0, shotId: 0, owner: 0, tile: 6 },
    ]);
    royale.standings(standings(16, 4, { 9: { round: 4, by: 'failed' } }));
    expect(royale.unlocked).toContain('COLD_SHOULDER');
  });

  it('keep Rock solid’s towers as they move from board to board with new ids', () => {
    const royale = watcher();
    const placed = (cannonId: number): MatchEvent => ({
      kind: 'cannon_placed',
      tick: 0,
      player: 0,
      cannonId,
      x: 0,
      y: 0,
      cannonKind: 'fortified',
      cannonCost: 2,
      wallsCovered: 2,
    });
    // Two towers bought on one home board, the third on the next, every gun numbered afresh.
    const first = stateFromAscii('kk.kk.kk\nkk.kk.kk');
    royale.observe({ id: 1, kind: 'home', members: [0] }, first, [placed(0), placed(1)]);
    expect(royale.unlocked).not.toContain('ROCK_SOLID');
    const second = stateFromAscii('kk.kk.kk\nkk.kk.kk');
    second.cannons.reverse().forEach((c, i) => (c.id = i));
    royale.observe({ id: 2, kind: 'home', members: [0] }, second, [placed(0)]);
    expect(royale.unlocked).toContain('ROCK_SOLID');
  });

  it('count nothing on a board the person is not on', () => {
    const royale = watcher();
    const watched = { id: 3, kind: 'battlefield' as const, members: [5, 6, 7] };
    const state = battle();
    royale.observe(watched, state, [phase('combat')]);
    fire(royale, watched, state, 0, [5]);
    expect(royale.stats.walls_destroyed).toBe(0);
  });
});
