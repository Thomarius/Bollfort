/**
 * Where `hash` reads a board's tiles from, a battle royale's (docs/BATTLE_ROYALE.md BR7): each
 * island's tiles by their place in the island and its player, which are the same on every board
 * the island is laid on, so its trees, fields and the like stay as they were across a swap rather
 * than being dealt afresh by its place on the board. Null, every other board, reads tiles where
 * they are, as it always has.
 */
export interface HashFrame {
  width: number;
  x: Int32Array;
  y: Int32Array;
  salt: Int32Array;
}

let frame: HashFrame | null = null;

/** The frame `hash` reads from from now on, null for none; the one before, to put back. */
export function useHashFrame(next: HashFrame | null): HashFrame | null {
  const was = frame;
  frame = next;
  return was;
}

/** `draw` with this frame, the one before put back after. */
export function withHashFrame<T>(next: HashFrame | null, draw: () => T): T {
  const was = useHashFrame(next);
  try {
    return draw();
  } finally {
    useHashFrame(was);
  }
}

/**
 * A fixed number in [0, 1) for a tile, so decoration stays put from one redraw to the next:
 * an integer hash of the position and a salt, the same in every style that scatters things.
 */
export function hash(x: number, y: number, salt = 0): number {
  // A battle royale's board reads each island in that island's own frame (`useHashFrame`).
  if (frame !== null && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0) {
    const at = y * frame.width + x;
    if (x < frame.width && at < frame.x.length) {
      salt += frame.salt[at] as number;
      x = frame.x[at] as number;
      y = frame.y[at] as number;
    }
  }
  let h = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
