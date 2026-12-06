import type { RoyaleConfig, RoyaleGrouping } from '@bollfort/config';
import { streamFor } from '@bollfort/sim';

/**
 * A battle royale's rules between its boards (docs/BATTLE_ROYALE.md §1, §3): how many a round's
 * cut leaves, who ranks above whom, and who meets whom in the next battle. Pure, and drawn from
 * the seed alone, so every machine deals the same.
 */

/**
 * How many of the `n` who began a round may be left after its resolution: all of them in the
 * rounds before the first cut, otherwise `n − max(1, floor(cutShare × n))` — the "at least one"
 * because three kept at 75%, rounded, would stay three for good.
 */
export function cutTarget(royale: RoyaleConfig, round: number, n: number): number {
  if (round <= royale.graceRounds) return n;
  return Math.max(0, n - Math.max(1, Math.floor(royale.cutShare * n)));
}

/** A player as the ranking reads them. */
export interface Ranked {
  id: number;
  score: number;
  /** Points gained in the last round resolved. */
  lastPoints: number;
}

/**
 * The players best first: by points over the whole game, then the last round's points, then a
 * draw from the seed and the round (BATTLE_ROYALE §1). One round's gain alone is too noisy to rank
 * by — about 150 a round with a deviation of about 90.
 */
export function rank<T extends Ranked>(seed: number, round: number, players: readonly T[]): T[] {
  const draw = new Map<number, number>();
  const rng = streamFor(seed, 'royale-ties').fork(`round${round}`);
  for (const id of players.map((p) => p.id).sort((a, b) => a - b)) draw.set(id, rng.nextU32());
  return [...players].sort(
    (a, b) =>
      b.score - a.score ||
      b.lastPoints - a.lastPoints ||
      (draw.get(a.id) as number) - (draw.get(b.id) as number) ||
      a.id - b.id,
  );
}

/** Battlefield sizes for `n` players: as few battlefields as hold them, sizes differing by one. */
export function battlefieldSizes(n: number, most: number): number[] {
  if (n < 2) return [];
  const count = Math.ceil(n / most);
  const base = Math.floor(n / count);
  const larger = n % count;
  return Array.from({ length: count }, (_, i) => base + (i < larger ? 1 : 0));
}

/** Who met whom in the last battle: each player's opponents there. */
export type Opponents = ReadonlyMap<number, ReadonlySet<number>>;

/** Pairs in a group who met in the last battle. */
function repeats(group: readonly number[], met: Opponents): number {
  let count = 0;
  for (let a = 0; a < group.length; a++) {
    for (let b = a + 1; b < group.length; b++) {
      if (met.get(group[a] as number)?.has(group[b] as number) === true) count++;
    }
  }
  return count;
}

/**
 * Swaps between battlefields that lower the pairs who met last time, until none does or a bound
 * is reached; deterministic, trying pairs in order. `neighbours` limits swaps to battlefields
 * side by side in the order given (`swiss`, which keeps the ranking's order).
 */
function separate(groups: number[][], met: Opponents, neighbours: boolean): void {
  for (let pass = 0; pass < 20; pass++) {
    let improved = false;
    for (let g = 0; g < groups.length; g++) {
      for (let h = g + 1; h < groups.length; h++) {
        if (neighbours && h !== g + 1) continue;
        const a = groups[g] as number[];
        const b = groups[h] as number[];
        for (let i = 0; i < a.length; i++) {
          for (let j = 0; j < b.length; j++) {
            const before = repeats(a, met) + repeats(b, met);
            const x = a[i] as number;
            a[i] = b[j] as number;
            b[j] = x;
            if (repeats(a, met) + repeats(b, met) < before) {
              improved = true;
            } else {
              b[j] = a[i] as number;
              a[i] = x;
            }
          }
        }
      }
    }
    if (!improved) return;
  }
}

/**
 * The next battle's battlefields, each a list of players in their slot order. `ranked` is the
 * survivors best first; the first round is always dealt at random, everyone level on points.
 */
export function group(
  seed: number,
  round: number,
  grouping: RoyaleGrouping,
  most: number,
  ranked: readonly number[],
  met: Opponents,
): number[][] {
  const sizes = battlefieldSizes(ranked.length, most);
  const rng = streamFor(seed, 'royale-groups').fork(`round${round}`);
  const random = round <= 1 || grouping === 'random' || grouping === 'avoidRepeats';
  const order = random ? rng.shuffle([...ranked].sort((a, b) => a - b)) : [...ranked];
  const groups: number[][] = [];
  let at = 0;
  for (const size of sizes) {
    groups.push(order.slice(at, at + size));
    at += size;
  }
  if (round > 1 && grouping !== 'random' && grouping !== 'byPoints') {
    separate(groups, met, grouping === 'swiss');
  }
  // Each player's slot on the battlefield, drawn: which island is next to which is not the
  // ranking's to say.
  return groups.map((g) => rng.shuffle([...g]));
}
