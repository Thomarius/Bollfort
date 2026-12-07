/**
 * A battle royale's spectating (docs/BATTLE_ROYALE.md §8, protocol 61): a person who is out
 * watches a player still in, from that player's side — their island while building, their
 * battlefield in battle — and may change whom at any time, the room sending the new player's board
 * to that page alone. Pure, tested.
 */

export interface Contender {
  id: number;
  isBot: boolean;
}

/**
 * Whom to watch first, or next when the one watched goes out (the user's, 2026-12-07): the leading
 * person still in, then the archnemesis, then the leader. `ranking` is those still in, best first.
 * In duos one spectates only once the whole team is out — a partner out alone watches the other
 * from the team's own boards (BATTLE_ROYALE §8.4) — so no teammate is ever still in to put first.
 */
export function firstToFollow(
  ranking: readonly { id: number }[],
  players: readonly Contender[],
  nemesis: number | null,
  you: number,
): number | null {
  const contenders = ranking.filter((r) => r.id !== you);
  const person = contenders.find((r) => players[r.id]?.isBot === false);
  if (person !== undefined) return person.id;
  if (nemesis !== null && contenders.some((r) => r.id === nemesis)) return nemesis;
  return contenders[0]?.id ?? null;
}

/** The player a step along the ranking from the one watched, round the ends; `step` ±1. */
export function stepFollowing(
  ranking: readonly { id: number }[],
  following: number | null,
  step: number,
): number | null {
  if (ranking.length === 0) return null;
  const at = ranking.findIndex((r) => r.id === following);
  if (at < 0) return ranking[0]?.id ?? null;
  const n = ranking.length;
  return ranking[(((at + step) % n) + n) % n]?.id ?? null;
}

/** People other than this one still in: what a host leaving is warned of. */
export function peopleStillIn(
  players: readonly (Contender & { out: unknown })[],
  you: number,
): number {
  return players.filter((p) => p.id !== you && !p.isBot && p.out === null).length;
}
