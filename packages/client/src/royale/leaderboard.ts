import type { ArtConfig, RoyaleConfig } from '@bollfort/config';
import { cutTarget, rank } from '@bollfort/royale';

import type { StandingPlayer } from './standings.js';

/**
 * A battle royale's leaderboard between build and cannon phase (docs/BATTLE_ROYALE.md §9.4): the
 * round just resolved — each side's points and what the round added, the places changing, the cut
 * line — before those below it go out, then the next round's line among those left. Pure, tested;
 * `RoyaleLeaderboard` draws it.
 */

/** One ranked row: a player in Solo, a team in duos. */
export interface LeaderboardRow {
  /** The side's id: the player's in Solo, the team's in duos. */
  side: number;
  names: string[];
  /** Points now, and what the round added. */
  score: number;
  gain: number;
  /** Its place in last round's ranking and in this one, 1 the leader. */
  before: number;
  after: number;
  /** The person's own side. */
  you: boolean;
  /** Below the cut line: out at the release. */
  cut: boolean;
  /** Duos: a member out, the other playing on (§9.6). */
  short: boolean;
}

/** Rows by side in the order shown, `gap` where ranks are left out between them. */
export type LeaderboardLayout = (number | 'gap')[];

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
  /** How many this round's cut takes: more than the rows shown below its line where many go. */
  cuts: number;
  /**
   * The next cut among those left, as it would fall were nobody to fail before it: the place after
   * which its line falls, how many it takes at most, and in how many rounds. Null where the game
   * ends this round.
   */
  next: { after: number; cuts: number; inRounds: number } | null;
  /** The rounds before the first cut: nobody goes out by points this round. */
  grace: boolean;
  /** Whose castle fell this round, not ranked: in duos a partner out alone among them (§9.6). */
  fell: string[];
}

/** The most rows shown below a cut line, the last row shown besides after a gap (the user's). */
const BELOW_LINE = 6;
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
  // A side fallen whole is no row: every member out, none of them cut.
  const fallen = (s: Side): boolean =>
    s.members.every((m) => m.out !== null) && !s.members.some((m) => outNow(m, 'cut'));
  const ranked = rank(
    seed,
    round,
    all.filter((s) => !fallen(s)),
  );
  const beforeOrder =
    previous === null
      ? null
      : rank(
          seed,
          round - 1,
          sides(previous, (p) => p.out === null),
        ).map((s) => s.id);

  const rows: LeaderboardRow[] = ranked.map((s, i) => ({
    side: s.id,
    names: s.members.map((m) => m.name),
    score: s.score,
    gain: s.lastPoints,
    before: beforeOrder === null ? i + 1 : beforeOrder.indexOf(s.id) + 1 || i + 1,
    after: i + 1,
    you: s.members.some((m) => m.id === you),
    cut: s.members.some((m) => outNow(m, 'cut')),
    short: s.members.length > 1 && s.members.some((m) => m.out !== null),
  }));

  const grace = round <= royale.graceRounds;
  // The cut rank last, so those left are the rows above them.
  const left = rows.length - rows.filter((r) => r.cut).length;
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
  const slid = grace ? folded : layout(rows.length, left);
  const used = new Set([...slid, ...folded]);

  return {
    rows: rows.filter((r) => used.has(r.side)),
    slid,
    folded,
    lineAfter: grace ? null : left,
    cuts: rows.length - left,
    next: nextLine,
    grace,
    fell: next.filter((p) => outNow(p, 'failed')).map((p) => p.name),
  };
}

/** Where the leaderboard's animation stands, by its steps (`art.royaleStandings`). */
export interface LeaderboardMoment {
  /** The counting's share done, 0 to 1. */
  count: number;
  /** The rows in their new places, the slide begun. */
  slid: boolean;
  /** This round's cut line down, the rows below it red. */
  line: boolean;
  /** The cut rows and the fallen line struck through and fading. */
  struck: boolean;
  /** The cut gone, the rows round the next round's line, and that line down. */
  folded: boolean;
}

/**
 * The animation `elapsedMs` into it (§9.4): the rows appear in last round's order, the totals
 * count up, the rows slide, the line drops, the cut are struck through, then fold away as the next
 * round's line drops, and all is held. A round with no cut drops the next line after the slide;
 * `animate` false (reduced motion, a page come back mid-way) is the final state at once.
 */
export function leaderboardMoment(
  elapsedMs: number,
  steps: ArtConfig['royaleStandings'],
  grace: boolean,
  animate: boolean,
): LeaderboardMoment {
  if (!animate) return { count: 1, slid: true, line: !grace, struck: !grace, folded: true };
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
    struck: !grace && elapsedMs >= strikeAt,
    folded: elapsedMs >= (grace ? lineAt : foldAt),
  };
}
