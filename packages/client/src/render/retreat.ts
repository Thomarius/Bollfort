import { HEADINGS, Terrain, threat, type MatchState } from '@bollfort/sim';

/**
 * A cleared level's end, drawn (the user's, 2026-11-29): the level ended at once when the fleet's
 * threat fell under the line, or the rounds ran out, and nothing said why. Now the enemy is seen to
 * give up — every ship turns for the map's nearest edge and sails off it, every grunt walks to the
 * nearest water and is gone — under a banner, before the end screen. Drawn only: the match is over
 * and its state stands still, so this moves the frame's marks, never the fleet (`CampaignMarks`).
 */

/** Whether the match just ended is a campaign level its players cleared. */
export function levelCleared(state: Pick<MatchState, 'phase' | 'endedBy' | 'campaign'>): boolean {
  return (
    state.phase === 'game_over' && state.endedBy === 'level_cleared' && state.campaign !== null
  );
}

/** Why the enemy left: its threat beaten, or the level's rounds held out (its banner's words). */
export function retreatReason(state: MatchState): 'threat' | 'rounds' {
  const campaign = state.ruleset.campaign;
  return campaign !== undefined && threat(state) < campaign.threshold ? 'threat' : 'rounds';
}

/** Where a ship leaves by: the nearest edge's way and how far past it, in tiles. */
export interface ShipExit {
  dx: number;
  dy: number;
  /** The way as one of the eight headings, for the drawing. */
  heading: number;
  /** From where it stood to wholly off the map. */
  distance: number;
}

/** The nearest edge from a ship's middle at (x, y), in tiles, on a board `width` × `height`. */
export function shipExit(x: number, y: number, width: number, height: number): ShipExit {
  // Past the edge by the ship's own size, so it is gone before it fades.
  const margin = 2;
  const ways = [
    { dx: 0, dy: -1, distance: y + margin },
    { dx: 1, dy: 0, distance: width - x + margin },
    { dx: 0, dy: 1, distance: height - y + margin },
    { dx: -1, dy: 0, distance: x + margin },
  ];
  const best = ways.reduce((a, b) => (b.distance < a.distance ? b : a));
  const heading = HEADINGS.findIndex(([hx, hy]) => hx === best.dx && hy === best.dy);
  return { ...best, heading };
}

/** Where a grunt leaves by: the nearest water's tile, its middle, and the facing to it (0–3). */
export interface GruntExit {
  x: number;
  y: number;
  facing: number;
}

/** The water nearest a grunt on (x, y), by straight distance; where it stands if there is none. */
export function gruntExit(
  state: Pick<MatchState, 'terrain' | 'width' | 'height'>,
  x: number,
  y: number,
): GruntExit {
  let best = { x, y, d: Number.POSITIVE_INFINITY };
  for (let i = 0; i < state.terrain.length; i++) {
    if (state.terrain[i] !== Terrain.Water) continue;
    const tx = i % state.width;
    const ty = (i - tx) / state.width;
    const d = (tx - x) ** 2 + (ty - y) ** 2;
    if (d < best.d) best = { x: tx, y: ty, d };
  }
  const dx = best.x - x;
  const dy = best.y - y;
  // 0 north, 1 east, 2 south, 3 west, as a grunt faces.
  const facing = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : 3) : dy >= 0 ? 2 : 0;
  return { x: best.x, y: best.y, facing };
}

/**
 * How far through its retreat a mark is, 0 to 1, a moment `ms` into it: the ships set off at
 * once and are off the map by the end, the grunts reach the water by two thirds of it.
 */
export function retreatShare(ms: number, retreatMs: number, part: 'ship' | 'grunt'): number {
  const span = Math.max(1, part === 'ship' ? retreatMs * 0.9 : retreatMs * 0.65);
  const p = Math.min(1, Math.max(0, ms / span));
  // Slow to turn and get under way, then running before the wind.
  return part === 'ship' ? p * p : p;
}
