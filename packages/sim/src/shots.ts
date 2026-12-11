import { variantKind, type CraterPattern } from '@bollfort/config';

import { distanceFixed, distanceSquared } from './math.js';
import { playerOf, type Rejection } from './placement.js';
import { freezeTile } from './frost.js';
import { isAwake, singLullaby } from './lullaby.js';
import { fireLaser, laserCount, traceLaser } from './laser.js';
import { strikeLightning } from './lightning.js';
import { sendWave, subwooferOf, waveRays, waveTargets } from './subwoofer.js';
import { lightRing } from './fireRing.js';
import { hauntWalls, hauntedShotTiles } from './ghosts.js';
import {
  craterTilesOf,
  firesItself,
  fixedFlightMsOf,
  flightFactorOf,
  isImpactTower,
  isLoaded,
  neverFires,
  noteLostWall,
  strikesOnFiring,
} from './specials.js';
import { sameTeam } from './teams.js';
import { hitShips } from './campaign/gunnery.js';
import { layMine } from './campaign/mines.js';
import { hitGrunts } from './campaign/grunts.js';
import { upgradesOf } from './campaign/state.js';
import { Structure, type Cannon, type MatchState, type Shot } from './types.js';

/** Tiles a landed shot clears, relative to the impact tile. */
export function craterOffsets(pattern: CraterPattern): readonly (readonly [number, number])[] {
  switch (pattern) {
    case 'single':
      return [[0, 0]];
    case 'plus5':
      return [
        [0, 0],
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ];
    case 'square9':
      return [
        [-1, -1],
        [0, -1],
        [1, -1],
        [-1, 0],
        [0, 0],
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ];
  }
}

export function cannonCentreX(cannon: Cannon): number {
  return cannon.x + (cannon.w - 1) / 2;
}

export function cannonCentreY(cannon: Cannon): number {
  return cannon.y + (cannon.h - 1) / 2;
}

/**
 * The nearest cannon that is active and has a barrel free — but a ready impact tower
 * (Big Bertha) before any other gun, the nearest of them if several are ready.
 *
 * Nearest rather than round-robin keeps the player thinking about targets instead of
 * inventory, and makes front-line cannons the workhorses. Ties break on cannon id so
 * the choice is reproducible. An impact tower first lets every shot stay one click: the
 * player aims it by when they click, with the cursor telling them it is next (the user's
 * design, 2026-10-14).
 */
export function findReadyCannon(state: MatchState, playerId: number, tx: number, ty: number) {
  let best: Cannon | null = null;
  let bestDistance = Infinity;
  let bestImpact = false;
  for (const cannon of state.cannons) {
    if (cannon.owner !== playerId || !cannon.active || !isLoaded(cannon)) continue;
    // Asleep, a Lullaby Tower's doing: it fires nothing yet.
    if (!isAwake(state, cannon)) continue;
    // A Drone Tower fires on its own (`launchDrones`), never by a click.
    if (firesItself(cannon.kind)) continue;
    // A Fortified Tower that does not fire is wall alone.
    if (neverFires(state.ruleset, cannon)) continue;
    const impact = isImpactTower(cannon.kind);
    if (bestImpact && !impact) continue;
    const d = distanceSquared(cannonCentreX(cannon), cannonCentreY(cannon), tx, ty);
    const nearer = d < bestDistance || (d === bestDistance && best !== null && cannon.id < best.id);
    if (nearer || (impact && !bestImpact)) {
      bestDistance = d;
      best = cannon;
      bestImpact = impact;
    }
  }
  return best;
}

/**
 * Flight time grows with distance, so distant targets must be led — and a cannon
 * cannot fire again until its shot has landed, which is the only rate limit.
 *
 * Distance uses an exact integer square root rather than `Math.sqrt`: the spec allows
 * engines to approximate `Math.sqrt`, and a one-tick disagreement on impact time
 * between client and server is a desync.
 */
export function flightTicks(
  state: MatchState,
  fromX: number,
  fromY: number,
  tx: number,
  ty: number,
  factor = 1,
): number {
  const { baseFlightMs, perTileFlightMs } = state.ruleset.shots;
  const distance256 = distanceFixed(fromX, fromY, tx, ty);
  // A tower's factor scales the whole flight; at 1 the product is exact, so an ordinary
  // gun's flight is what it always was.
  const flightMs = (baseFlightMs + (perTileFlightMs * distance256) / 256) * factor;
  return Math.max(1, Math.ceil((flightMs * state.ruleset.tickRateHz) / 1000));
}

/**
 * A shot's flight from this gun, in ticks: by distance, times the gun's factor — or the
 * Biggest Bertha's, fixed whatever the distance.
 */
export function shotFlightTicks(
  state: MatchState,
  cannon: Cannon,
  fromX: number,
  fromY: number,
  tx: number,
  ty: number,
): number {
  const fixed = fixedFlightMsOf(state.ruleset, cannon.kind, cannon.cost);
  if (fixed !== null) return Math.max(1, Math.ceil((fixed * state.ruleset.tickRateHz) / 1000));
  const factor = flightFactorOf(state.ruleset, cannon.kind, cannon.cost);
  // A campaign player's upgrade speeds every shot their guns fire (CAMPAIGN §10).
  const speed = upgradesOf(state.ruleset, cannon.owner).shotSpeed;
  return flightTicks(state, fromX, fromY, tx, ty, factor / speed);
}

export function fire(
  state: MatchState,
  playerId: number,
  tx: number,
  ty: number,
): { rejection: Rejection } | { shot: Shot } {
  if (state.phase !== 'combat') return { rejection: 'wrong_phase' };
  const player = playerOf(state, playerId);
  if (!player) return { rejection: 'unknown_player' };
  if (player.eliminated) return { rejection: 'eliminated' };
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) {
    return { rejection: 'out_of_bounds' };
  }
  // Any tile, your own island and a teammate's too (the user's, 2026-12-02, docs/MUTATORS.md
  // §6.3): it was refused as a guard against wasted clicks, but under the Grunts mutator a shot is
  // how a grunt on your own ground is killed. Such a shot harms none of your team's structures and
  // scores nothing — `strikable` sees to that — so elsewhere it only costs the gun its reload.
  // `own_island` and `teammate_island` stay in `Rejection` for recordings made before.
  const cannon = findReadyCannon(state, playerId, tx, ty);
  if (!cannon) return { rejection: 'no_ready_cannon' };

  const fromX = cannonCentreX(cannon);
  const fromY = cannonCentreY(cannon);

  const maxRange = state.ruleset.shots.maxRangeTiles;
  if (maxRange !== null && distanceSquared(fromX, fromY, tx, ty) > maxRange * maxRange) {
    return { rejection: 'out_of_range' };
  }

  const shot = newShot(state, cannon, tx, ty);
  // The Laser Tower's beam is traced before it is fired, since its reload is the flight to the
  // first wall it clears — not to the tile clicked, which only sets the direction: aimed so,
  // a click by the tower's own shore would reload in no time (the user's).
  const beam =
    shot.kind === 'laser'
      ? traceLaser(state, playerId, fromX, fromY, tx, ty, laserCount(state, shot))
      : null;
  // The Subwoofer's wave likewise: its reload the flight to the nearest wall a lane would clear.
  const rays =
    shot.kind === 'subwoofer'
      ? waveRays(fromX, fromY, tx, ty, subwooferOf(state, cannon.cost).waveWidth)
      : null;
  const first =
    beam?.hits[0] ??
    (rays === null ? undefined : (waveTargets(state, playerId, rays).nearest ?? undefined));
  if (first !== undefined) {
    const factor = flightFactorOf(state.ruleset, cannon.kind, cannon.cost);
    const wx = first % state.width;
    const wy = (first - wx) / state.width;
    shot.impactTick = state.tick + flightTicks(state, fromX, fromY, wx, wy, factor);
  }
  cannon.shotIds.push(shot.id);
  state.shots.push(shot);
  state.events.push({ kind: 'shot_fired', tick: state.tick, shot });
  // A player who brings a Drone Tower aims it by their own shots (§2.10): the last one's tile.
  if (player.special !== null && variantKind(player.special) === 'drone') {
    player.droneAnchor = ty * state.width + tx;
  }
  if (shot.kind === 'lightning') strikeLightning(state, shot);
  if (beam !== null) fireLaser(state, shot, beam);
  if (rays !== null) sendWave(state, shot, rays);
  // The Ring of Fire's reload is the flight to the tile clicked, as any shot's: its ring is lit
  // round that tile, which only an aim beside the wall makes worth anything.
  if (shot.kind === 'firering') lightRing(state, shot);
  return { shot };
}

/**
 * A shot from this gun at (tx, ty), launched now, its id taken: from the gun's centre, landing
 * after its flight (`shotFlightTicks`). Not yet in the air — the caller puts it there.
 */
export function newShot(state: MatchState, cannon: Cannon, tx: number, ty: number): Shot {
  const fromX = cannonCentreX(cannon);
  const fromY = cannonCentreY(cannon);
  return {
    id: state.nextShotId++,
    cannonId: cannon.id,
    owner: cannon.owner,
    kind: cannon.kind,
    cost: cannon.cost,
    fromX,
    fromY,
    toX: tx,
    toY: ty,
    launchTick: state.tick,
    impactTick: state.tick + shotFlightTicks(state, cannon, fromX, fromY, tx, ty),
  };
}

/**
 * Whether a wall at this tile is one a player's strike clears: a live opponent's, else
 * only where `damagesOwnWalls` says so — never a teammate's, even to a crater wider than
 * the aim. As `resolveImpacts` always judged it, now shared with the Lightning Tower.
 */
export function strikable(state: MatchState, playerId: number, i: number): boolean {
  if (!state.ruleset.shots.damagesWalls || state.structure[i] !== Structure.Wall) return false;
  const owner = state.owner[i] as number;
  const shooterIsland = state.players[playerId]?.islandId ?? 0;
  const teammate = owner !== 0 && owner !== shooterIsland && sameTeam(state, playerId, owner - 1);
  if (teammate) return false;
  return isOpponents(state, playerId, owner) || state.ruleset.shots.damagesOwnWalls;
}

/**
 * Whether this tile is a live opponent's Fortified Tower (§2.11): wall that nothing clears, at which
 * an opponent's beam or wave stops. Its owner's own, a teammate's and the eliminated's — whose
 * guns, Fortified Towers among them, are cleared away — are never one.
 */
export function opposingStone(state: MatchState, playerId: number, i: number): boolean {
  return (
    state.structure[i] === Structure.Stone && isOpponents(state, playerId, state.owner[i] as number)
  );
}

/** The Fortified Tower standing on this tile, or null. */
export function stoneAt(state: MatchState, i: number): Cannon | null {
  if (state.structure[i] !== Structure.Stone) return null;
  const x = i % state.width;
  const y = (i - x) / state.width;
  for (const cannon of state.cannons) {
    if (cannon.kind !== 'fortified') continue;
    if (x >= cannon.x && x < cannon.x + cannon.w && y >= cannon.y && y < cannon.y + cannon.h) {
      return cannon;
    }
  }
  return null;
}

/**
 * The tiles a strike may be drawn from among these, in their order — a drone's target, a bolt's
 * jump: every wall it would clear (`strikable`), and each opponent's Fortified Tower **once**, by
 * the first of its tiles here, whatever its size (the user's, 2026-11-21) — it counts as wall
 * for the choosing and takes no damage. A Fortified Tower whose id is in `skip` is not drawn at all.
 */
export function strikeCandidates(
  state: MatchState,
  playerId: number,
  tiles: Iterable<number>,
  skip: ReadonlySet<number> = new Set(),
): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const i of tiles) {
    if (strikable(state, playerId, i)) {
      out.push(i);
    } else if (opposingStone(state, playerId, i)) {
      const id = (stoneAt(state, i) as Cannon).id;
      if (skip.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(i);
    }
  }
  return out;
}

function isOpponents(state: MatchState, playerId: number, owner: number): boolean {
  return owner !== 0 && !sameTeam(state, playerId, owner - 1);
}

/**
 * A strike on one tile: clears the wall there if `strikable`, crediting the shooter for an
 * opponent's, and notes it for the Architects' repair. Whether a wall fell. The owner is
 * read before the tile is cleared, since clearing it is what zeroes the owner.
 */
export function strikeWall(state: MatchState, playerId: number, i: number): boolean {
  if (!strikable(state, playerId, i)) return false;
  const shooter = state.players[playerId];
  if (shooter && isOpponents(state, playerId, state.owner[i] as number)) shooter.wallsDestroyed++;
  state.structure[i] = Structure.Empty;
  state.owner[i] = 0;
  noteLostWall(state, i);
  return true;
}

/**
 * Lands every shot due this tick. Craters clear walls only — castles and cannons
 * are indestructible, so a breach is the sole thing artillery can achieve.
 *
 * Only a live opponent's wall is cleared unless `damagesOwnWalls` says otherwise, and
 * only that ever credits the shooter. Checked here as well as at `fire`, because a
 * crater wider than one tile reaches ground the aim never pointed at. The owner is
 * read before the tile is cleared, since clearing it is what zeroes the owner.
 */
export function resolveImpacts(state: MatchState): void {
  if (state.shots.length === 0) return;
  const remaining: Shot[] = [];

  for (const shot of state.shots) {
    if (shot.impactTick > state.tick) {
      remaining.push(shot);
      continue;
    }

    const cannon = state.cannons.find((c) => c.id === shot.cannonId);
    if (cannon) {
      const barrel = cannon.shotIds.indexOf(shot.id);
      if (barrel >= 0) cannon.shotIds.splice(barrel, 1);
    }
    // The Lightning Tower struck as it fired (`strikeLightning`), the Laser Tower too
    // (`fireLaser`): what is in the air until now is only their reload, which lands nothing.
    if (strikesOnFiring(shot.kind)) continue;

    // A Haunted Tower's `line` shot clears the two beside its tile too, drawn as it lands.
    const offsets =
      shot.kind === 'haunted'
        ? hauntedShotTiles(state, shot)
        : craterTilesOf(state.ruleset, shot.kind, shot.cost);
    const destroyed: number[] = [];
    const crater: number[] = [];
    for (const [ox, oy] of offsets) {
      const tx = shot.toX + ox;
      const ty = shot.toY + oy;
      if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) continue;
      const i = ty * state.width + tx;
      crater.push(i);
      if (strikeWall(state, shot.owner, i)) destroyed.push(i);
    }

    state.events.push({
      kind: 'shot_impact',
      tick: state.tick,
      shotId: shot.id,
      x: shot.toX,
      y: shot.toY,
      destroyed,
    });
    // A Frost Cannon's lands as any shot, and freezes the tile it hit for the next build phase.
    if (shot.kind === 'frost') freezeTile(state, shot);
    // A Haunted Tower's, and every wall it cleared is haunted for the next battle.
    if (shot.kind === 'haunted') hauntWalls(state, shot, destroyed);
    // A Lullaby Tower's, and the enemy gun nearest it falls asleep.
    if (shot.kind === 'lullaby') singLullaby(state, shot);
    // A campaign's ship near where it lands takes the hit (docs/CAMPAIGN.md §5.6), and a grunt
    // where it lands dies (§6.2).
    if (state.campaign !== null) {
      // A shell that struck no ship may stay in the sea as a mine (Sea mines, §10.1).
      if (!hitShips(state, shot)) layMine(state, shot);
      hitGrunts(state, shot, crater);
    } else if (state.raid !== null) {
      // The Grunts mutator's grunts die to any shot, on any island (docs/MUTATORS.md §6.3).
      hitGrunts(state, shot, crater);
    }
  }

  state.shots = remaining;
}
