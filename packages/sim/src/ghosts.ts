import type { HauntedVariant, TowerCost } from '@bollfort/config';

import { hitsToSink, strikeShip } from './campaign/gunnery.js';
import { killGrunts } from './campaign/grunts.js';
import { targetsNear } from './campaign/towers.js';
import { ticksFor } from './match.js';
import { streamFor } from './rng.js';
import { noteLostWall } from './specials.js';
import { strikeWall } from './shots.js';
import { Structure, type Ghost, type MatchState, type Shot } from './types.js';

/**
 * The Haunted Tower (the user's design, 2026-12-11, a trial; docs/SPECIAL_TOWERS.md §2.13): an
 * impact tower whose shot lands as an ordinary one, and the wall it hits is haunted — a ghost on
 * that tile, which strikes it again in the battles after, one strike a battle (`strikes`), at the
 * moment into the battle the shot landed, and the tiles beside it with it. Everyone sees the
 * haunted tiles through the build phase, so the victim may build round them: that planning is the
 * tower's effect.
 *
 * A ghost belongs to its tile's island, not to its tower: it strikes though the tower is inert or
 * gone and its owner out, and moves with the island between a battle royale's boards (the user's).
 * Only a continue, wiping the island, drops it. Its walls score for the tower's owner as a shot's,
 * where the owner is on the board it strikes on; elsewhere they fall for no one (the user's).
 */

/** A Haunted Tower's levers at this cost. */
export function hauntedOf(state: MatchState, cost: number): HauntedVariant {
  const haunted = state.ruleset.specials.haunted?.[cost as TowerCost];
  if (haunted === undefined) throw new Error(`no haunted at cost ${cost} in this ruleset`);
  return haunted;
}

/** Ticks a combat phase lasts, as `enterPhase` counts them. */
function combatTicks(state: MatchState): number {
  return Math.ceil((state.ruleset.phases.combatMs * state.ruleset.tickRateHz) / 1000);
}

/**
 * How far into the battle this tick is, in ticks from the one it began on: the first tick of
 * combat is 1, its last `combatTicks`. Outside combat — a shot landing in the intermission after
 * it — the last tick's, so its ghost strikes as the next battle ends (the user's).
 */
export function battleMoment(state: MatchState): number {
  const length = combatTicks(state);
  if (state.phase !== 'combat') return length;
  return Math.min(length, Math.max(1, state.tick - (state.phaseEndTick - length)));
}

/** The two tiles beside one, left and right or above and below, drawn from this stream. */
export function lineArms(
  rng: ReturnType<typeof streamFor>,
): readonly (readonly [number, number])[] {
  return rng.nextInt(2) === 0
    ? [
        [-1, 0],
        [1, 0],
      ]
    : [
        [0, -1],
        [0, 1],
      ];
}

/**
 * What a Haunted Tower's shot clears round the tile hit: that tile alone, or with a `line` shot the
 * two beside it as well, drawn as it lands from the shot's own stream.
 */
export function hauntedShotTiles(
  state: MatchState,
  shot: Shot,
): readonly (readonly [number, number])[] {
  if (hauntedOf(state, shot.cost).shot === 'single') return [[0, 0]];
  return [[0, 0], ...lineArms(streamFor(state.seed, `hauntedshot:${shot.id}`))];
}

/**
 * A Haunted Tower's shot has landed: the wall it hit haunted, if it cleared it. `destroyed` is what
 * the landing cleared, as `resolveImpacts` found it; the walls a `line` shot cleared beside it are
 * not haunted, so a shot leaves one ghost at most.
 */
export function hauntWalls(state: MatchState, shot: Shot, destroyed: readonly number[]): void {
  const tile = shot.toY * state.width + shot.toX;
  if (state.campaign !== null) {
    hauntSea(state, shot, tile);
    return;
  }
  if (!destroyed.includes(tile)) return;
  const ghost: Ghost = {
    tile,
    owner: shot.owner,
    cost: shot.cost,
    round: state.round,
    delay: battleMoment(state),
    struck: 0,
  };
  // Replaced, never changed in place: a rollout's copy of the match shares nothing it writes.
  state.ghosts = [...state.ghosts, ghost];
  state.events.push({ kind: 'ghost_haunted', tick: state.tick, ghost: { ...ghost } });
}

/** Ticks of combat a campaign ghost waits between its tries (`fleetDelayMs`). */
function seaDelay(state: MatchState, cost: number): number {
  const lever = hauntedOf(state, cost).fleetDelayMs ?? 5000;
  return Math.max(1, ticksFor(lever, state.ruleset.tickRateHz));
}

/**
 * A campaign's (the user's, 2026-12-11; CAMPAIGN §10): every shot leaves a ghost where it lands,
 * hit or miss and whenever it lands, after the battle too. Its `delay` is the ticks of combat left
 * before it tries for a target, a clock that runs in combat only.
 */
function hauntSea(state: MatchState, shot: Shot, tile: number): void {
  const ghost: Ghost = {
    tile,
    owner: shot.owner,
    cost: shot.cost,
    round: state.round,
    delay: seaDelay(state, shot.cost),
    struck: 0,
    shotId: shot.id,
  };
  state.ghosts = [...state.ghosts, ghost];
  state.events.push({ kind: 'ghost_haunted', tick: state.tick, ghost: { ...ghost } });
}

/**
 * A campaign's ghosts each tick of combat: every clock runs on a tick, and a ghost whose clock has
 * run out spends its `fleetHits` on the ships and grunts within `fleetRadius` of its tile, the
 * nearest first — a ship taking as many as it still needs to sink, a grunt one — until they are
 * spent or nothing in reach is left (the user's, 2026-12-11), and is gone; with nothing in reach
 * it starts its clock again. None ever fades: they stay from battle to battle until they strike,
 * or the level ends (the user's).
 */
function strikeSea(state: MatchState): void {
  state.ghosts = state.ghosts.flatMap((ghost) => {
    if (ghost.delay > 1) return [{ ...ghost, delay: ghost.delay - 1 }];
    const config = hauntedOf(state, ghost.cost);
    const x = ghost.tile % state.width;
    const y = (ghost.tile - x) / state.width;
    const targets = targetsNear(state, x, y, config.fleetRadius ?? 3);
    if (targets.length === 0) return [{ ...ghost, delay: seaDelay(state, ghost.cost) }];
    const by = { kind: 'ghost' as const, id: ghost.shotId ?? -1 };
    const tiles: number[] = [];
    let left = config.fleetHits ?? 1;
    for (const target of targets) {
      if (left <= 0) break;
      const at = target.y * state.width + target.x;
      if (target.kind === 'ship') {
        const hits = Math.min(left, Math.max(1, hitsToSink(state, ghost.owner, target.id)));
        strikeShip(state, ghost.owner, target.id, by, hits);
        left -= hits;
      } else {
        killGrunts(state, ghost.owner, [at], by);
        left -= 1;
      }
      tiles.push(at);
    }
    state.events.push({
      kind: 'ghost_struck',
      tick: state.tick,
      ghost: { ...ghost },
      tiles,
      destroyed: [],
    });
    return [];
  });
}

/** The area of a ghost's next strike. */
export function ghostArea(state: MatchState, ghost: Ghost): 'line' | 'cross' {
  const { strikes } = hauntedOf(state, ghost.cost);
  return strikes[Math.min(ghost.struck, strikes.length - 1)] as 'line' | 'cross';
}

/**
 * The tiles a ghost's next strike takes, its own first: and for `line` the two beside it one way or
 * the other, drawn now from the seed (the user's: as it strikes, so the victim knows only the
 * tile); for `cross` all four. Only tiles of its own island — the strike moves with the island, and
 * reaches nothing of a neighbour's.
 */
export function ghostTiles(state: MatchState, ghost: Ghost): number[] {
  const { width, height } = state;
  const x = ghost.tile % width;
  const y = (ghost.tile - x) / width;
  const arms: readonly (readonly [number, number])[] =
    ghostArea(state, ghost) === 'cross'
      ? [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]
      : lineArms(streamFor(state.seed, `haunted:${ghost.round}:${ghost.tile}`));
  const island = state.islandId[ghost.tile];
  const out = [ghost.tile];
  for (const [dx, dy] of arms) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const i = ny * width + nx;
    if (state.islandId[i] === island) out.push(i);
  }
  return out;
}

/**
 * A ghost's strike on one tile: as its owner's shot where they are on the board, credited to them;
 * otherwise any wall of its island's player standing there, credited to no one. A Fortified Tower
 * there takes the hit for nothing, as from any shot.
 */
function strikeTile(state: MatchState, ghost: Ghost, i: number): boolean {
  if (ghost.owner >= 0) return strikeWall(state, ghost.owner, i);
  if (!state.ruleset.shots.damagesWalls || state.structure[i] !== Structure.Wall) return false;
  // An eliminated player's rubble is no one's, and indestructible.
  if (state.owner[i] === 0) return false;
  state.structure[i] = Structure.Empty;
  state.owner[i] = 0;
  noteLostWall(state, i);
  return true;
}

/**
 * Every tick of combat: each ghost of an earlier battle whose moment has come strikes, and is gone
 * with its last strike or waits for the next battle with strikes left. Run before the phase may
 * end, so a ghost of the last moment strikes on the battle's last tick.
 */
export function strikeGhosts(state: MatchState): void {
  if (state.ghosts.length === 0 || state.phase !== 'combat') return;
  if (state.campaign !== null) {
    strikeSea(state);
    return;
  }
  const moment = battleMoment(state);
  const due = state.ghosts.filter((g) => g.round < state.round && g.delay <= moment);
  if (due.length === 0) return;
  state.ghosts = state.ghosts.flatMap((g) => {
    if (!due.includes(g)) return [g];
    const left = hauntedOf(state, g.cost).strikes.length - g.struck - 1;
    return left > 0 ? [{ ...g, round: state.round, struck: g.struck + 1 }] : [];
  });
  for (const ghost of due) {
    const tiles = ghostTiles(state, ghost);
    const destroyed = tiles.filter((i) => strikeTile(state, ghost, i));
    state.events.push({
      kind: 'ghost_struck',
      tick: state.tick,
      ghost: { ...ghost },
      tiles,
      destroyed,
    });
  }
}

/** The ghosts on an island, dropped: a continue wipes it, an elimination leaves only rubble. */
export function dropIslandGhosts(state: MatchState, islandId: number): void {
  if (state.ghosts.length === 0) return;
  state.ghosts = state.ghosts.filter((g) => state.islandId[g.tile] !== islandId);
}
