import type { RoyaleConfig } from '@bollfort/config';
import { rank, type OutBy } from '@bollfort/royale';

import { standingsFor, type StandingPlayer, type WhyOut } from './standings.js';

/**
 * A battle royale's results at its end (docs/BATTLE_ROYALE.md §12): the podium, everyone's place,
 * the person's rank round by round against the cut line, and a few highlights of their game — all
 * from the standings the page heard each round, so nothing more is sent. Pure, tested; the end
 * screen draws it (`EndScreen.royaleMarkup`).
 */

/** One round's standings as the page heard them. */
export interface HeardRound {
  round: number;
  players: readonly StandingPlayer[];
}

export interface ResultsMember {
  id: number;
  name: string;
  isBot: boolean;
  /** The person. */
  you: boolean;
}

/** A player in Solo, a team in duos, as it finished. */
export interface ResultsSide {
  id: number;
  members: ResultsMember[];
  score: number;
  /** 1 the winner; sides out together share a place. */
  place: number;
  /** How and when it went out; null for the winner. */
  out: { round: number; by: OutBy } | null;
  you: boolean;
}

/**
 * The person's rank after each round heard, 1 the best, against the line: how many sides stayed
 * after it. A round they were not ranked in (out, or fallen that round) is null.
 */
export interface RankChart {
  rounds: number[];
  you: (number | null)[];
  winner: (number | null)[];
  /** The sides still in after each round: those ranked below it went out. */
  staying: number[];
  /** The sides that began the game: the chart's depth. */
  sides: number;
}

export interface RoyaleResults {
  duos: boolean;
  won: boolean;
  /** The person's place, their team's in duos, and of how many. */
  place: number;
  total: number;
  why: WhyOut | null;
  /** The winner; null where nobody won, every last side out together. */
  winner: ResultsSide | null;
  /** The first three places, best first. */
  podium: ResultsSide[];
  /** Everyone, best first. */
  ranking: ResultsSide[];
  /** The rounds the game lasted. */
  rounds: number;
  /** The person's rounds: through the one they went out at, or every one for the winner. */
  roundsPlayed: number;
  chart: RankChart | null;
  /** The fewest points the person stood above those cut, and when; none for one never at risk. */
  closestCall: { round: number; margin: number } | null;
  /** The most points the person's side made in a round. */
  bestRound: { round: number; points: number } | null;
  /** The most places climbed from one round to the next. */
  biggestClimb: { round: number; places: number } | null;
}

interface Side {
  id: number;
  members: StandingPlayer[];
  score: number;
  lastPoints: number;
}

/** Each player a side of their own in Solo; in duos each team, its members in id order. */
function sidesOf(players: readonly StandingPlayer[]): Side[] {
  const duos = players.some((p) => p.team !== undefined);
  const byTeam = new Map<number, StandingPlayer[]>();
  for (const p of players) {
    const team = duos ? (p.team ?? p.id) : p.id;
    byTeam.set(team, [...(byTeam.get(team) ?? []), p]);
  }
  return [...byTeam.entries()].map(([id, members]) => ({
    id,
    members,
    score: members.reduce((n, m) => n + m.score, 0),
    lastPoints: members.reduce((n, m) => n + m.lastPoints, 0),
  }));
}

/** A side's way out: when its last member went, how; null while one is in. */
function sideOut(side: Side): { round: number; by: OutBy } | null {
  if (side.members.some((m) => m.out === null)) return null;
  let last: { round: number; by: OutBy } | null = null;
  for (const m of side.members)
    if (last === null || (m.out?.round ?? 0) >= last.round) last = m.out;
  return last;
}

export function royaleResults(
  heard: readonly HeardRound[],
  bots: ReadonlySet<number>,
  you: number,
  seed: number,
  royale: RoyaleConfig,
): RoyaleResults | null {
  const last = heard.at(-1);
  if (last === undefined) return null;
  const duos = last.players.some((p) => p.team !== undefined);
  const final = standingsFor(last.players, you, last.round, seed, royale, true).final;
  const finalSides = sidesOf(last.players);
  const mineId = finalSides.find((s) => s.members.some((m) => m.id === you))?.id ?? null;

  const ranking: ResultsSide[] = finalSides
    .map((s) => ({
      id: s.id,
      members: s.members.map((m) => ({
        id: m.id,
        name: m.name,
        isBot: bots.has(m.id),
        you: m.id === you,
      })),
      score: s.score,
      place: s.members.find((m) => m.place !== null)?.place ?? 1,
      out: sideOut(s),
      you: s.id === mineId,
    }))
    .sort((a, b) => a.place - b.place || b.score - a.score || a.id - b.id);
  const winner = ranking.find((s) => s.place === 1 && s.out === null) ?? null;

  // Round by round: the sides that began it, ranked as the leaderboard ranks them — those whose
  // castle fell that round apart, unranked — and how many stayed after it.
  const rounds = heard.filter((h) => h.round >= 1);
  const rankIn = (h: HeardRound, side: number | null): number | null => {
    const r = h.round;
    const began = sidesOf(h.players).filter((s) =>
      s.members.some((m) => m.out === null || m.out.round >= r),
    );
    const fell = (s: Side): boolean => {
      const out = sideOut(s);
      return out !== null && out.round === r && out.by === 'failed';
    };
    const order = rank(
      seed,
      r,
      began.filter((s) => !fell(s)),
    );
    const at = order.findIndex((s) => s.id === side);
    return at < 0 ? null : at + 1;
  };
  const stayingAfter = (h: HeardRound): number =>
    sidesOf(h.players).filter((s) => sideOut(s) === null).length;
  const chart: RankChart | null =
    rounds.length === 0
      ? null
      : {
          rounds: rounds.map((h) => h.round),
          you: rounds.map((h) => rankIn(h, mineId)),
          winner: rounds.map((h) => (winner === null ? null : rankIn(h, winner.id))),
          staying: rounds.map(stayingAfter),
          sides: finalSides.length,
        };

  // The highlights, from the person's side round by round.
  let closestCall: RoyaleResults['closestCall'] = null;
  let bestRound: RoyaleResults['bestRound'] = null;
  let biggestClimb: RoyaleResults['biggestClimb'] = null;
  let before: { round: number; rank: number | null } | null = null;
  for (const h of rounds) {
    const sides = sidesOf(h.players);
    const mine = sides.find((s) => s.id === mineId);
    if (mine === undefined) continue;
    const out = sideOut(mine);
    if (out !== null && out.round < h.round) break;
    if (bestRound === null || mine.lastPoints > bestRound.points) {
      if (mine.lastPoints > 0) bestRound = { round: h.round, points: mine.lastPoints };
    }
    // Through a cut, the gap down to the best of those it took.
    const cut = sides.filter((s) =>
      s.members.some((m) => m.out?.round === h.round && m.out.by === 'cut'),
    );
    if (out === null && cut.length > 0) {
      const margin = mine.score - Math.max(...cut.map((s) => s.score));
      if (closestCall === null || margin < closestCall.margin) {
        closestCall = { round: h.round, margin };
      }
    }
    const placed = rankIn(h, mineId);
    if (
      before !== null &&
      before.round === h.round - 1 &&
      before.rank !== null &&
      placed !== null
    ) {
      const places = before.rank - placed;
      if (places > 0 && (biggestClimb === null || places > biggestClimb.places)) {
        biggestClimb = { round: h.round, places };
      }
    }
    before = { round: h.round, rank: placed };
  }
  const mineFinal = ranking.find((s) => s.you);

  return {
    duos,
    won: final?.won ?? false,
    place: final?.place ?? mineFinal?.place ?? ranking.length,
    total: ranking.length,
    why: final?.why ?? null,
    winner,
    podium: ranking.slice(0, 3),
    ranking,
    rounds: last.round,
    roundsPlayed: mineFinal?.out?.round ?? last.round,
    chart,
    closestCall,
    bestRound,
    biggestClimb,
  };
}
