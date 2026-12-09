import { defaultConfigBundle } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { royaleResults, type HeardRound } from './results.js';
import type { StandingPlayer } from './standings.js';

const royale = defaultConfigBundle.royale;

/** A round heard: each player's points, the round's gain, and who went out how (and when). */
function heard(
  round: number,
  scores: number[],
  gains: number[],
  outs: Record<number, { round: number; by: 'failed' | 'cut'; place: number }> = {},
  teams: number[] | null = null,
): HeardRound {
  const players: StandingPlayer[] = scores.map((score, id) => {
    const out = outs[id];
    return {
      id,
      name: `p${id}`,
      score,
      lastPoints: gains[id] ?? 0,
      out: out === undefined ? null : { round: out.round, by: out.by },
      place: out?.place ?? null,
      ...(teams === null ? {} : { team: teams[id] as number }),
    };
  });
  return { round, players };
}

describe("a battle royale's results (§12)", () => {
  // Four players: p3 cut after round 2, p2's castle falls in round 3, p0 wins in round 4 over p1.
  const game: HeardRound[] = [
    heard(0, [0, 0, 0, 0], [0, 0, 0, 0]),
    heard(1, [100, 120, 90, 80], [100, 120, 90, 80]),
    heard(2, [210, 220, 200, 150], [110, 100, 110, 70], { 3: { round: 2, by: 'cut', place: 4 } }),
    heard(3, [330, 300, 200, 150], [120, 80, 0, 0], {
      3: { round: 2, by: 'cut', place: 4 },
      2: { round: 3, by: 'failed', place: 3 },
    }),
    heard(4, [480, 390, 200, 150], [150, 90, 0, 0], {
      3: { round: 2, by: 'cut', place: 4 },
      2: { round: 3, by: 'failed', place: 3 },
      1: { round: 4, by: 'cut', place: 2 },
    }),
  ];
  // The final standings name the winner's place.
  const last = game[4] as HeardRound;
  game[4] = {
    ...last,
    players: last.players.map((p) => (p.id === 0 ? { ...p, place: 1 } : p)),
  };

  it('ranks everyone by place, the podium the first three, the winner named', () => {
    const results = royaleResults(game, new Set([1, 2, 3]), 0, 1, royale);
    expect(results?.won).toBe(true);
    expect(results?.place).toBe(1);
    expect(results?.total).toBe(4);
    expect(results?.ranking.map((s) => [s.id, s.place])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect(results?.podium.map((s) => s.id)).toEqual([0, 1, 2]);
    expect(results?.winner?.id).toBe(0);
    expect(results?.ranking[1]?.members[0]).toEqual({ id: 1, name: 'p1', isBot: true, you: false });
    expect(results?.rounds).toBe(4);
    expect(results?.roundsPlayed).toBe(4);
  });

  it("charts the person's rank against those staying, and finds the highlights", () => {
    const results = royaleResults(game, new Set(), 0, 1, royale);
    // p0 second after round 1, then first; three stay after round 2, two after round 3, one after 4.
    expect(results?.chart).toEqual({
      rounds: [1, 2, 3, 4],
      you: [2, 2, 1, 1],
      winner: [2, 2, 1, 1],
      staying: [4, 3, 2, 1],
      sides: 4,
    });
    expect(results?.bestRound).toEqual({ round: 4, points: 150 });
    expect(results?.biggestClimb).toEqual({ round: 3, places: 1 });
    // Through the cut of round 2, 60 points over p3's 150; of round 4, 90 over p1's 390.
    expect(results?.closestCall).toEqual({ round: 2, margin: 60 });
  });

  it('for one out, their place and why, their rounds, and the fallen unranked in their round', () => {
    const results = royaleResults(game, new Set(), 2, 1, royale);
    expect(results?.won).toBe(false);
    expect(results?.place).toBe(3);
    expect(results?.why).toBe('failed');
    expect(results?.roundsPlayed).toBe(3);
    // Third, then fourth, then unranked as their castle fell; never ranked after.
    expect(results?.chart?.you).toEqual([3, 3, null, null]);
    expect(results?.closestCall).toEqual({ round: 2, margin: 50 });
  });

  it('in duos, a side a team: one podium of teams', () => {
    const teams = [0, 0, 1, 1];
    const duo: HeardRound[] = [
      heard(1, [100, 50, 60, 40], [100, 50, 60, 40], {}, teams),
      heard(
        2,
        [200, 120, 130, 80],
        [100, 70, 70, 40],
        { 2: { round: 2, by: 'cut', place: 2 }, 3: { round: 2, by: 'cut', place: 2 } },
        teams,
      ),
    ];
    const end = duo[1] as HeardRound;
    duo[1] = { ...end, players: end.players.map((p) => (p.team === 0 ? { ...p, place: 1 } : p)) };
    const results = royaleResults(duo, new Set(), 3, 1, royale);
    expect(results?.duos).toBe(true);
    expect(results?.total).toBe(2);
    expect(results?.podium.map((s) => [s.id, s.members.map((m) => m.name), s.score])).toEqual([
      [0, ['p0', 'p1'], 320],
      [1, ['p2', 'p3'], 210],
    ]);
    expect(results?.why).toBe('teamCut');
    expect(results?.place).toBe(2);
  });

  it('is nothing before any standings', () => {
    expect(royaleResults([], new Set(), 0, 1, royale)).toBeNull();
  });
});
