import { freeForGrunt, spawn, FACINGS } from './campaign/grunts.js';
import { HEADINGS } from './campaign/fleet.js';
import type { Grunt, Ship } from './campaign/state.js';
import { islandBoxes, islandFrames, throughFrame } from './islandFrames.js';
import { streamFor } from './rng.js';
import type { Hasher } from './hash.js';
import { Terrain, type MatchState } from './types.js';

/**
 * The Grunts mutator (docs/MUTATORS.md §6): every few rounds, once the barrage before a build
 * phase has its last shot down, a transport comes to every live island, landing grunts in the
 * build phase at one spot drawn for all — the islands are copies of one, so
 * it is drawn on island 1 and carried through each island's frame — a new spot each time, so no
 * wall built beforehand keeps them off. The grunts then are the campaign's (`campaign/grunts.ts`),
 * kept to their island. The ship is no campaign ship: a landing point the client draws as one.
 */

/** One island's transport, for the build phase it lands in. */
export interface Landing {
  /** The island's id (1-based). */
  island: number;
  /** The land tile it puts its grunts ashore round. */
  tile: number;
  /** The sea tile beside it, where the ship is drawn. */
  sea: number;
  /** Grunts still aboard. */
  left: number;
  nextLandTick: number;
  /** The tick it arrived, in the pause before its build phase. */
  since: number;
}

export interface RaidState {
  grunts: Grunt[];
  nextGruntId: number;
  /** This build phase's transports; empty outside a landing's build phase. */
  landings: Landing[];
}

/** A raid's state at a match's start, or null where the rules have no Grunts. */
export function newRaid(state: MatchState): RaidState | null {
  if (state.ruleset.hazards.grunts === null || state.campaign !== null) return null;
  return { grunts: [], nextGruntId: 0, landings: [] };
}

/** How many grunts this round's transports carry, or 0 in a round without a landing. */
export function raidSize(state: MatchState): number {
  const rules = state.ruleset.hazards.grunts;
  if (rules === null || state.round < rules.everyRounds || state.round % rules.everyRounds !== 0) {
    return 0;
  }
  return rules.first + rules.growth * (state.round / rules.everyRounds - 1);
}

/** A sea tile beside a land tile, the first of the four ways round, or -1. */
function seaBeside(state: MatchState, tile: number): number {
  const x = tile % state.width;
  const y = (tile - x) / state.width;
  for (const [dx, dy] of FACINGS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
    const i = ny * state.width + nx;
    if (state.terrain[i] !== Terrain.Land) return i;
  }
  return -1;
}

/**
 * Once the barrage before a build phase is over: this round's transports, if it has a landing;
 * none otherwise. They arrive in the pause before the phase, so the landing point is seen before
 * the first piece, and land nothing until the phase opens (`landRaid` runs in it alone).
 */
export function openRaid(state: MatchState): void {
  const raid = state.raid;
  if (raid === null) return;
  raid.landings = [];
  const count = raidSize(state);
  if (count === 0) return;
  const frames = islandFrames(state);
  const first = frames[1];
  const box = islandBoxes(state)[1];
  if (first === null || first === undefined || box === null || box === undefined) return;
  // Island 1's coast, in its own coordinates: land with the sea beside it.
  const coast: number[] = [];
  for (let by = 0; by < box.h; by++) {
    for (let bx = 0; bx < box.w; bx++) {
      const i = throughFrame(state, first, box, bx, by);
      if (
        state.terrain[i] === Terrain.Land &&
        state.islandId[i] === 1 &&
        seaBeside(state, i) >= 0
      ) {
        coast.push(by * box.w + bx);
      }
    }
  }
  if (coast.length === 0) return;
  const at = coast[streamFor(state.seed, 'raid').fork(`round${state.round}`).nextInt(coast.length)];
  const bx = (at as number) % box.w;
  const by = Math.floor((at as number) / box.w);
  for (const player of state.players) {
    if (player.eliminated) continue;
    const frame = frames[player.islandId];
    if (frame === null || frame === undefined) continue;
    const tile = throughFrame(state, frame, box, bx, by);
    raid.landings.push({
      island: player.islandId,
      tile,
      sea: seaBeside(state, tile),
      left: count,
      nextLandTick: state.tick,
      since: state.tick,
    });
  }
}

/**
 * The transports at work, each tick of the build phase: each puts a grunt ashore on the free tile
 * nearest its landing point, within `landingRadius`, every `landMs`, facing inland. With no tile
 * free (walled round), its grunts wait aboard and try again; what is aboard at the phase's end is
 * lost with the ship.
 */
export function landRaid(state: MatchState): void {
  const raid = state.raid;
  const rules = state.ruleset.hazards.grunts;
  if (raid === null || rules === null || raid.landings.length === 0) return;
  const every = Math.max(1, Math.ceil((rules.timing.landMs * state.ruleset.tickRateHz) / 1000));
  const r = rules.landingRadius;
  raid.landings = raid.landings.map((landing) => {
    if (landing.left <= 0 || state.tick < landing.nextLandTick) return landing;
    const lx = landing.tile % state.width;
    const ly = (landing.tile - lx) / state.width;
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const d = Math.abs(dx) + Math.abs(dy);
        // Nearest first, then in tile order: the same choice every time for the same board.
        if (d >= bestD || !freeForGrunt(state, lx + dx, ly + dy)) continue;
        if (state.islandId[(ly + dy) * state.width + lx + dx] !== landing.island) continue;
        best = [lx + dx, ly + dy];
        bestD = d;
      }
    }
    if (best === null) return { ...landing, nextLandTick: state.tick + every };
    const [x, y] = best;
    // Facing inland: away from the ship.
    const sx = landing.sea % state.width;
    const sy = (landing.sea - sx) / state.width;
    const facing = FACINGS.findIndex(([fx, fy]) => fx === x - sx && fy === y - sy);
    spawn(state, x, y, facing < 0 ? 0 : facing, null);
    return { ...landing, left: landing.left - 1, nextLandTick: state.tick + every };
  });
}

/**
 * The transports as the campaign's ships, for the client to draw each style's own (§6.1): a 2 × 2
 * hull on the water beside its landing point, its bow to the shore. Not in the match: drawn only.
 */
export function raidShips(state: MatchState): Ship[] {
  if (state.raid === null) return [];
  return state.raid.landings.flatMap((l) => {
    if (l.sea < 0) return [];
    const lx = l.tile % state.width;
    const ly = (l.tile - lx) / state.width;
    const sx = l.sea % state.width;
    const sy = (l.sea - sx) / state.width;
    const dx = sx - lx;
    const dy = sy - ly;
    const heading = HEADINGS.findIndex(([hx, hy]) => hx === -dx && hy === -dy);
    return [
      {
        // Apart from any campaign ship's id: there are none in versus play.
        id: 1_000_000 + l.island,
        kind: 'transport',
        x: sx - (dx < 0 ? 1 : 0),
        y: sy - (dy < 0 ? 1 : 0),
        hits: 0,
        heading: heading < 0 ? 0 : heading,
        run: null,
        runs: 0,
        restUntilTick: -1,
        arrivedTick: l.since,
        shotId: null,
        nextLandTick: l.nextLandTick,
      },
    ];
  });
}

/** As the build phase ends: the transports gone, and whatever was still aboard with them. */
export function closeRaid(state: MatchState): void {
  if (state.raid !== null && state.raid.landings.length > 0) state.raid.landings = [];
}

/** A copy a simulation ahead may change, its lists its own (a bot's rollout, a snapshot). */
export function copyRaid(raid: RaidState): RaidState {
  return {
    grunts: raid.grunts.map((g) => ({ ...g })),
    nextGruntId: raid.nextGruntId,
    landings: raid.landings.map((l) => ({ ...l })),
  };
}

/** The raid in the state's hash: its grunts as a campaign's are hashed, and the transports. */
export function hashRaid(h: Hasher, raid: RaidState): void {
  h.i32(raid.nextGruntId);
  h.u32(raid.grunts.length);
  for (const g of raid.grunts) {
    h.i32(g.id).i32(g.x).i32(g.y).i32(g.facing);
    h.i32(g.nextStepTick).i32(g.nextActTick).i32(g.nextBreedTick);
  }
  h.u32(raid.landings.length);
  for (const l of raid.landings) {
    h.i32(l.island).i32(l.tile).i32(l.sea).i32(l.left).i32(l.nextLandTick).i32(l.since);
  }
}

/** An island wiped for a continue, or its player out: its grunts gone with it. */
export function clearIslandGrunts(state: MatchState, island: number): void {
  const raid = state.raid;
  if (raid === null || raid.grunts.length === 0) return;
  raid.grunts = raid.grunts.filter((g) => state.islandId[g.y * state.width + g.x] !== island);
}
