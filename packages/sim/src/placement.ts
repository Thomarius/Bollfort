import { variantCost, variantKind } from '@bollfort/config';

import {
  Structure,
  Terrain,
  type Cannon,
  type CannonKind,
  type MatchState,
  type PlayerState,
} from './types.js';
import { applyEnclosure } from './enclosure.js';
import {
  dealtRotation,
  isWildSlot,
  pieceAt,
  pieceById,
  pieceByName,
  pieceCells,
  sameRotation,
  type Cell,
} from './pieces.js';
import { isFrozen } from './frost.js';
import { gruntAt } from './campaign/grunts.js';
import { upgradesOf } from './campaign/state.js';
import { iced } from './campaign/ice.js';
import { footprintOf, placedBarrels, specialRefusal, towerPrice } from './specials.js';

/**
 * Why an action was refused. The server returns these to the client verbatim, and
 * the AI uses them to learn what it may do, so both sides share one rulebook.
 */
export type Rejection =
  | 'wrong_phase'
  /** A battle royale's release sent to a board not held (BATTLE_ROYALE §9.3). */
  | 'not_held'
  | 'unknown_player'
  | 'eliminated'
  | 'out_of_bounds'
  | 'not_land'
  | 'occupied'
  | 'wrong_island'
  | 'not_territory'
  | 'no_cannons_left'
  | 'cannon_cap'
  | 'no_ready_cannon'
  | 'out_of_range'
  | 'unknown_castle'
  | 'castle_taken'
  | 'already_selected'
  | 'own_island'
  | 'overtime_spent'
  | 'teammate_island'
  | 'special_off'
  | 'no_special'
  | 'special_at_opening'
  | 'special_this_round'
  | 'special_cap'
  | 'special_too_dear'
  | 'frozen'
  /** A campaign's grunt stands there (docs/CAMPAIGN.md §6.2). */
  | 'grunt'
  /** The rules have no skipping of cannons (`cannons.skipAfterMisses`). */
  | 'skip_off'
  /** Stubborn pieces: a piece only as it was dealt (docs/MUTATORS.md §4.3). */
  | 'wrong_orientation';

export function playerOf(state: MatchState, id: number): PlayerState | null {
  return state.players[id] ?? null;
}

/** The piece this player must place next. */
export function currentPieceId(state: MatchState, playerId: number): number {
  const player = state.players[playerId];
  if (!player) throw new Error(`unknown player ${playerId}`);
  return dealtPieceId(state, playerId, player.pieceRound, player.pieceIndex);
}

/**
 * The piece a player is dealt at a place in a round's queue: the queue every player shares
 * (`pieceAt`), but in a campaign Mason's chisel's (CAMPAIGN §10.2, the user's, 2026-12-21) first
 * places of every build phase are the single block, the player's own — a co-op teammate's queue
 * is as it was.
 */
export function dealtPieceId(
  state: MatchState,
  playerId: number,
  round: number,
  index: number,
): number {
  const campaign = state.ruleset.campaign;
  if (campaign !== undefined && index < upgradesOf(state.ruleset, playerId).chisel) {
    return pieceByName(campaign.chiselPiece).id;
  }
  return pieceAt(state.ruleset, state.seed, round, index);
}

/**
 * The one rotation this player's piece may go down in, under Stubborn pieces (docs/MUTATORS.md
 * §4.3), or null when it may be turned at will.
 */
export function currentRotation(state: MatchState, playerId: number): number | null {
  const player = state.players[playerId];
  if (!player) throw new Error(`unknown player ${playerId}`);
  return dealtRotation(state.ruleset, state.seed, player.pieceRound, player.pieceIndex);
}

/**
 * Walls may only go on free land of your own island. Islands are separated by
 * water, so there is no way to interfere with an opponent's walls — every wall
 * you place is purely your own defence.
 */
export function canPlacePiece(
  state: MatchState,
  playerId: number,
  rotation: number,
  x: number,
  y: number,
): Rejection | null {
  const refusal = buildRefusal(state, playerId);
  if (refusal !== null) return refusal;
  const player = state.players[playerId] as PlayerState;
  const pieceId = currentPieceId(state, playerId);
  const dealt = currentRotation(state, playerId);
  if (dealt !== null && !sameRotation(pieceId, rotation, dealt)) {
    return 'wrong_orientation';
  }
  return cellsRefusal(state, player, pieceCells(pieceId, rotation), x, y);
}

/** Why this player may not place a piece anywhere just now, whatever the piece. */
export function buildRefusal(state: MatchState, playerId: number): Rejection | null {
  if (state.phase !== 'build') return 'wrong_phase';
  const player = playerOf(state, playerId);
  if (!player) return 'unknown_player';
  if (player.eliminated) return 'eliminated';
  if (state.overtime && player.overtimeSpent) return 'overtime_spent';
  return null;
}

/**
 * Why a piece of these cells may not stand with its origin at (`x`, `y`), for a player
 * `buildRefusal` lets build: `canPlacePiece` once the piece is known, which a bot trying
 * hundreds of spots for one piece looks up once rather than at every spot.
 */
export function cellsRefusal(
  state: MatchState,
  player: PlayerState,
  cells: readonly (readonly [number, number])[],
  x: number,
  y: number,
): Rejection | null {
  // The Icebreaker (CAMPAIGN §10.1): the player's pieces go on ice.
  const onIce = upgradesOf(state.ruleset, player.id).icebreaker;
  for (const [ox, oy] of cells) {
    const tx = x + ox;
    const ty = y + oy;
    if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return 'out_of_bounds';
    const i = ty * state.width + tx;
    if (state.terrain[i] !== Terrain.Land) return 'not_land';
    if (state.structure[i] !== Structure.Empty) return 'occupied';
    if (!onIce && isFrozen(state, i)) return 'frozen';
    if (gruntAt(state, i) !== null) return 'grunt';
    if (
      state.ruleset.build.restrictToOwnIsland &&
      !mayBuildOn(state, player, state.islandId[i] as number)
    ) {
      return 'wrong_island';
    }
  }
  return null;
}

/** Places the current piece and advances this player through the shared sequence. */
export function placePiece(
  state: MatchState,
  playerId: number,
  rotation: number,
  x: number,
  y: number,
): { rejection: Rejection } | { pieceId: number; cells: number[] } {
  const rejection = canPlacePiece(state, playerId, rotation, x, y);
  if (rejection) return { rejection };

  const player = state.players[playerId] as PlayerState;
  const pieceId = currentPieceId(state, playerId);
  const cells: number[] = [];

  for (const [ox, oy] of pieceCells(pieceId, rotation)) {
    const i = (y + oy) * state.width + x + ox;
    state.structure[i] = Structure.Wall;
    // The island's, not the placer's: a teammate's help is part of the wall they own,
    // so the sweep, damage and rubble rules treat it exactly like their own blocks.
    state.owner[i] = state.islandId[i] as number;
    cells.push(i);
  }
  player.pieceIndex++;
  if (state.overtime) player.overtimeSpent = true;
  // The Icebreaker: the ice under the piece thaws (CAMPAIGN §10.1).
  if (
    upgradesOf(state.ruleset, playerId).icebreaker &&
    state.frozen.some((f) => cells.includes(f.tile))
  ) {
    state.frozen = state.frozen.filter((f) => !cells.includes(f.tile));
  }

  state.events.push({
    kind: 'piece_placed',
    tick: state.tick,
    player: playerId,
    pieceId,
    rotation,
    cells,
  });
  return { pieceId, cells };
}

/**
 * Whether the player's held piece could go down anywhere they may build, in any rotation the
 * rules allow it: a scan of the board's free land, stopping at the first fit.
 */
export function fitsAnywhere(state: MatchState, playerId: number): boolean {
  if (buildRefusal(state, playerId) !== null) return true;
  const player = state.players[playerId] as PlayerState;
  const pieceId = currentPieceId(state, playerId);
  const dealt = currentRotation(state, playerId);
  const rotations = pieceById(pieceId).rotations;
  for (let i = 0; i < state.structure.length; i++) {
    if (state.terrain[i] !== Terrain.Land || state.structure[i] !== Structure.Empty) continue;
    if (!mayBuildOn(state, player, state.islandId[i] as number)) continue;
    const tx = i % state.width;
    const ty = (i - tx) / state.width;
    for (let r = 0; r < rotations.length; r++) {
      if (dealt !== null && !sameRotation(pieceId, r, dealt)) continue;
      const cells = rotations[r] as readonly Cell[];
      // Each cell of the piece tried on this tile, so every fit covering it is found.
      for (const [ox, oy] of cells) {
        if (cellsRefusal(state, player, cells, tx - ox, ty - oy) === null) return true;
      }
    }
  }
  return false;
}

/**
 * Crazy tiles (docs/MUTATORS.md §5.2): a wild piece that fits nowhere on its holder's ground is
 * passed over, the queue moving on to the next piece — there is no discarding a piece, so it
 * would end their build phase. Asked as a build phase opens and after every placement, since a
 * teammate's piece may take the last room for it; only a player holding a wild piece is scanned.
 */
export function passUnplaceable(state: MatchState): void {
  if (state.ruleset.build.wildPiece === null || state.phase !== 'build') return;
  for (const player of state.players) {
    if (player.eliminated) continue;
    if (!isWildSlot(state.ruleset, state.seed, player.pieceRound, player.pieceIndex)) continue;
    if (fitsAnywhere(state, player.id)) continue;
    const pieceId = currentPieceId(state, player.id);
    player.pieceIndex++;
    state.events.push({ kind: 'piece_skipped', tick: state.tick, player: player.id, pieceId });
  }
}

/**
 * Whether a player may build on this island: their own, or a teammate's when the rules
 * let this kind of player help. Separate islands never share a piece — the channel
 * between them is water — so asking cell by cell is enough.
 */
function mayBuildOn(state: MatchState, player: PlayerState, island: number): boolean {
  if (island === player.islandId) return true;
  const rule = state.ruleset.teams.crossIslandBuild;
  if (rule === 'none' || (rule === 'humans' && player.isBot)) return false;
  const owner = state.players[island - 1];
  return owner !== undefined && owner.team === player.team && !owner.eliminated;
}

/**
 * Cannons go inside your own sealed territory, never on open ground — and so never on a
 * teammate's island, where a player may build wall but not guns. `special` asks the same
 * for the player's tower, on its own footprint and at its own price.
 */
export function canPlaceCannon(
  state: MatchState,
  playerId: number,
  x: number,
  y: number,
  special = false,
): Rejection | null {
  if (state.phase !== 'cannon_place') return 'wrong_phase';
  const player = playerOf(state, playerId);
  if (!player) return 'unknown_player';
  if (player.eliminated) return 'eliminated';
  if (player.cannonsToPlace <= 0) return 'no_cannons_left';
  if (special) {
    const refusal = specialRefusal(state, player);
    if (refusal !== null) return refusal;
  }

  // A tower counts as one gun against the cap, as it takes one gun's place.
  const cap = state.ruleset.cannons.maxTotal;
  if (cap !== null && countCannons(state, playerId) >= cap) return 'cannon_cap';

  const placed = gunPlaced(player, special);
  const [cw, ch] = footprintOf(state.ruleset, placed.kind, placed.cost);
  if (placed.kind === 'fortified') return fortifiedRefusal(state, player, x, y, cw, ch);
  for (let oy = 0; oy < ch; oy++) {
    for (let ox = 0; ox < cw; ox++) {
      const tx = x + ox;
      const ty = y + oy;
      if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return 'out_of_bounds';
      const i = ty * state.width + tx;
      if (state.terrain[i] !== Terrain.Land) return 'not_land';
      if (state.structure[i] !== Structure.Empty) return 'occupied';
      if (state.territory[i] !== player.islandId) return 'not_territory';
      if (gruntAt(state, i) !== null) return 'grunt';
      // Lasting ice takes no gun either, whatever the phase: a frost ship's (CAMPAIGN §7), Ice
      // age's (docs/MUTATORS.md §5.1).
      if (iced(state, i)) return 'frozen';
    }
  }
  return null;
}

/**
 * Where a Fortified Tower may stand (§2.11): every tile its owner's empty sealed ground or a wall of
 * their own island, which it replaces — never a tile outside the ring, which would let it seal
 * new ground — and touching their sealed ground, so a wall standing alone in the open takes none.
 * Laid over wall it can only add to what blocks the flood, so it never unseals anything.
 */
function fortifiedRefusal(
  state: MatchState,
  player: PlayerState,
  x: number,
  y: number,
  cw: number,
  ch: number,
): Rejection | null {
  const { width, height } = state;
  let touches = false;
  for (let oy = 0; oy < ch; oy++) {
    for (let ox = 0; ox < cw; ox++) {
      const tx = x + ox;
      const ty = y + oy;
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return 'out_of_bounds';
      const i = ty * width + tx;
      if (state.terrain[i] !== Terrain.Land) return 'not_land';
      const s = state.structure[i];
      if (s === Structure.Wall) {
        if (state.owner[i] !== player.islandId) return 'not_territory';
      } else if (s !== Structure.Empty) {
        return 'occupied';
      } else if (state.territory[i] !== player.islandId) {
        return 'not_territory';
      } else {
        touches = true;
      }
    }
  }
  const mark = (tx: number, ty: number): boolean =>
    tx >= 0 &&
    ty >= 0 &&
    tx < width &&
    ty < height &&
    state.territory[ty * width + tx] === player.islandId;
  for (let ox = 0; ox < cw && !touches; ox++) touches = mark(x + ox, y - 1) || mark(x + ox, y + ch);
  for (let oy = 0; oy < ch && !touches; oy++) touches = mark(x - 1, y + oy) || mark(x + cw, y + oy);
  return touches ? null : 'not_territory';
}

export function countCannons(state: MatchState, playerId: number): number {
  let count = 0;
  for (const cannon of state.cannons) if (cannon.owner === playerId) count++;
  return count;
}

/** The gun a placement puts down: the player's tower if asked for, else a cannon. */
function gunPlaced(player: PlayerState, special: boolean): { kind: CannonKind; cost: number } {
  return special && player.special !== null
    ? { kind: variantKind(player.special), cost: variantCost(player.special) }
    : { kind: 'cannon', cost: 1 };
}

export function placeCannon(
  state: MatchState,
  playerId: number,
  x: number,
  y: number,
  special = false,
): { rejection: Rejection } | { cannon: Cannon } {
  const rejection = canPlaceCannon(state, playerId, x, y, special);
  if (rejection) return { rejection };
  const player = state.players[playerId] as PlayerState;
  const { kind, cost } = gunPlaced(player, special);
  const wallsCovered = kind === 'fortified' ? wallsUnder(state, x, y, kind, cost) : undefined;
  // A tower's price, which a campaign's opening discount may make less than its cost.
  const price = kind === 'cannon' ? cost : towerPrice(state, player);
  const cannon = spawnCannon(state, playerId, x, y, kind, cost);
  player.cannonsToPlace -= price;
  // A Fortified Tower's tiles are wall, no longer ground: the territory and the guns' activity
  // change with it, where a cannon on sealed ground changes neither.
  if (kind === 'fortified') applyEnclosure(state);
  if (kind !== 'cannon') player.specialsBought++;
  state.events.push({
    kind: 'cannon_placed',
    tick: state.tick,
    player: playerId,
    cannonId: cannon.id,
    x,
    y,
    cannonKind: kind,
    cannonCost: cost,
    ...(wallsCovered === undefined ? {} : { wallsCovered }),
  });
  return { cannon };
}

/**
 * The wall blocks under a footprint about to be placed: a Fortified Tower may only be laid over
 * its owner's own wall (`fortifiedRefusal`), so every one is theirs.
 */
function wallsUnder(
  state: MatchState,
  x: number,
  y: number,
  kind: CannonKind,
  cost: number,
): number {
  const [cw, ch] = footprintOf(state.ruleset, kind, cost);
  let walls = 0;
  for (let oy = 0; oy < ch; oy++) {
    for (let ox = 0; ox < cw; ox++) {
      if (state.structure[(y + oy) * state.width + x + ox] === Structure.Wall) walls++;
    }
  }
  return walls;
}

/** Writes a cannon into the grid without any phase or entitlement checks. */
function spawnCannon(
  state: MatchState,
  playerId: number,
  x: number,
  y: number,
  kind: CannonKind,
  cost: number,
): Cannon {
  const player = state.players[playerId] as PlayerState;
  const [cw, ch] = footprintOf(state.ruleset, kind, cost);
  const cannon: Cannon = {
    id: state.nextCannonId++,
    owner: playerId,
    kind,
    cost,
    x,
    y,
    w: cw,
    h: ch,
    active: true,
    shotIds: [],
  };
  const barrels = placedBarrels(state.ruleset, kind, cost);
  if (barrels !== undefined) cannon.barrels = barrels;
  for (let oy = 0; oy < ch; oy++) {
    for (let ox = 0; ox < cw; ox++) {
      const i = (y + oy) * state.width + x + ox;
      // A Fortified Tower's footprint is wall-like, and replaces any of its owner's wall under it.
      state.structure[i] = kind === 'fortified' ? Structure.Stone : Structure.Cannon;
      state.owner[i] = player.islandId;
    }
  }
  state.cannons.push(cannon);
  return cannon;
}

/**
 * Whether this player has anywhere left to put a cannon.
 *
 * Filters on the territory layer before the full check, so the common case exits
 * on the first enclosed tile rather than walking the whole grid.
 */
export function canPlaceAnyCannon(state: MatchState, playerId: number): boolean {
  const player = state.players[playerId];
  if (!player) return false;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (state.territory[y * state.width + x] !== player.islandId) continue;
      if (canPlaceCannon(state, playerId, x, y) === null) return true;
    }
  }
  return false;
}

/** Every legal cannon position for a player. */
export function legalCannonPlacements(
  state: MatchState,
  playerId: number,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (canPlaceCannon(state, playerId, x, y) === null) out.push({ x, y });
    }
  }
  return out;
}
