import type { RoyaleConfig } from '@bollfort/config';
import { cutTarget, rank, type OutBy } from '@bollfort/royale';

/**
 * A battle royale's standings as the HUD shows them (docs/BATTLE_ROYALE.md §6.3): nobody else is
 * seen while building, so the standings are the mode's tension — one's rank among those left,
 * how many are left, the cut line, and who went out last. In duos all of it by team (§8.1): a
 * team ranks by its members' points summed, an out partner's kept, is in while a member is, and is
 * cut and placed whole. Pure, tested.
 */

export interface StandingPlayer {
  id: number;
  name: string;
  score: number;
  lastPoints: number;
  out: { round: number; by: OutBy } | null;
  place: number | null;
  /** In duos, the player's team; absent in Solo. */
  team?: number;
}

/**
 * Why the person's game ended, for the end card (the users' test, 2026-12-08): out alone in Solo,
 * cut or fallen; in duos the team cut, or its last castle fallen — one's own, the partner's, or
 * both at once.
 */
export type WhyOut =
  'cut' | 'failed' | 'teamCut' | 'teamFailedYou' | 'teamFailedPartner' | 'teamFailedBoth';

export interface Standings {
  /** Teams of two: every count below is of teams. */
  duos: boolean;
  /** The player's rank among those still in, 1 the leader; their place once out. */
  rank: number;
  alive: number;
  total: number;
  /** How many at most go out at this round's resolution, Sudden Death's knockouts among them. */
  cut: number;
  /** Below the cut line as the points stand. */
  danger: boolean;
  /** Who went out at the last round resolved, worst first: in duos a team's names together. */
  lastOut: { name: string; by: OutBy }[];
  /** Out, or the game over: the player's place and points — in duos the team's — and why. */
  final: { place: number; score: number; won: boolean; why: WhyOut | null } | null;
  /** The archnemesis, where the table has one: his rank among those left, or null once out. */
  nemesis: { name: string; rank: number | null } | null;
  /** Whether anyone's points differ yet: before, a rank is only the draw that breaks ties. */
  scored: boolean;
  /**
   * The players still in, best first, each with their rank — in duos their team's, a team's
   * members together: for the banners over the islands and whom to watch.
   */
  ranking: { id: number; name: string; score: number; rank: number }[];
}

/** A team as the standings read it: its members, and its points summed. */
interface Side {
  id: number;
  members: StandingPlayer[];
  score: number;
  lastPoints: number;
  out: { round: number; by: OutBy } | null;
  place: number | null;
}

/** Each player a side of their own in Solo; in duos each team, its members in id order. */
function sidesOf(players: readonly StandingPlayer[]): Side[] {
  const duos = players.some((p) => p.team !== undefined);
  const byTeam = new Map<number, StandingPlayer[]>();
  for (const p of players) {
    const team = duos ? (p.team ?? p.id) : p.id;
    byTeam.set(team, [...(byTeam.get(team) ?? []), p]);
  }
  return [...byTeam.entries()].map(([id, members]) => {
    // In while a member is; a team out takes the last member's way out, all with one place.
    const allOut = members.every((m) => m.out !== null);
    const last = members.reduce<StandingPlayer | undefined>(
      (latest, m) =>
        latest === undefined || (m.out?.round ?? 0) >= (latest.out?.round ?? 0) ? m : latest,
      undefined,
    );
    return {
      id,
      members,
      score: members.reduce((n, m) => n + m.score, 0),
      lastPoints: members.reduce((n, m) => n + (m.out === null ? m.lastPoints : 0), 0),
      out: allOut ? (last?.out ?? null) : null,
      place: members.find((m) => m.place !== null)?.place ?? null,
    };
  });
}

/**
 * A duo's partner going out while the team plays on (the users' test, 2026-12-08): the one still
 * in told to fight on, the one out that they now watch. Null in Solo, for nobody new, or once the
 * whole team is out, which the end card says. `team` is the person and their partner.
 */
export function partnerNotice(
  wasOut: ReadonlySet<number>,
  out: ReadonlySet<number>,
  you: number,
  team: readonly number[],
): 'partnerOut' | 'youOutAlone' | null {
  if (team.length < 2 || team.every((id) => out.has(id))) return null;
  if (out.has(you) && !wasOut.has(you)) return 'youOutAlone';
  if (team.some((id) => id !== you && out.has(id) && !wasOut.has(id))) return 'partnerOut';
  return null;
}

/** Why a side went out, as the person in it reads it; null for the winners. */
function whyOut(side: Side, you: number): WhyOut | null {
  if (side.place === 1 || side.out === null) return null;
  if (side.members.length === 1) return side.out.by;
  if (side.out.by === 'cut') return 'teamCut';
  // The castles that fell as the team went out: the round it went.
  const fell = side.members.filter(
    (m) => m.out?.round === side.out?.round && m.out?.by === 'failed',
  );
  if (fell.length > 1) return 'teamFailedBoth';
  return fell[0]?.id === you ? 'teamFailedYou' : 'teamFailedPartner';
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
  const duos = players.some((p) => p.team !== undefined);
  const sides = sidesOf(players);
  const sideOf = (player: number): Side | undefined =>
    sides.find((s) => s.members.some((m) => m.id === player));
  const alive = sides.filter((s) => s.out === null);
  const ranked = rank(seed, round, alive);
  const mine = sideOf(you);
  const cut = alive.length - cutTarget(royale, round, alive.length);
  const at = ranked.findIndex((s) => s === mine);
  const lastRound = Math.max(-1, ...sides.map((s) => s.out?.round ?? -1));
  const lastOut = sides
    .filter((s) => s.out !== null && s.out.round === lastRound)
    .sort((a, b) => (b.place ?? 0) - (a.place ?? 0))
    .map((s) => ({
      name: s.members.map((m) => m.name).join(' & '),
      by: (s.out as { by: OutBy }).by,
    }));
  const final =
    mine !== undefined && (mine.out !== null || over) && mine.place !== null
      ? { place: mine.place, score: mine.score, won: mine.place === 1, why: whyOut(mine, you) }
      : null;
  const nemesisSide = nemesis === null ? undefined : sideOf(nemesis);
  const nemesisAt = nemesisSide === undefined ? -1 : ranked.indexOf(nemesisSide);
  const nemesisPlayer = nemesis === null ? undefined : players[nemesis];
  return {
    duos,
    rank: at >= 0 ? at + 1 : (mine?.place ?? sides.length),
    alive: alive.length,
    total: sides.length,
    cut: Math.max(0, cut),
    danger: at >= 0 && cut > 0 && at >= alive.length - cut,
    lastOut,
    final,
    nemesis:
      nemesisPlayer === undefined
        ? null
        : { name: nemesisPlayer.name, rank: nemesisAt >= 0 ? nemesisAt + 1 : null },
    scored: alive.some((s) => s.score !== alive[0]?.score),
    ranking: ranked.flatMap((side, i) =>
      side.members
        .filter((m) => m.out === null)
        .map((m) => ({ id: m.id, name: m.name, score: m.score, rank: i + 1 })),
    ),
  };
}
