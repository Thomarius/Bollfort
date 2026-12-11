import type { FireRingVariant, TowerCost } from '@bollfort/config';

import { hitsToSink, shipStruck, strikeShip } from './campaign/gunnery.js';
import { gruntAt, killGrunts } from './campaign/grunts.js';
import { streamFor } from './rng.js';
import { opposingStone, strikeCandidates, strikeWall } from './shots.js';
import type { FireRing, MatchState, Shot } from './types.js';

/**
 * The Ring of Fire (the user's design, 2026-12-11, a trial; docs/SPECIAL_TOWERS.md §2.12): an
 * impact tower whose shot spares the tile clicked and sets a ring of fire round it. The fire is lit
 * where the ring comes nearest the tower and runs round it both ways at `fireTilesPerSecond`, until
 * it meets itself on the far side, burning the walls drawn for it as it reaches them — `burns` of
 * the opponents' walls on the ring at most, drawn at random as it is lit (the user's: at firing,
 * so a drawn wall another shot clears first is a burn lost). Its reload an ordinary shot's flight
 * to the tile clicked, times `flightFactor`; the shot lands nothing (`strikesOnFiring`).
 */

/** A Ring of Fire's levers at this cost. */
export function fireRingOf(state: MatchState, cost: number): FireRingVariant {
  const ring = state.ruleset.specials.firering?.[cost as TowerCost];
  if (ring === undefined) throw new Error(`no firering at cost ${cost} in this ruleset`);
  return ring;
}

/** Rings' tiles by radius, made once each. */
const rings = new Map<number, readonly (readonly [number, number])[]>();

/**
 * A ring's tiles round the tile clicked, relative to it, in order round the ring: every tile whose
 * centre lies within half a tile of `radius` from the clicked tile's centre, compared as squared
 * distances in doubled units, so exactly — `(2r - 1)² ≤ 4d² ≤ (2r + 1)²`. Such a band a tile wide
 * is always 8-connected all the way round, which is all it takes to meet every wall that closes
 * round the clicked tile or across the ring: a sealing wall is 4-connected, so it cannot pass a
 * diagonal step of the ring without standing on one of its tiles (`fireRing.test.ts` checks it).
 *
 * In order of their angle round the centre, without trigonometry: by half-plane, then by the cross
 * product, the nearer first where two lie on one line (the band is two tiles thick there).
 */
export function ringOffsets(radius: number): readonly (readonly [number, number])[] {
  const known = rings.get(radius);
  if (known !== undefined) return known;
  const inner = Math.max(0, 2 * radius - 1);
  const outer = 2 * radius + 1;
  const reach = Math.floor(radius + 0.5);
  const out: [number, number][] = [];
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const d4 = 4 * (dx * dx + dy * dy);
      if (d4 >= inner * inner && d4 <= outer * outer) out.push([dx, dy]);
    }
  }
  const half = ([dx, dy]: readonly [number, number]): number =>
    dy < 0 || (dy === 0 && dx < 0) ? 1 : 0;
  out.sort((a, b) => {
    const h = half(a) - half(b);
    if (h !== 0) return h;
    const cross = a[0] * b[1] - a[1] * b[0];
    if (cross !== 0) return -cross;
    return a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]);
  });
  rings.set(radius, out);
  return out;
}

/**
 * Where on the ring the fire is lit: the index, in `ringOffsets`' order, of the ring's tile whose
 * centre is nearest the tower's, the first in that order on a tie.
 */
export function ringStart(
  radius: number,
  cx: number,
  cy: number,
  fromX: number,
  fromY: number,
): number {
  const ax = Math.round(2 * fromX);
  const ay = Math.round(2 * fromY);
  let best = 0;
  let bestD = Infinity;
  ringOffsets(radius).forEach(([dx, dy], k) => {
    const ex = 2 * (cx + dx) - ax;
    const ey = 2 * (cy + dy) - ay;
    const d = ex * ex + ey * ey;
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  });
  return best;
}

/** How many ring tiles from where it is lit the fire reaches the ring's `k`th: the shorter way. */
export function ringStep(n: number, start: number, k: number): number {
  const ahead = (k - start + n) % n;
  return Math.min(ahead, n - ahead);
}

/** The ring's tiles on the map, as tile indices with their place in its order. */
function ringTiles(
  state: MatchState,
  radius: number,
  cx: number,
  cy: number,
): { k: number; i: number }[] {
  const out: { k: number; i: number }[] = [];
  ringOffsets(radius).forEach(([dx, dy], k) => {
    const x = cx + dx;
    const y = cy + dy;
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) return;
    out.push({ k, i: y * state.width + x });
  });
  return out;
}

/**
 * How many walls this ring burns at most: `burns` whole, and one more as often as its fraction,
 * drawn for every ring from its own stream whole lever or not, as the Laser's `pierce` is — every
 * client draws the same, and nothing else's draws move.
 */
function burnsAllowed(burns: number, rng: ReturnType<typeof streamFor>): number {
  const whole = Math.floor(burns);
  return whole + (rng.nextFloat() < burns - whole ? 1 : 0);
}

/**
 * What a ring lit round (cx, cy) would burn now, as places in the ring's order: the walls on it
 * the player may clear and each opponent's Fortified Tower once (`strikeCandidates`) — all of them
 * where they are no more than `burns` allows, otherwise that many drawn at random. Without a
 * stream, none drawn: every candidate, for a bot to weigh by the share of them that burns.
 */
export function ringCandidates(
  state: MatchState,
  owner: number,
  radius: number,
  cx: number,
  cy: number,
): { k: number; i: number }[] {
  const tiles = ringTiles(state, radius, cx, cy);
  const placeOf = new Map(tiles.map((t) => [t.i, t.k]));
  return strikeCandidates(
    state,
    owner,
    tiles.map((t) => t.i),
  ).map((i) => ({ i, k: placeOf.get(i) as number }));
}

/** A Ring of Fire has fired: its ring lit round the tile clicked, the walls to burn drawn. */
export function lightRing(state: MatchState, shot: Shot): void {
  const config = fireRingOf(state, shot.cost);
  const cx = shot.toX;
  const cy = shot.toY;
  if (state.campaign !== null) {
    lightSeaRing(state, shot, config.radius, config.burns);
    return;
  }
  const candidates = ringCandidates(state, shot.owner, config.radius, cx, cy);
  const rng = streamFor(state.seed, `firering:${shot.id}`);
  const allowed = burnsAllowed(config.burns, rng);
  // A partial Fisher–Yates: the first `allowed` of a shuffle, uniform and drawn only as needed.
  const pool = candidates.map((c) => c.k);
  const take = Math.min(allowed, pool.length);
  for (let j = 0; j < take && pool.length > allowed; j++) {
    const r = j + rng.nextInt(pool.length - j);
    const t = pool[j] as number;
    pool[j] = pool[r] as number;
    pool[r] = t;
  }
  const n = ringOffsets(config.radius).length;
  const start = ringStart(config.radius, cx, cy, shot.fromX, shot.fromY);
  const doomed = pool
    .slice(0, take)
    .sort((a, b) => ringStep(n, start, a) - ringStep(n, start, b) || a - b);
  const ring: FireRing = {
    id: shot.id,
    cannonId: shot.cannonId,
    owner: shot.owner,
    cost: shot.cost,
    x: cx,
    y: cy,
    start,
    doomed,
    launchTick: state.tick,
  };
  state.fireRings.push(ring);
  state.events.push({ kind: 'ring_lit', tick: state.tick, ring: { ...ring, doomed: [...doomed] } });
}

/**
 * A campaign's ring (the user's, 2026-12-11; CAMPAIGN §10): every place of it doomed, in the order
 * the fire reaches them, for whatever stands there as it comes — a ship struck once for each tile
 * of the ring it is found on, a grunt killed — `burns` hits in all at most.
 */
function lightSeaRing(state: MatchState, shot: Shot, radius: number, burns: number): void {
  const n = ringOffsets(radius).length;
  const start = ringStart(radius, shot.toX, shot.toY, shot.fromX, shot.fromY);
  const doomed = ringTiles(state, radius, shot.toX, shot.toY)
    .map((t) => t.k)
    .sort((a, b) => ringStep(n, start, a) - ringStep(n, start, b) || a - b);
  const ring: FireRing = {
    id: shot.id,
    cannonId: shot.cannonId,
    owner: shot.owner,
    cost: shot.cost,
    x: shot.toX,
    y: shot.toY,
    start,
    doomed,
    launchTick: state.tick,
    hitsLeft: burnsAllowed(burns, streamFor(state.seed, `firering:${shot.id}`)),
  };
  state.fireRings.push(ring);
  state.events.push({ kind: 'ring_lit', tick: state.tick, ring: { ...ring, doomed: [] } });
}

/**
 * A campaign ring's fire reaching tile (x, y), while it has hits left: a ship there struck
 * `fleetHitsPerTile` times, no more than it needs to sink nor the ring has left; else a grunt
 * killed, for one.
 */
function burnAtSea(state: MatchState, ring: FireRing, x: number, y: number): void {
  const left = ring.hitsLeft ?? 0;
  if (left <= 0) return;
  const by = { kind: 'firering' as const, id: ring.id };
  const ship = shipStruck(state, x, y);
  const i = y * state.width + x;
  let spent = 1;
  if (ship !== null) {
    const perTile = fireRingOf(state, ring.cost).fleetHitsPerTile ?? 1;
    spent = Math.max(1, Math.min(perTile, left, hitsToSink(state, ring.owner, ship.id)));
    strikeShip(state, ring.owner, ship.id, by, spent);
  } else if (gruntAt(state, i) !== null) killGrunts(state, ring.owner, [i], by);
  else return;
  ring.hitsLeft = left - spent;
}

/**
 * How far round a ring the fire has run each way at this tick, in ring tiles from where it was lit
 * — a fraction between ticks, for drawing.
 */
export function ringReach(state: MatchState, ring: FireRing, tick: number): number {
  const speed = fireRingOf(state, ring.cost).fireTilesPerSecond;
  return Math.max(0, ((tick - ring.launchTick) * speed) / state.ruleset.tickRateHz);
}

/**
 * Carries every ring's fire on by a tick: each wall drawn for it that the fire has now reached
 * burns, if it still stands; a Fortified Tower drawn takes the hit for nothing and the fire passes.
 * A ring is gone once its fire has met itself on the far side, so the intermission, which waits
 * for it (`inFlight`), lasts as long as it is seen to burn.
 */
export function advanceFireRings(state: MatchState): void {
  if (state.fireRings.length === 0) return;
  for (const ring of state.fireRings) {
    const config = fireRingOf(state, ring.cost);
    const offsets = ringOffsets(config.radius);
    const n = offsets.length;
    const reach = ringReach(state, ring, state.tick);
    while (ring.doomed.length > 0 && ringStep(n, ring.start, ring.doomed[0] as number) <= reach) {
      const k = ring.doomed.shift() as number;
      const [dx, dy] = offsets[k] as readonly [number, number];
      const i = (ring.y + dy) * state.width + (ring.x + dx);
      if (ring.hitsLeft !== undefined) {
        burnAtSea(state, ring, ring.x + dx, ring.y + dy);
        continue;
      }
      const stone = opposingStone(state, ring.owner, i);
      const destroyed = !stone && strikeWall(state, ring.owner, i);
      state.events.push({
        kind: 'ring_burnt',
        tick: state.tick,
        ringId: ring.id,
        owner: ring.owner,
        tile: i,
        destroyed,
      });
    }
  }
  state.fireRings = state.fireRings.filter(
    (ring) =>
      ring.doomed.length > 0 ||
      ringReach(state, ring, state.tick) <
        Math.floor(ringOffsets(fireRingOf(state, ring.cost).radius).length / 2),
  );
}
