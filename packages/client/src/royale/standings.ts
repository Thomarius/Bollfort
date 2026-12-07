import type { RoyaleConfig } from '@bollfort/config';
import { cutTarget, rank, type OutBy } from '@bollfort/royale';

/**
 * A battle royale's standings as the HUD shows them (docs/BATTLE_ROYALE.md §6.3): nobody else is
 * seen while building, so the standings are the mode's tension — one's rank among those left,
 * how many are left, the cut line, and who went out last. Pure, tested.
 */

export interface StandingPlayer {
  id: number;
  name: string;
  score: number;
  lastPoints: number;
  out: { round: number; by: OutBy } | null;
  place: number | null;
}

export interface Standings {
  /** The player's rank among those still in, 1 the leader; their place once out. */
  rank: number;
  alive: number;
  total: number;
  /** How many at most go out at this round's resolution, Sudden Death's knockouts among them. */
  cut: number;
  /** Below the cut line as the points stand. */
  danger: boolean;
  /** Who went out at the last round resolved, worst first. */
  lastOut: { name: string; by: OutBy }[];
  /** Out, or the game over: the player's place and points. */
  final: { place: number; score: number; won: boolean } | null;
  /** The archnemesis, where the table has one: his rank among those left, or null once out. */
  nemesis: { name: string; rank: number | null } | null;
  /** Whether anyone's points differ yet: before, a rank is only the draw that breaks ties. */
  scored: boolean;
  /** Those still in, best first: for the next battle's card. */
  ranking: { id: number; name: string; score: number }[];
}

export function standingsFor(
  players: readonly StandingPlayer[],
  you: number,
  round: number,
  seed: number,
  royale: RoyaleConfig,
  over: boolean,
  nemesis: number | null = null,
): Standings {
  const alive = players.filter((p) => p.out === null);
  const ranked = rank(seed, round, alive);
  const me = players[you];
  const cut = alive.length - cutTarget(royale, round, alive.length);
  const at = ranked.findIndex((p) => p.id === you);
  const lastRound = Math.max(-1, ...players.map((p) => p.out?.round ?? -1));
  const lastOut = players
    .filter((p) => p.out !== null && p.out.round === lastRound)
    .sort((a, b) => (b.place ?? 0) - (a.place ?? 0))
    .map((p) => ({ name: p.name, by: (p.out as { by: OutBy }).by }));
  const final =
    me !== undefined && (me.out !== null || over) && me.place !== null
      ? { place: me.place, score: me.score, won: me.place === 1 }
      : null;
  return {
    rank: at >= 0 ? at + 1 : (me?.place ?? players.length),
    alive: alive.length,
    total: players.length,
    cut: Math.max(0, cut),
    danger: at >= 0 && cut > 0 && at >= alive.length - cut,
    lastOut,
    final,
    nemesis: nemesisOf(players, ranked, nemesis),
    scored: alive.some((p) => p.score !== alive[0]?.score),
    ranking: ranked.map((p) => ({ id: p.id, name: p.name, score: p.score })),
  };
}

function nemesisOf(
  players: readonly StandingPlayer[],
  ranked: readonly StandingPlayer[],
  id: number | null,
): Standings['nemesis'] {
  const player = id === null ? undefined : players[id];
  if (player === undefined) return null;
  const at = ranked.findIndex((p) => p.id === id);
  return { name: player.name, rank: at >= 0 ? at + 1 : null };
}
