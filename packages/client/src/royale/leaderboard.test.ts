import { defaultConfigBundle } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import {
  leaderboardMoment,
  leaderboardRows,
  type LeaderboardLayout,
  type LeaderboardRow,
} from './leaderboard.js';
import type { StandingPlayer } from './standings.js';

/** Players with these points, each having gained `gains[i]` this round (none unless given). */
function field(scores: number[], gains: number[] = []): StandingPlayer[] {
  return scores.map((score, id) => ({
    id,
    name: `p${id}`,
    score,
    lastPoints: gains[id] ?? 0,
    out: null,
    place: null,
  }));
}

/** The same players as they stood before the round: its gains taken off. */
function before(next: readonly StandingPlayer[]): StandingPlayer[] {
  return next.map((p) => ({ ...p, score: p.score - p.lastPoints, lastPoints: 0 }));
}

function out(p: StandingPlayer, round: number, by: 'failed' | 'cut'): StandingPlayer {
  return { ...p, out: { round, by }, place: 9 };
}

/** A layout's sides in order, `…` for a gap. */
const sides = (layout: LeaderboardLayout): (number | '…' | 'more')[] =>
  layout.map((e) => (e === 'gap' ? '…' : e));

/** The battle royale's rules: three rounds' grace, a quarter cut. */
const royale = defaultConfigBundle.royale;

describe("a battle royale's leaderboard (§9.4)", () => {
  it('shows every row of a small field, the places before and after, and nobody out in grace', () => {
    // p0 led, p2 last; p2 overtakes everyone this round.
    const next = field([500, 450, 520, 300], [100, 100, 300, 50]);
    const board = leaderboardRows(before(next), next, 3, 2, 1, royale);
    expect(board.grace).toBe(true);
    expect(board.lineAfter).toBeNull();
    expect(sides(board.slid)).toEqual([2, 0, 1, 3]);
    expect(board.folded).toEqual(board.slid);
    // Round 4 the first cut: of four, the lowest.
    expect(board.next).toEqual({ after: 3, cuts: 1, inRounds: 2 });
    const p2 = board.rows[0] as LeaderboardRow;
    expect(p2).toMatchObject({ before: 4, after: 1, score: 520, gain: 300, you: false });
    expect(board.rows[3]).toMatchObject({ side: 3, you: true, before: 3, after: 4 });
    expect(board.outs).toBe(false);
  });

  it('shows the top three, one’s own row and round the cut line, then round the next one', () => {
    // Twenty players, 20 points apart; the four lowest cut, two others fallen.
    const scores = Array.from({ length: 20 }, (_, i) => 1000 - i * 20);
    let next = field(scores);
    next = next.map((p) => (p.id >= 16 ? out(p, 5, 'cut') : p));
    next[7] = out(next[7] as StandingPlayer, 5, 'failed');
    next[8] = out(next[8] as StandingPlayer, 5, 'failed');
    // Before the round, everyone in.
    const board = leaderboardRows(before(field(scores)), next, 10, 5, 1, royale);
    expect(board.grace).toBe(false);
    // Ranked without the fallen: 18 rows, the line after the 14th; p10 is 9th. The fallen below
    // every other, under the line with the cut (the users' play, 2026-12-09).
    expect(sides(board.slid)).toEqual([0, 1, 2, '…', 10, '…', 14, 15, 16, 17, 18, 19, 7, 8]);
    expect(board.lineAfter).toBe(14);
    expect(board.cuts).toBe(6);
    expect(board.rows.filter((r) => r.cut).map((r) => r.side)).toEqual([16, 17, 18, 19]);
    expect(board.rows.filter((r) => r.fell).map((r) => r.side)).toEqual([7, 8]);
    // In last round's order before the slide: p7 was eighth.
    expect(board.rows.find((r) => r.side === 7)).toMatchObject({ before: 8, after: 19 });
    // Fourteen left, the next cut three of them: the line after the 11th.
    expect(board.next).toEqual({ after: 11, cuts: 3, inRounds: 1 });
    expect(sides(board.folded)).toEqual([0, 1, 2, '…', 10, 11, 12, 13, 14, 15]);
    expect(board.outs).toBe(true);
    expect(board.moreOut).toBe(0);
  });

  it('in a round with no cut, ranks the fallen at the bottom and folds them away', () => {
    const next = field([500, 400, 300, 200, 100]);
    next[1] = out(next[1] as StandingPlayer, 2, 'failed');
    const board = leaderboardRows(before(next), next, 4, 2, 1, royale);
    expect(board.grace).toBe(true);
    expect(board.lineAfter).toBeNull();
    expect(sides(board.slid)).toEqual([0, 2, 3, 4, 1]);
    expect(sides(board.folded)).toEqual([0, 2, 3, 4]);
    expect(board.rows.find((r) => r.side === 1)).toMatchObject({ fell: true, cut: false });
    expect(board.outs).toBe(true);
  });

  it('shows six fallen rows at most, the person’s own among them, the rest counted', () => {
    const next = field(Array.from({ length: 12 }, (_, i) => 1000 - i * 10));
    const failed = next.map((p) => (p.id >= 3 ? out(p, 2, 'failed') : p));
    const board = leaderboardRows(before(failed), failed, 11, 2, 1, royale);
    expect(sides(board.slid)).toEqual([0, 1, 2, 11, 3, 4, 5, 6, 7, 'more']);
    expect(board.moreOut).toBe(3);
    expect(board.rows.find((r) => r.side === 11)).toMatchObject({ you: true, fell: true });
  });

  it('leaves out those out before the round, and a person out has no own rows', () => {
    const next = field([900, 800, 700, 600, 500, 400]);
    next[5] = out(next[5] as StandingPlayer, 3, 'cut');
    next[4] = out(next[4] as StandingPlayer, 4, 'cut');
    const board = leaderboardRows(before(next), next, 5, 4, 1, royale);
    expect(sides(board.slid)).toEqual([0, 1, 2, 3, 4]);
    expect(board.lineAfter).toBe(4);
    expect(sides(board.folded)).toEqual([0, 1, 2, 3]);
    expect(board.rows.some((r) => r.you)).toBe(false);
  });

  it('in duos, a row a team with its points summed, a partner out marked at their name', () => {
    const next: StandingPlayer[] = [
      { id: 0, name: 'Ada', score: 300, lastPoints: 100, out: null, place: null, team: 0 },
      {
        id: 1,
        name: 'Bo',
        score: 200,
        lastPoints: 0,
        out: { round: 5, by: 'failed' },
        place: null,
        team: 0,
      },
      { id: 2, name: 'Cy', score: 100, lastPoints: 50, out: null, place: null, team: 1 },
      { id: 3, name: 'Di', score: 100, lastPoints: 50, out: null, place: null, team: 1 },
      {
        id: 4,
        name: 'Ed',
        score: 50,
        lastPoints: 0,
        out: { round: 5, by: 'failed' },
        place: 3,
        team: 2,
      },
      {
        id: 5,
        name: 'Fa',
        score: 40,
        lastPoints: 0,
        out: { round: 5, by: 'failed' },
        place: 3,
        team: 2,
      },
    ];
    const board = leaderboardRows(before(next), next, 2, 5, 1, royale);
    expect(board.rows).toHaveLength(3);
    expect(board.rows[0]).toMatchObject({
      side: 0,
      members: [
        { name: 'Ada', out: null },
        { name: 'Bo', out: 'now' },
      ],
      score: 500,
      fell: false,
    });
    expect(board.rows[1]).toMatchObject({
      side: 1,
      members: [
        { name: 'Cy', out: null },
        { name: 'Di', out: null },
      ],
      score: 200,
      you: true,
    });
    // A team fallen whole is one row at the bottom.
    expect(board.rows[2]).toMatchObject({ side: 2, fell: true, cut: false });
    expect(sides(board.slid)).toEqual([0, 1, 2]);
    expect(sides(board.folded)).toEqual([0, 1]);
    // Two teams left: the next cut leaves one, which ends the game.
    expect(board.next).toEqual({ after: 1, cuts: 1, inRounds: 1 });
  });

  it('says the person’s side out only in the round it goes, in duos only once both are', () => {
    const next = field([900, 800, 700, 600, 500, 400]);
    next[5] = out(next[5] as StandingPlayer, 3, 'cut');
    next[4] = out(next[4] as StandingPlayer, 4, 'cut');
    expect(leaderboardRows(before(next), next, 4, 4, 1, royale).yourOut).toEqual({
      place: 9,
      of: 6,
      duos: false,
    });
    // Out a round before, in, or watching: nothing to say.
    expect(leaderboardRows(before(next), next, 5, 4, 1, royale).yourOut).toBeNull();
    expect(leaderboardRows(before(next), next, 0, 4, 1, royale).yourOut).toBeNull();

    const pair = (a: StandingPlayer['out'], b: StandingPlayer['out']): StandingPlayer[] => [
      { id: 0, name: 'Ada', score: 300, lastPoints: 0, out: a, place: a && b ? 2 : null, team: 0 },
      { id: 1, name: 'Bo', score: 200, lastPoints: 0, out: b, place: a && b ? 2 : null, team: 0 },
      { id: 2, name: 'Cy', score: 900, lastPoints: 0, out: null, place: null, team: 1 },
      { id: 3, name: 'Di', score: 900, lastPoints: 0, out: null, place: null, team: 1 },
    ];
    const fell = { round: 5, by: 'failed' as const };
    // A partner out alone: the team plays on.
    expect(leaderboardRows(null, pair(null, fell), 0, 5, 1, royale).yourOut).toBeNull();
    expect(leaderboardRows(null, pair(fell, null), 0, 5, 1, royale).yourOut).toBeNull();
    // The partner fallen earlier, the person now: the team is out, placed among teams.
    const both = pair({ round: 3, by: 'failed' }, fell);
    expect(leaderboardRows(null, both, 0, 5, 1, royale).yourOut).toEqual({
      place: 2,
      of: 2,
      duos: true,
    });
  });

  it('keeps every row in place where the page has no standings from before', () => {
    const next = field([100, 300, 200], [100, 300, 200]);
    const board = leaderboardRows(null, next, 0, 2, 1, royale);
    for (const row of board.rows) expect(row.before).toBe(row.after);
  });

  it('shows the leader the coming cut before it begins (the users’ test)', () => {
    // Thirty-two in round 1, the person first: the first cut, after round 4, takes eight.
    const next = field(Array.from({ length: 32 }, (_, i) => 1000 - i * 10));
    const board = leaderboardRows(before(next), next, 0, 1, 1, royale);
    expect(board.next).toEqual({ after: 24, cuts: 8, inRounds: 3 });
    // Two above the line, six below it, the last after a gap.
    expect(sides(board.folded)).toEqual([0, 1, 2, '…', 22, 23, 24, 25, 26, 27, 28, 29, '…', 31]);
  });

  it('draws no next line where the game ends', () => {
    const next = field([300, 200]);
    next[1] = out(next[1] as StandingPlayer, 5, 'cut');
    expect(leaderboardRows(before(next), next, 0, 5, 1, royale).next).toBeNull();
  });
});

describe("the leaderboard's animation", () => {
  const steps = defaultConfigBundle.art.royaleStandings;

  it('plays its steps in turn, the short version the next line after the slide', () => {
    const at = (ms: number, grace = false) => leaderboardMoment(ms, steps, grace, true);
    expect(at(0)).toEqual({ count: 0, slid: false, line: false, struck: false, folded: false });
    expect(at(steps.appearMs + steps.countMs / 2).count).toBeCloseTo(0.5);
    const slideAt = steps.appearMs + steps.countMs;
    expect(at(slideAt)).toEqual({
      count: 1,
      slid: true,
      line: false,
      struck: false,
      folded: false,
    });
    expect(at(slideAt + steps.slideMs).line).toBe(true);
    const strikeAt = slideAt + steps.slideMs + steps.lineMs;
    expect(at(strikeAt)).toMatchObject({ struck: true, folded: false });
    expect(at(strikeAt + steps.strikeMs).folded).toBe(true);
    // With no cut, the next round's line comes after the slide.
    expect(at(slideAt + steps.slideMs - 1, true).folded).toBe(false);
    expect(at(slideAt + steps.slideMs, true).folded).toBe(true);
    expect(at(60_000, true)).toEqual({
      count: 1,
      slid: true,
      line: false,
      struck: false,
      folded: true,
    });
  });

  it('strikes the fallen in a round with no cut after the slide, and folds them a step later', () => {
    const at = (ms: number) => leaderboardMoment(ms, steps, true, true, true);
    const slidAt = steps.appearMs + steps.countMs + steps.slideMs;
    expect(at(slidAt - 1)).toMatchObject({ struck: false, folded: false, line: false });
    expect(at(slidAt)).toMatchObject({ struck: true, folded: false, line: false });
    expect(at(slidAt + steps.strikeMs)).toMatchObject({ struck: true, folded: true });
    expect(leaderboardMoment(0, steps, true, false, true).struck).toBe(true);
    expect(leaderboardMoment(0, steps, true, false, false).struck).toBe(false);
  });

  it('is its final state at once without the animation', () => {
    expect(leaderboardMoment(0, steps, false, false)).toEqual({
      count: 1,
      slid: true,
      line: true,
      struck: true,
      folded: true,
    });
  });
});
