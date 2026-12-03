import type { Ruleset } from '@bollfort/config';

import { Rng, mix32 } from './rng.js';

export type Cell = readonly [number, number];

export interface PieceDef {
  id: number;
  name: string;
  /** Number of cells, which is what the round schedule selects on. */
  size: number;
  /** Distinct rotations only: a square has one, an I-piece two, an L-piece four. */
  rotations: readonly (readonly Cell[])[];
  /** Bounding box per rotation. */
  bounds: readonly { readonly w: number; readonly h: number }[];
}

/**
 * The wall pieces, in the spirit of the original: mostly tetrominoes, with a couple
 * of trominoes to let a player close a narrow gap and a couple of pentominoes that
 * cover ground fast but are awkward to fit.
 */
const BASE_SHAPES: Readonly<Record<string, readonly Cell[]>> = {
  i1: [[0, 0]],
  i2: [
    [0, 0],
    [1, 0],
  ],
  i3: [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  l3: [
    [0, 0],
    [1, 0],
    [0, 1],
  ],
  o4: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  i4: [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  t4: [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  s4: [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
  ],
  z4: [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
  ],
  j4: [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  l4: [
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  p5: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [0, 2],
  ],
  u5: [
    [0, 0],
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  // The eleven five-cell pieces that fit a 3x3 box, as one-sided shapes: P and F and
  // Z each come as a mirrored pair, while T, U, V, W and X are their own mirror.
  q5: [
    [0, 0],
    [0, 1],
    [1, 1],
    [0, 2],
    [1, 2],
  ],
  f5: [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [1, 2],
  ],
  g5: [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
    [1, 2],
  ],
  z5: [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [2, 2],
  ],
  s5: [
    [0, 0],
    [1, 0],
    [1, 1],
    [1, 2],
    [2, 2],
  ],
  t5: [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [0, 2],
  ],
  v5: [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ],
  w5: [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 2],
    [2, 2],
  ],
  x5: [
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [1, 2],
  ],
};

/** Cells from a picture, `#` a cell, any other character none; rows top to bottom. */
function drawn(picture: readonly string[]): Cell[] {
  const cells: Cell[] = [];
  picture.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') cells.push([x, y]);
  });
  return cells;
}

/**
 * Crazy tiles' pieces (docs/MUTATORS.md §5.2, the user's designs of 2026-12-02): eight cells each,
 * dealt only from `build.wildPiece`, never by the size bands. After the base shapes, so every
 * piece before them keeps its id and old recordings their pieces.
 */
const WILD_SHAPES: Readonly<Record<string, readonly Cell[]>> = {
  bar_8: drawn(['####', '####']),
  c_8: drawn(['###', '#', '#', '###']),
  stair_8: drawn(['##', ' ##', '  ##', '   ##']),
  corner_8: drawn(['###', '###', '##']),
  h_8: drawn(['#  #', '####', '#  #']),
  ring_8: drawn(['###', '# #', '###']),
  pyramid_8: drawn(['  #', ' ###', '## ##']),
};

/** Rotates 90 degrees clockwise and shifts back to the origin. */
function rotateCw(cells: readonly Cell[]): Cell[] {
  const rotated = cells.map(([x, y]) => [-y, x] as Cell);
  const minX = Math.min(...rotated.map(([x]) => x));
  const minY = Math.min(...rotated.map(([, y]) => y));
  return rotated
    .map(([x, y]) => [x - minX, y - minY] as Cell)
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

function key(cells: readonly Cell[]): string {
  return cells.map(([x, y]) => `${x},${y}`).join(';');
}

function buildPiece(id: number, name: string, base: readonly Cell[]): PieceDef {
  const rotations: Cell[][] = [];
  const seen = new Set<string>();
  let current = [...base].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (let r = 0; r < 4; r++) {
    const k = key(current);
    if (!seen.has(k)) {
      seen.add(k);
      rotations.push(current);
    }
    current = rotateCw(current);
  }
  const sizes = rotations.map((cells) => ({
    w: Math.max(...cells.map(([x]) => x)) + 1,
    h: Math.max(...cells.map(([, y]) => y)) + 1,
  }));
  return { id, name, size: base.length, rotations, bounds: sizes };
}

export const PIECE_CATALOGUE: readonly PieceDef[] = Object.entries({
  ...BASE_SHAPES,
  ...WILD_SHAPES,
}).map(([name, base], index) => buildPiece(index, name, base));

const BY_NAME = new Map(PIECE_CATALOGUE.map((p) => [p.name, p]));

export function pieceByName(name: string): PieceDef {
  const piece = BY_NAME.get(name);
  if (!piece) {
    throw new Error(
      `unknown piece "${name}"; known pieces: ${[...BY_NAME.keys()].sort().join(', ')}`,
    );
  }
  return piece;
}

/**
 * Crazy tiles' place in a round's queue (docs/MUTATORS.md §5.2), or -1 without the mutator: drawn
 * afresh each round between `slots`' two places, a pure function of seed and round like `pieceAt`,
 * so every player on that round holds the wild piece at the same place and nothing is kept in the
 * match. Mixed apart from every piece's draw, which mixes an index in where this mixes none.
 */
export function wildSlot(ruleset: Ruleset, seed: number, round: number): number {
  const wild = ruleset.build.wildPiece;
  if (wild === null) return -1;
  const [first, last] = wild.slots;
  const rng = new Rng(mix32(mix32(mix32(seed) ^ Math.imul(round + 1, 0x9e3779b1)) ^ 0x165667b1));
  return first + rng.nextInt(last - first + 1);
}

/** Whether the piece at this place in the round's queue is Crazy tiles' wild one (§5.2). */
export function isWildSlot(ruleset: Ruleset, seed: number, round: number, index: number): boolean {
  return (
    ruleset.build.wildPiece !== null &&
    index === wildSlot(ruleset, seed, round) &&
    ruleset.build.pieceScript?.[index] === undefined
  );
}

export function pieceById(id: number): PieceDef {
  const piece = PIECE_CATALOGUE[id];
  if (!piece) throw new Error(`unknown piece id ${id}`);
  return piece;
}

/** Cells of a piece at a rotation, wrapping the index so any integer is valid. */
export function pieceCells(pieceId: number, rotation: number): readonly Cell[] {
  const piece = pieceById(pieceId);
  const count = piece.rotations.length;
  const index = ((rotation % count) + count) % count;
  return piece.rotations[index] as readonly Cell[];
}

/**
 * Which pieces are in the bag this round.
 *
 * The bands narrow as a match runs on, so the pieces that can plug a one-tile gap
 * give way to ones that cannot. That is deliberate: it is the only thing in the rules
 * that makes a long match harder rather than merely longer.
 */
const poolCache = new WeakMap<Ruleset, Map<number, { ids: number[]; weights: number[] }>>();

export function poolForRound(
  ruleset: Ruleset,
  round: number,
): { ids: number[]; weights: number[] } {
  // Cached per ruleset and round: this is asked on every draw and every preview, and
  // rebuilding the arrays each time showed up as real cost in the bots.
  let byRound = poolCache.get(ruleset);
  if (byRound === undefined) {
    byRound = new Map();
    poolCache.set(ruleset, byRound);
  }
  const hit = byRound.get(round);
  if (hit !== undefined) return hit;
  const built = buildPool(ruleset, round);
  byRound.set(round, built);
  return built;
}

function buildPool(ruleset: Ruleset, round: number): { ids: number[]; weights: number[] } {
  let band = ruleset.build.sizeSchedule[0] as (typeof ruleset.build.sizeSchedule)[number];
  for (const entry of ruleset.build.sizeSchedule) {
    if (entry.fromRound <= round) band = entry;
  }
  const allowed = new Set(band.sizes);

  const ids: number[] = [];
  const weights: number[] = [];
  for (const entry of ruleset.build.pieces) {
    const piece = pieceByName(entry.name);
    if (!allowed.has(piece.size)) continue;
    ids.push(piece.id);
    weights.push(entry.weight);
  }

  if (ids.length === 0) {
    throw new Error(
      `no piece of size ${band.sizes.join('/')} is configured, so round ${round} has an empty bag`,
    );
  }
  return { ids, weights };
}

/** Mixes a draw's coordinates into a seed, without allocating. */
function drawSeed(seed: number, round: number, index: number): number {
  let h = mix32(seed);
  h = mix32(h ^ Math.imul(round + 1, 0x9e3779b1));
  h = mix32(h ^ Math.imul(index + 1, 0x85ebca6b));
  return h >>> 0;
}

/**
 * The piece a player holds at a given position in a round's queue.
 *
 * A pure function of seed, round and index rather than a stored list. That is what
 * lets a client regenerate its own queue from the seed instead of receiving it, and
 * it keeps the match state a fixed size however long a match runs. Every player draws
 * the same piece at the same position, so no one is handed an easier bag.
 */
export function pieceAt(ruleset: Ruleset, seed: number, round: number, index: number): number {
  // The tutorial's pieces, each the one its gap needs (docs/TUTORIAL.md); no match has any.
  const scripted = ruleset.build.pieceScript?.[index];
  if (scripted !== undefined) return pieceByName(scripted).id;
  // Crazy tiles (docs/MUTATORS.md §5.2): one place of every round's queue from the wild pieces,
  // drawn from the same coordinates mixed apart from the bag's draw.
  const wild = ruleset.build.wildPiece;
  if (wild !== null && index === wildSlot(ruleset, seed, round)) {
    const rng = new Rng(mix32(drawSeed(seed, round, index) ^ 0x27d4eb2f));
    const entry = wild.pieces[rng.nextWeightedIndex(wild.pieces.map((p) => p.weight))];
    return pieceByName((entry as { name: string }).name).id;
  }
  const pool = poolForRound(ruleset, round);
  const rng = new Rng(drawSeed(seed, round, index));
  return pool.ids[rng.nextWeightedIndex(pool.weights)] as number;
}

/**
 * Stubborn pieces (docs/MUTATORS.md §4.3): the rotation the piece at this place in the queue is
 * dealt in and must go down in, or null when the rules let pieces turn. A pure function of the
 * same coordinates as `pieceAt`, mixed apart from its draw, so every player is dealt the same
 * piece the same way round and nothing is kept in the match.
 */
export function dealtRotation(
  ruleset: Ruleset,
  seed: number,
  round: number,
  index: number,
): number | null {
  if (!ruleset.build.fixedOrientation) return null;
  const count = pieceById(pieceAt(ruleset, seed, round, index)).rotations.length;
  return mix32(drawSeed(seed, round, index) ^ 0x5bd1e995) % count;
}

/** Whether two rotations of a piece are the same, each wrapped as `pieceCells` wraps it. */
export function sameRotation(pieceId: number, a: number, b: number): boolean {
  const count = pieceById(pieceId).rotations.length;
  return ((a % count) + count) % count === ((b % count) + count) % count;
}
