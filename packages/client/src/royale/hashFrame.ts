import type { MatchState } from '@bollfort/sim';

import { islandBox } from '../islandZoom.js';
import type { HashFrame } from '../render/noise.js';

/**
 * A battle royale's board as the styles' decoration reads it (`hash`, BR7): each island's tiles,
 * and a tile of sea round them, by their place in the island and the salt of its player in the
 * game — `members` the game's player in each of the board's seats — so an island's trees and
 * fields come out the same on every board it is laid on. The sea between reads where it is.
 */
export function boardFrame(state: MatchState, members: readonly number[]): HashFrame {
  const { width, height } = state;
  const size = width * height;
  const frame: HashFrame = {
    width,
    x: new Int32Array(size),
    y: new Int32Array(size),
    salt: new Int32Array(size),
  };
  for (let i = 0; i < size; i++) {
    frame.x[i] = i % width;
    frame.y[i] = Math.floor(i / width);
  }
  state.players.forEach((player, seat) => {
    const box = islandBox(state, player.islandId);
    const id = members[seat];
    if (box === null || id === undefined) return;
    const grow = 1;
    for (let y = Math.max(0, box.minY - grow); y <= Math.min(height - 1, box.maxY + grow); y++) {
      for (let x = Math.max(0, box.minX - grow); x <= Math.min(width - 1, box.maxX + grow); x++) {
        const at = y * width + x;
        frame.x[at] = x - box.minX + grow;
        frame.y[at] = y - box.minY + grow;
        frame.salt[at] = 1 + id * 1013;
      }
    }
  });
  return frame;
}

/** A gun's place that stays its own across boards: its player in the game, and on the island. */
export function gunKey(frame: HashFrame, x: number, y: number): string {
  const at = y * frame.width + x;
  return `${frame.salt[at]}:${frame.x[at]},${frame.y[at]}`;
}
