import {
  SHIP_KINDS,
  variantConfig,
  variantOf,
  type BerthaVariant,
  type CampaignLevelRules,
  type CampaignScript,
  type TowerCost,
} from '@bollfort/config';

import { NEIGHBOURS_4 } from '../grid.js';
import { flightTicks } from '../shots.js';
import { hauntedShotTiles } from '../ghosts.js';
import { craterTilesOf, noteLostWall } from '../specials.js';
import { ticksFor } from '../match.js';
import { isqrt } from '../math.js';
import {
  Structure,
  isWallLike,
  type MatchState,
  type PlayerState,
  type Shot,
  type Strike,
} from '../types.js';
import { SHIP_SIZE, shipPosition } from './fleet.js';
import { freezeFromFleet } from './ice.js';
import {
  shipToughness,
  teamMinor,
  upgradesOf,
  type CampaignState,
  type FleetShot,
  type Ship,
} from './state.js';

/**
 * The fleet's guns and the players' against the fleet (docs/CAMPAIGN.md §5.4–§5.6, §11): one
 * target handed to one ship at a time, its shot landing exactly where aimed and clearing a wall;
 * the players' shots hitting ships near where they land, sinking them, and scoring.
 */

function rulesOf(state: MatchState): CampaignLevelRules {
  return state.ruleset.campaign as CampaignLevelRules;
}

function fleetOf(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

/**
 * The tile the fleet would aim at now (CAMPAIGN §5.5), or null with no wall left: every team
 * wall tile — a Fortified Tower's stone among them, aimed at as wall though no shot clears it (the
 * user's, 2026-12-01: ignored, the tower drew none of the fire it draws in versus play) — scored
 * by its wall neighbours — the middle of a run, where one hit breaches it, above
 * a stub or a thick wall's inside — and by the castles and guns beside it, less the neighbours
 * struck this battle, so the fire spreads rather than widening one hole. The tiles aimed at last
 * are skipped; ties go to the first in columns left to right, each top to bottom.
 */
export function fleetTarget(
  state: MatchState,
  from: { x: number; y: number } | null = null,
): number | null {
  const { base, perGuarded, perStruck, perTile, perCastleHit, skipRecent, stoneOncePerBattle } =
    rulesOf(state).fleet.aim;
  // The castle each tile is nearest, by centres in half tiles (exact), and the hits each has
  // taken this battle, for `perCastleHit`: the fire spread over the castles rather than one
  // castle's ring worked round (co-op session, 2026-12-05).
  const castles = state.castles;
  const nearestCastle = (x: number, y: number): number => {
    let best = -1;
    let bestD = Infinity;
    for (let c = 0; c < castles.length; c++) {
      const k = castles[c]!;
      const d = (2 * k.x + k.w - 2 * x - 1) ** 2 + (2 * k.y + k.h - 2 * y - 1) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };
  const castleHits = new Map<number, number>();
  if (perCastleHit !== 0) {
    for (const i of fleetOf(state).struck) {
      const c = nearestCastle(i % state.width, Math.floor(i / state.width));
      castleHits.set(c, (castleHits.get(c) ?? 0) + 1);
    }
  }
  const fleet = fleetOf(state);
  const recent = new Set(fleet.aimed.slice(-skipRecent));
  const struck = new Set(fleet.struck);
  const { width: w, height: h } = state;
  let best: number | null = null;
  let bestScore = -Infinity;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (!isWallLike(state.structure[i] as number) || state.owner[i] === 0 || recent.has(i)) {
        continue;
      }
      // Stone struck once this battle is passed, where the lever says so.
      if (stoneOncePerBattle && state.structure[i] === Structure.Stone && struck.has(i)) continue;
      let walls = 0;
      let guarded = 0;
      let near = 0;
      for (const [ox, oy] of NEIGHBOURS_4) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        const s = state.structure[n];
        if (isWallLike(s as number)) walls++;
        else if (s === Structure.Castle || s === Structure.Cannon) guarded++;
        if (struck.has(n)) near++;
      }
      // Less for the tiles to it from the ship firing, in 1/256 of a tile from its middle
      // (`isqrt`, exact): fire spread by where the ships are. Without it ties went to scan order,
      // and the castle furthest left took nearly every shot (co-op session, 2026-12-05).
      const far =
        perTile === 0 || from === null
          ? 0
          : (perTile * isqrt((x * 256 + 128 - from.x) ** 2 + (y * 256 + 128 - from.y) ** 2)) / 256;
      const spread =
        perCastleHit === 0 ? 0 : perCastleHit * (castleHits.get(nearestCastle(x, y)) ?? 0);
      const score =
        (base[walls] as number) + perGuarded * guarded - perStruck * near - far - spread;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
  }
  return best;
}

/**
 * A scripted level's next target (docs/CAMPAIGN_TUTORIAL.md §5): the battle's own in order, then
 * the water by the coast in turn, so the fleet never falls silent and breaks nothing the lesson does
 * not need broken.
 */
function scriptedTarget(state: MatchState, script: CampaignScript): number {
  const fleet = fleetOf(state);
  const fired = fleet.scriptFired ?? 0;
  fleet.scriptFired = fired + 1;
  const own = script.shots[state.round - 1] ?? [];
  const tile =
    own[fired] ??
    (script.splashes[(fired - own.length) % script.splashes.length] as { x: number; y: number });
  return tile.y * state.width + tile.x;
}

/** A ship's centre at a tick, in 1/256 of a tile. */
function centreOf(ship: Ship, tick: number): { x: number; y: number } {
  const at = shipPosition(ship, tick);
  return { x: at.x + (SHIP_SIZE * 256) / 2, y: at.y + (SHIP_SIZE * 256) / 2 };
}

/**
 * In a battle, every so often, the fleet's best target to the next ship in id order with no shot
 * in the air, which fires at once (CAMPAIGN §5.4: three ships fired eleven shots in a battle, seven
 * twenty). With no wall left the fleet holds its fire.
 */
export function fireFleet(state: MatchState): void {
  const fleet = fleetOf(state);
  if (state.phase !== 'combat' || state.tick >= state.phaseEndTick) return;
  if (state.tick < fleet.nextFireTick) return;
  const rules = rulesOf(state);
  fleet.nextFireTick = state.tick + ticksFor(rules.fleet.fire.everyMs, state.ruleset.tickRateHz);
  const ready = fleet.ships.filter((s) => s.shotId === null);
  if (ready.length === 0) return;
  const ship = ready.find((s) => s.id > fleet.fireCursor) ?? (ready[0] as Ship);
  const from = centreOf(ship, state.tick);
  const target =
    rules.script === undefined ? fleetTarget(state, from) : scriptedTarget(state, rules.script);
  if (target === null) return;
  const toX = target % state.width;
  const toY = (target - toX) / state.width;
  // The flight of a gun's shot from the ship's middle, which `flightTicks` reads in tiles as it
  // reads a gun's centre: half a tile in from the corner of its footprint's middle tile.
  const fromX = from.x / 256 - 0.5;
  const fromY = from.y / 256 - 0.5;
  const shot: FleetShot = {
    id: fleet.nextShotId++,
    shipId: ship.id,
    kind: ship.kind,
    fromX: from.x,
    fromY: from.y,
    toX,
    toY,
    launchTick: state.tick,
    impactTick:
      state.tick + flightTicks(state, fromX, fromY, toX, toY, rules.fleet.fire.flightFactor),
  };
  fleet.shots = [...fleet.shots, shot];
  fleet.ships = fleet.ships.map((s) => (s.id === ship.id ? { ...s, shotId: shot.id } : s));
  fleet.fireCursor = ship.id;
  fleet.aimed = [...fleet.aimed, target].slice(-Math.max(1, rules.fleet.aim.skipRecent));
  state.events.push({ kind: 'fleet_fired', tick: state.tick, shot });
}

/**
 * The fleet's shots due this tick land exactly where they were aimed: a team wall there is cleared,
 * as a cannon's shot clears one; a castle, a gun or open ground takes nothing; the sea, a splash.
 */
export function landFleetShots(state: MatchState): void {
  const fleet = fleetOf(state);
  if (!fleet.shots.some((s) => s.impactTick <= state.tick)) return;
  const remaining: FleetShot[] = [];
  const landed: FleetShot[] = [];
  for (const shot of fleet.shots) (shot.impactTick > state.tick ? remaining : landed).push(shot);
  fleet.shots = remaining;
  const freed = new Set(landed.map((s) => s.shipId));
  fleet.ships = fleet.ships.map((s) => (freed.has(s.id) ? { ...s, shotId: null } : s));
  for (const shot of landed) {
    const i = shot.toY * state.width + shot.toX;
    let destroyed: number | null = null;
    const onWall = state.structure[i] === Structure.Wall && state.owner[i] !== 0;
    // Sturdy masonry (CAMPAIGN §10.2): the battle's first shots on the team's walls are lost
    // whole — no wall cleared, no ice left.
    if (onWall && (fleet.wardsLeft ?? 0) > 0) {
      fleet.wardsLeft = (fleet.wardsLeft as number) - 1;
      state.events.push({
        kind: 'fleet_landed',
        tick: state.tick,
        shotId: shot.id,
        shipId: shot.shipId,
        x: shot.toX,
        y: shot.toY,
        destroyed: null,
        warded: true,
      });
      continue;
    }
    if (onWall) {
      state.structure[i] = Structure.Empty;
      state.owner[i] = 0;
      fleet.struck = [...fleet.struck, i];
      // For the Architects' repair after the battle (CAMPAIGN §10).
      noteLostWall(state, i);
      destroyed = i;
    } else if (
      state.structure[i] === Structure.Stone &&
      rulesOf(state).fleet.aim.stoneOncePerBattle
    ) {
      // A Fortified Tower's stone takes it for nothing, struck once for this battle.
      fleet.struck = [...fleet.struck, i];
    }
    // A frost ship's shot freezes where it lands, the wall it cleared too (CAMPAIGN §7).
    if (shot.kind === 'frostship') freezeFromFleet(state, shot);
    state.events.push({
      kind: 'fleet_landed',
      tick: state.tick,
      shotId: shot.id,
      shipId: shot.shipId,
      x: shot.toX,
      y: shot.toY,
      destroyed,
    });
  }
}

/**
 * The ships a player's strike on tile (x, y) reaches now (CAMPAIGN §5.6): those whose footprint,
 * grown by half a tile on every side, holds the tile's middle, the footprint where the ship is on
 * this tick, so a moving ship is hit near where it is seen. In id order.
 */
export function shipsAt(state: MatchState, x: number, y: number): Ship[] {
  const px = x * 256 + 128;
  const py = y * 256 + 128;
  const grow = 128;
  const span = SHIP_SIZE * 256;
  const out: Ship[] = [];
  for (const ship of fleetOf(state).ships) {
    const at = shipPosition(ship, state.tick);
    if (px <= at.x - grow || px >= at.x + span + grow) continue;
    if (py <= at.y - grow || py >= at.y + span + grow) continue;
    out.push(ship);
  }
  return out;
}

/** The ship a strike on tile (x, y) hits: the lowest id of those in reach, or null. */
export function shipStruck(state: MatchState, x: number, y: number): Ship | null {
  return shipsAt(state, x, y)[0] ?? null;
}

/** The tile a ship's middle stands on now, for a strike drawn to it (a bolt, a drone). */
export function shipTile(state: MatchState, ship: Ship): { x: number; y: number } {
  const at = shipPosition(ship, state.tick);
  const half = (SHIP_SIZE * 256) / 2;
  return { x: Math.floor((at.x + half) / 256), y: Math.floor((at.y + half) / 256) };
}

/** Campaign points, the difficulty's factor applied, rounded. */
function award(state: MatchState, player: PlayerState, points: number): number {
  const scored = Math.round(points * rulesOf(state).scoring.multiplier);
  player.score += scored;
  return scored;
}

/**
 * The hits a ship still needs from this player to sink, the first-hit upgrade counted while it is
 * unhit; 0 for a ship no longer afloat. A Drone Tower's spare missiles read it (CAMPAIGN §10).
 */
export function hitsToSink(state: MatchState, playerId: number, shipId: number): number {
  const ship = fleetOf(state).ships.find((s) => s.id === shipId);
  if (ship === undefined) return 0;
  const toSink = shipToughness(rulesOf(state), ship);
  const extra = ship.hits === 0 ? upgradesOf(state.ruleset, playerId).firstHitExtra : 0;
  return Math.max(0, toSink - ship.hits - extra);
}

/**
 * A ship struck by a player: `count` hits — the first hit on a ship counting more with the
 * shooter's upgrade (CAMPAIGN §10) — and the hit's points; at its kind's count of hits, or at once
 * where `sink` says so (the Biggest Bertha's blast), it sinks, its run's water freed and its
 * shot in the air still landing, and its sinker the kind's points too (CAMPAIGN §5.6, §11). A ship
 * gone already is left be.
 */
export function strikeShip(
  state: MatchState,
  playerId: number,
  shipId: number,
  by: Strike,
  count = 1,
  sink = false,
): void {
  const fleet = fleetOf(state);
  const ship = fleet.ships.find((s) => s.id === shipId);
  const player = state.players[playerId];
  if (ship === undefined || player === undefined || count <= 0) return;
  const rules = rulesOf(state);
  const kind = SHIP_KINDS.indexOf(ship.kind);
  const toSink = shipToughness(rules, ship);
  const extra = ship.hits === 0 ? upgradesOf(state.ruleset, playerId).firstHitExtra : 0;
  const hits = sink ? Math.max(toSink, ship.hits + 1) : ship.hits + count + extra;
  let points = award(state, player, rules.scoring.hitPoints);
  const sunk = hits >= toSink;
  state.events.push({
    kind: 'ship_hit',
    tick: state.tick,
    shipId: ship.id,
    player: player.id,
    hits,
    sunk,
    by,
  });
  if (!sunk) {
    fleet.ships = fleet.ships.map((s) => (s.id === ship.id ? { ...s, hits } : s));
    return;
  }
  points += award(state, player, rules.scoring.sinkPoints[kind] as number);
  fleet.ships = fleet.ships.filter((s) => s.id !== ship.id);
  fleet.sunk = fleet.sunk.map((n, k) => (k === kind ? n + 1 : n)) as CampaignState['sunk'];
  // Where it went down, for the picture of its sinking: the ship removed has no run to place it by.
  const at = shipPosition(ship, state.tick);
  state.events.push({
    kind: 'ship_sunk',
    tick: state.tick,
    ship: { ...ship, hits },
    x: at.x,
    y: at.y,
    player: player.id,
    points,
    by,
  });
}

/**
 * A player's shot landing: the ships its crater's tiles reach take a hit for each tile on them —
 * one for an ordinary shot, as many as three for Big Bertha's cross over a ship (the user's,
 * 2026-11-28), her middle tile more where her variant says — each tile hitting the lowest id of the ships in its reach. The Biggest Bertha
 * Bertha's blast sinks every ship it reaches outright. A Drone Tower's missile follows its ship
 * and strikes it wherever it has sailed, if it is still afloat (the user's, 2026-11-29). Whether
 * it struck any ship, for Sea mines.
 */
export function hitShips(state: MatchState, shot: Shot): boolean {
  if (shot.homing !== undefined) {
    strikeShip(state, shot.owner, shot.homing, { kind: shot.kind, id: shot.id });
    return true;
  }
  const counts = new Map<number, number>();
  // Big Bertha's tiles may each count for more than one hit in a campaign (CAMPAIGN §10).
  // Her middle tile may count for more again (`fleetCentreHits`).
  const bertha =
    shot.kind === 'bertha'
      ? (variantConfig(
          state.ruleset.specials,
          variantOf('bertha', shot.cost as TowerCost),
        ) as BerthaVariant)
      : null;
  const perTile = bertha?.fleetHitsPerTile ?? 1;
  const centre = bertha?.fleetCentreHits ?? perTile;
  // A Haunted Tower's `line` shot hits a ship once for each of its three tiles on it, as a cross.
  const offsets =
    shot.kind === 'haunted'
      ? hauntedShotTiles(state, shot)
      : craterTilesOf(state.ruleset, shot.kind, shot.cost);
  for (const [ox, oy] of offsets) {
    const x = shot.toX + ox;
    const y = shot.toY + oy;
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) continue;
    if (shot.kind === 'biggest') {
      for (const ship of shipsAt(state, x, y)) counts.set(ship.id, 1);
    } else {
      const ship = shipStruck(state, x, y);
      const hits = ox === 0 && oy === 0 ? centre : perTile;
      if (ship !== null) counts.set(ship.id, (counts.get(ship.id) ?? 0) + hits);
    }
  }
  for (const id of [...counts.keys()].sort((a, b) => a - b)) {
    const by = { kind: shot.kind, id: shot.id };
    strikeShip(state, shot.owner, id, by, counts.get(id) as number, shot.kind === 'biggest');
  }
  return counts.size > 0;
}

/** As a battle opens: nothing struck yet, and the first target handed out after a beat. */
export function openFire(state: MatchState): void {
  const fleet = fleetOf(state);
  fleet.struck = [];
  if (fleet.scriptFired !== undefined) fleet.scriptFired = 0;
  if (fleet.wardsLeft !== undefined) fleet.wardsLeft = teamMinor(state.ruleset, 'masonry');
  fleet.nextFireTick =
    state.tick + ticksFor(rulesOf(state).fleet.fire.everyMs, state.ruleset.tickRateHz);
}
