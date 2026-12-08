import type { ArtConfig } from '@bollfort/config';
import { rank } from '@bollfort/royale';

import type { StandingPlayer } from './standings.js';

/**
 * A battle royale's leaderboard between build and cannon phase (docs/BATTLE_ROYALE.md §9.4): the
 * round just resolved — each side's points and what the round added, the places changing, the cut
 * line — before those below it go out. Pure, tested; `RoyaleLeaderboard` draws it.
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

export interface Leaderboard {
  /** The rows shown, best first, `gap` where ranks are left out between them. */
  rows: (LeaderboardRow | 'gap')[];
  /** The place after which the cut line falls; null in a round with no cut (`grace`). */
  lineAfter: number | null;
  /** The rounds before the first cut: the short version, "nobody goes out". */
  grace: boolean;
  /** Whose castle fell this round, not ranked: in duos a partner out alone among them (§9.6). */
  fell: string[];
}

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
 * no time to scroll (the user's): the top three, the person's own ±2, and round the cut line two
 * either side — the last safe and the first cut — merged where they touch.
 */
export function leaderboardRows(
  previous: readonly StandingPlayer[] | null,
  next: readonly StandingPlayer[],
  you: number,
  round: number,
  seed: number,
  graceRounds: number,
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

  const cuts = rows.filter((r) => r.cut).length;
  const grace = round <= graceRounds;
  const firstCut = rows.length - cuts;
  const shown = new Set<number>();
  const take = (from: number, to: number): void => {
    for (let i = Math.max(0, from); i <= Math.min(rows.length - 1, to); i++) shown.add(i);
  };
  take(0, 2);
  const mine = rows.findIndex((r) => r.you);
  if (mine >= 0) take(mine - 2, mine + 2);
  if (!grace) take(firstCut - 2, firstCut + 1);
  const picked: (LeaderboardRow | 'gap')[] = [];
  let last = -1;
  for (const i of [...shown].sort((a, b) => a - b)) {
    if (i > last + 1) picked.push('gap');
    picked.push(rows[i] as LeaderboardRow);
    last = i;
  }
  if (last < rows.length - 1) picked.push('gap');

  return {
    rows: picked,
    lineAfter: grace ? null : firstCut,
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
  /** The cut line down, the rows below it red. */
  line: boolean;
  /** The cut rows and the fallen line struck through and fading. */
  struck: boolean;
}

/**
 * The animation `elapsedMs` into it (§9.4): the rows appear in last round's order, the totals
 * count up, the rows slide, the line drops, the cut are struck through, then all is held. The
 * short version stops after the slide; `animate` false (reduced motion, a page come back mid-way)
 * is the final state at once.
 */
export function leaderboardMoment(
  elapsedMs: number,
  steps: ArtConfig['royaleStandings'],
  grace: boolean,
  animate: boolean,
): LeaderboardMoment {
  if (!animate) return { count: 1, slid: true, line: !grace, struck: !grace };
  const counting = elapsedMs - steps.appearMs;
  const slideAt = steps.appearMs + steps.countMs;
  const lineAt = slideAt + steps.slideMs;
  const strikeAt = lineAt + steps.lineMs;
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
  };
}
