import type { ArtConfig, RoyaleConfig } from '@bollfort/config';
import { cutTarget, rank } from '@bollfort/royale';

import type { StandingPlayer } from './standings.js';

/**
 * A battle royale's leaderboard between build and cannon phase (docs/BATTLE_ROYALE.md §9.4): the
 * round just resolved — each side's points and what the round added, the places changing, the cut
 * line — before those below it go out, then the next round's line among those left. Pure, tested;
 * `RoyaleLeaderboard` draws it.
 */

/**
 * A member of a row's side, and whether they are out: before this round, at it, or not. In duos a
 * partner out while the team plays on is struck through at their name (the users' play,
 * 2026-12-09), from the start where it was an earlier round, with the round's outs where it is this.
 */
export interface LeaderboardMember {
  name: string;
  out: 'earlier' | 'now' | null;
}

/** One row: a player in Solo, a team in duos. */
export interface LeaderboardRow {
  /** The side's id: the player's in Solo, the team's in duos. */
  side: number;
  members: LeaderboardMember[];
  /** Points now, and what the round added. */
  score: number;
  gain: number;
  /**
   * Its place in last round's ranking and in this one, 1 the leader. A side whose castle fell is
   * ranked below every other, its place not shown.
   */
  before: number;
  after: number;
  /** The person's own side. */
  you: boolean;
  /** Below the cut line by points: out at the release. */
  cut: boolean;
  /**
   * Its castle fell this round, the whole side out: a row at the very bottom, marked Out, its
   * points a dash (the users' play, 2026-12-09), struck and folded away with the cut.
   */
  fell: boolean;
}

/**
 * Rows by side in the order shown, `gap` where ranks are left out between them, `more` for the
 * fallen beyond those shown (`Leaderboard.moreOut`).
 */
export type LeaderboardLayout = (number | 'gap' | 'more')[];

export interface Leaderboard {
  /** Every row either layout shows, best first. */
  rows: LeaderboardRow[];
  /** The rows as this round ranks them, the cut among them. */
  slid: LeaderboardLayout;
  /**
   * The rows once the cut are gone, round the next round's line (the users' test, 2026-12-08); the
   * same as `slid` in a round with no cut.
   */
  folded: LeaderboardLayout;
  /** The place after which this round's cut line falls; null in a round with no cut (`grace`). */
  lineAfter: number | null;
  /**
   * How many go out this round, by points and by a fallen castle: every row below the line, more
   * than the rows shown where many go.
   */
  cuts: number;
  /**
   * The next cut among those left, as it would fall were nobody to fail before it: the place after
   * which its line falls, how many it takes at most, and in how many rounds. Null where the game
   * ends this round.
   */
  next: { after: number; cuts: number; inRounds: number } | null;
  /** The rounds before the first cut: nobody goes out by points this round. */
  grace: boolean;
  /** Someone goes out this round, by points, a fallen castle or a partner's: so a strike. */
  outs: boolean;
  /** The fallen sides not shown, beyond `OUT_ROWS`: the `more` entry's count. */
  moreOut: number;
  /**
   * The person's side going out this round, its place of how many sides began the game: said
   * under the rows once they are struck, and kept after the fold takes the row away (the users'
   * test, 2026-12-14: going out was missed, the end card hidden under this board). Null else.
   */
  yourOut: { place: number; of: number; duos: boolean } | null;
}

/** The most rows shown below a cut line, the last row shown besides after a gap (the user's). */
const BELOW_LINE = 6;
/** The most fallen rows shown, the rest counted (the user's, 2026-12-09). */
const OUT_ROWS = 6;
/** The rows shown above a cut line. */
const ABOVE_LINE = 2;
/** The leaders, always shown. */
const TOP = 3;

interface Side {
  id: number;
  members: StandingPlayer[];
  score: number;
  lastPoints: number;
}

/** Each player a side of their own in Solo; in duos each team, its members in id order. */
function sides(players: readonly StandingPlayer[], keep: (p: StandingPlayer) => boolean): Side[] {
  const duos = players.some((p) => p.team !== undefined);
  const byTeam = new Map<number, StandingPlayer[]>();
  for (const p of players) {
    const team = duos ? (p.team ?? p.id) : p.id;
    byTeam.set(team, [...(byTeam.get(team) ?? []), p]);
  }
  return [...byTeam.entries()]
    .filter(([, members]) => members.some(keep))
    .map(([id, members]) => ({
      id,
      members,
      // Summed over every member, as the coordinator's ranking sums them (`Royale.standings`).
      score: members.reduce((n, m) => n + m.score, 0),
      lastPoints: members.reduce((n, m) => n + m.lastPoints, 0),
    }));
}

/**
 * The leaderboard of `round`, from the standings before it (`previous`, null where the page has
 * none: then nobody moves) and after it (`next`). The rows shown are only what matters, as there is
 * no time to scroll (the user's): the top three, the person's own row, and round each cut line two
 * above it and up to six below, the last row after a gap beyond — this round's line before the
 * fold, the next round's after it, always shown so the danger is seen coming (the users' test).
 * Those whose castle fell are rows below every other until the fold, so everyone going out stands
 * below the line together (the users' play, 2026-12-09).
 */
export function leaderboardRows(
  previous: readonly StandingPlayer[] | null,
  next: readonly StandingPlayer[],
  you: number,
  round: number,
  seed: number,
  royale: RoyaleConfig,
): Leaderboard {
  const outNow = (p: StandingPlayer, by: 'failed' | 'cut'): boolean =>
    p.out !== null && p.out.round === round && p.out.by === by;
  // Who began the round: in, as it began.
  const began = (p: StandingPlayer): boolean => p.out === null || p.out.round >= round;
  const all = sides(next, began);
  // A side fallen whole: every member out, none of them cut.
  const fallen = (s: Side): boolean =>
    s.members.every((m) => m.out !== null) && !s.members.some((m) => outNow(m, 'cut'));
  const ranked = rank(
    seed,
    round,
    all.filter((s) => !fallen(s)),
  );
  // Below every other, the person's own first so that it is among those shown.
  const fell = rank(seed, round, all.filter(fallen)).sort(
    (a, b) =>
      Number(b.members.some((m) => m.id === you)) - Number(a.members.some((m) => m.id === you)),
  );
  const beforeOrder =
    previous === null
      ? null
      : rank(
          seed,
          round - 1,
          sides(previous, (p) => p.out === null),
        ).map((s) => s.id);

  const rows: LeaderboardRow[] = [...ranked, ...fell].map((s, i) => ({
    side: s.id,
    members: s.members.map((m) => ({
      name: m.name,
      out: m.out === null ? null : m.out.round === round ? 'now' : 'earlier',
    })),
    score: s.score,
    gain: s.lastPoints,
    before: beforeOrder === null ? i + 1 : beforeOrder.indexOf(s.id) + 1 || i + 1,
    after: i + 1,
    you: s.members.some((m) => m.id === you),
    cut: s.members.some((m) => outNow(m, 'cut')),
    fell: i >= ranked.length,
  }));

  const grace = round <= royale.graceRounds;
  // The cut rank last of the ranked, the fallen below them, so those left are the rows above.
  const left = rows.filter((r) => !r.cut && !r.fell).length;
  // The next cut as `cutTarget` will draw it on those left, at least one of them staying.
  const nextRound = Math.max(round + 1, royale.graceRounds + 1);
  const keep = left <= 1 ? left : Math.max(1, cutTarget(royale, nextRound, left));
  const nextLine =
    left <= 1 ? null : { after: keep, cuts: left - keep, inRounds: nextRound - round };

  const mine = rows.findIndex((r) => r.you);
  /** A layout of the first `count` rows: the leaders, one's own, round the line after `line`. */
  const layout = (count: number, line: number | null): LeaderboardLayout => {
    const shown = new Set<number>();
    const take = (from: number, to: number): void => {
      for (let i = Math.max(0, from); i <= Math.min(count - 1, to); i++) shown.add(i);
    };
    take(0, TOP - 1);
    if (mine >= 0) take(mine, mine);
    if (line !== null) {
      take(line - ABOVE_LINE, line + BELOW_LINE - 1);
      take(count - 1, count - 1);
    }
    const picked: LeaderboardLayout = [];
    let last = -1;
    for (const i of [...shown].sort((a, b) => a - b)) {
      if (i > last + 1) picked.push('gap');
      picked.push((rows[i] as LeaderboardRow).side);
      last = i;
    }
    if (last < count - 1) picked.push('gap');
    return picked;
  };
  const folded = layout(left, nextLine?.after ?? null);
  const shownOut = Math.min(fell.length, OUT_ROWS);
  const fellRows: LeaderboardLayout = rows
    .slice(ranked.length, ranked.length + shownOut)
    .map((r) => r.side);
  if (fell.length > shownOut) fellRows.push('more');
  const slid = [...(grace ? folded : layout(ranked.length, left)), ...fellRows];
  const used = new Set([...slid, ...folded]);

  return {
    rows: rows.filter((r) => used.has(r.side)),
    slid,
    folded,
    lineAfter: grace ? null : left,
    cuts: rows.length - left,
    next: nextLine,
    grace,
    outs: rows.some((r) => r.cut || r.fell || r.members.some((m) => m.out === 'now')),
    moreOut: fell.length - shownOut,
    yourOut: yourOut(next, you, round),
  };
}

/** The person's side out at `round`: every member out, the last of them at this round. */
function yourOut(
  players: readonly StandingPlayer[],
  you: number,
  round: number,
): Leaderboard['yourOut'] {
  const all = sides(players, () => true);
  const mine = all.find((s) => s.members.some((m) => m.id === you));
  if (mine === undefined || mine.members.some((m) => m.out === null)) return null;
  if (!mine.members.some((m) => m.out?.round === round)) return null;
  const place = mine.members.find((m) => m.place !== null)?.place ?? null;
  if (place === null) return null;
  return { place, of: all.length, duos: players.some((p) => p.team !== undefined) };
}

/** Where the leaderboard's animation stands, by its steps (`art.royaleStandings`). */
export interface LeaderboardMoment {
  /** The counting's share done, 0 to 1. */
  count: number;
  /** The rows in their new places, the slide begun. */
  slid: boolean;
  /** This round's cut line down, the rows below it red. */
  line: boolean;
  /** The rows going out, and the names of partners out, struck through and fading. */
  struck: boolean;
  /** The cut gone, the rows round the next round's line, and that line down. */
  folded: boolean;
}

/**
 * The animation `elapsedMs` into it (§9.4): the rows appear in last round's order, the totals
 * count up, the rows slide, the line drops, the cut are struck through, then fold away as the next
 * round's line drops, and all is held. A round with no cut drops the next line after the slide, or,
 * where someone goes out all the same (`outs`, a castle fallen), strikes them as the slide ends and
 * folds them away a step later, in place of the hold (the users' play, 2026-12-09). `animate` false
 * (reduced motion, a page come back mid-way) is the final state at once.
 */
export function leaderboardMoment(
  elapsedMs: number,
  steps: ArtConfig['royaleStandings'],
  grace: boolean,
  animate: boolean,
  outs = false,
): LeaderboardMoment {
  const strikes = !grace || outs;
  if (!animate) return { count: 1, slid: true, line: !grace, struck: strikes, folded: true };
  const counting = elapsedMs - steps.appearMs;
  const slideAt = steps.appearMs + steps.countMs;
  const lineAt = slideAt + steps.slideMs;
  const strikeAt = lineAt + steps.lineMs;
  const foldAt = strikeAt + steps.strikeMs;
  return {
    count:
      steps.countMs === 0
        ? counting >= 0
          ? 1
          : 0
        : Math.min(1, Math.max(0, counting / steps.countMs)),
    slid: elapsedMs >= slideAt,
    line: !grace && elapsedMs >= lineAt,
    struck: strikes && elapsedMs >= (grace ? lineAt : strikeAt),
    folded: elapsedMs >= (grace ? (outs ? lineAt + steps.strikeMs : lineAt) : foldAt),
  };
}
