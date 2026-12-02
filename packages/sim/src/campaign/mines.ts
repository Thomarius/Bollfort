import type { CampaignLevelRules } from '@bollfort/config';

import { NEIGHBOURS_4 } from '../grid.js';
import type { MatchState, Shot } from '../types.js';
import { shipStruck, strikeShip } from './gunnery.js';
import { upgradesOf, type CampaignState, type Mine } from './state.js';

/**
 * Sea mines (docs/CAMPAIGN.md §10.1, the user's, 2026-11-30/12-01): a player's shell that lands in
 * open sea with no ship in its reach stays there as a mine, and strikes the next ship to come into
 * that reach — the ship's footprint grown by half a tile, as a shell's, so a mine and a shell agree
 * — as one of the player's shells would: Heavy shells' first hit and the sink's points theirs. A
 * tile holds one mine; a shell landing on one lays its mine on the first free neighbour, north,
 * east, south, west, so a fast salvo is not wasted, and with all four mined it is. A player has at
 * most `seaMinesMax` lying at once (30), a new one clearing their oldest.
 */

function fleetOf(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

/** Where a missed shell of the player's would lie as a mine, or null: no sea, or all mined. */
export function mineTile(state: MatchState, tile: number): number | null {
  const fleet = fleetOf(state);
  const free = (i: number): boolean => fleet.sea[i] === 1 && !fleet.mines.some((m) => m.tile === i);
  if (fleet.sea[tile] !== 1) return null;
  if (free(tile)) return tile;
  const x = tile % state.width;
  const y = (tile - x) / state.width;
  for (const [dx, dy] of NEIGHBOURS_4) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
    const i = ny * state.width + nx;
    if (free(i)) return i;
  }
  return null;
}

/**
 * A player's shell has landed with no ship in its reach: with Sea mines, an ordinary gun's shell
 * in open sea lies there as a mine. A tower's shot never does.
 */
export function layMine(state: MatchState, shot: Shot): void {
  if (shot.kind !== 'cannon' || shot.homing !== undefined) return;
  const upgrades = upgradesOf(state.ruleset, shot.owner);
  if (upgrades.seaMines === null) return;
  const tile = mineTile(state, shot.toY * state.width + shot.toX);
  if (tile === null) return;
  const fleet = fleetOf(state);
  const mine: Mine = { tile, owner: shot.owner, round: state.round };
  // At most so many of the player's at once: a new one beyond clears their oldest.
  const own = fleet.mines.filter((m) => m.owner === shot.owner);
  const over = own.length + 1 - upgrades.seaMinesMax;
  const gone = new Set(own.slice(0, Math.max(0, over)));
  fleet.mines = [...fleet.mines.filter((m) => !gone.has(m)), mine];
  const x = tile % state.width;
  state.events.push({ kind: 'mine_laid', tick: state.tick, ...mineEvent(state, mine, x) });
}

function mineEvent(
  state: MatchState,
  mine: Mine,
  x: number,
): { x: number; y: number; player: number } {
  return { x, y: (mine.tile - x) / state.width, player: mine.owner };
}

/**
 * Each tick, oldest first: a mine with a ship in its reach strikes it, the lowest id of those in
 * reach, and is gone. Ships move in battles only, but a ship arriving onto one strikes it too.
 */
export function detonateMines(state: MatchState): void {
  const fleet = fleetOf(state);
  if (fleet.mines.length === 0 || fleet.ships.length === 0) return;
  for (const mine of fleet.mines) {
    if (fleet.ships.length === 0) break;
    const x = mine.tile % state.width;
    const y = (mine.tile - x) / state.width;
    const ship = shipStruck(state, x, y);
    if (ship === null) continue;
    fleet.mines = fleet.mines.filter((m) => m !== mine);
    state.events.push({
      kind: 'mine_struck',
      tick: state.tick,
      shipId: ship.id,
      ...mineEvent(state, mine, x),
    });
    strikeShip(state, mine.owner, ship.id, { kind: 'mine', id: -1 });
  }
}

/**
 * As a build phase opens: the mines whose battles are over are cleared — a mine laid in this
 * round's battle has lasted one. A lifetime of 0 keeps them to the level's end.
 */
export function expireMines(state: MatchState): void {
  const fleet = fleetOf(state);
  if (fleet.mines.length === 0) return;
  const rules = state.ruleset.campaign as CampaignLevelRules;
  fleet.mines = fleet.mines.filter((m) => {
    const battles = rules.upgrades[m.owner]?.seaMines ?? null;
    return battles === null || battles === 0 || state.round - m.round + 1 < battles;
  });
}
