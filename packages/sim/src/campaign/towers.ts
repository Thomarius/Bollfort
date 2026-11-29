import type { MatchState } from '../types.js';
import { shipsAt, shipTile } from './gunnery.js';
import type { CampaignState, Grunt } from './state.js';

/**
 * The special towers against a campaign's fleet (docs/CAMPAIGN.md §10, CA17): what a bolt, a beam,
 * a wave, a drone and an Architect find and do at sea and among the grunts, where in
 * versus play they find walls. Each tower's own module asks here when `state.campaign` is set.
 */

function fleetOf(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

/** A target at sea or ashore: a ship by its id, or a grunt by its id, on the tile it stands on. */
export type FleetTarget =
  | { kind: 'ship'; id: number; x: number; y: number }
  | { kind: 'grunt'; id: number; x: number; y: number };

/**
 * What a strike on tile (x, y) reaches now: the ship there, lowest id first (as a shot's hit), or
 * else a grunt standing on it. Null for neither.
 */
export function targetAt(state: MatchState, x: number, y: number): FleetTarget | null {
  const ship = shipsAt(state, x, y)[0];
  if (ship !== undefined) return { kind: 'ship', id: ship.id, x, y };
  const grunt = fleetOf(state).grunts.find((g) => g.x === x && g.y === y);
  return grunt === undefined ? null : { kind: 'grunt', id: grunt.id, x, y };
}

/**
 * Every ship and grunt whose middle lies within `radius` tiles of (x, y)'s middle, by distance and
 * then id, ships before grunts at a tie: a bolt's jumps, a drone's targets.
 */
export function targetsNear(
  state: MatchState,
  x: number,
  y: number,
  radius: number,
): FleetTarget[] {
  const out: { t: FleetTarget; d: number }[] = [];
  const r2 = radius * radius;
  for (const ship of fleetOf(state).ships) {
    const at = shipTile(state, ship);
    const d = (at.x - x) ** 2 + (at.y - y) ** 2;
    if (d <= r2) out.push({ t: { kind: 'ship', id: ship.id, x: at.x, y: at.y }, d });
  }
  for (const grunt of fleetOf(state).grunts) {
    const d = (grunt.x - x) ** 2 + (grunt.y - y) ** 2;
    if (d <= r2) out.push({ t: { kind: 'grunt', id: grunt.id, x: grunt.x, y: grunt.y }, d });
  }
  out.sort(
    (a, b) =>
      a.d - b.d || (a.t.kind === b.t.kind ? 0 : a.t.kind === 'ship' ? -1 : 1) || a.t.id - b.t.id,
  );
  return out.map((o) => o.t);
}

/** The grunts within an Architect's reach (`inReach` by tile), for its clearing (CAMPAIGN §10). */
export function gruntsWhere(state: MatchState, inReach: (i: number) => boolean): Grunt[] {
  return fleetOf(state).grunts.filter((g) => inReach(g.y * state.width + g.x));
}
