import type { RoyaleConfig, Ruleset, TerrainConfig, TowerVariant } from '@bollfort/config';

import { islandBoxes } from '../islandFrames.js';
import { createMatch } from '../match.js';
import { inFlight } from '../subwoofer.js';
import type { GeneratedIsland, Orientation } from '../terrain.js';
import type { Cannon, Freeze, Ghost, MatchState, Phase, PlayerState } from '../types.js';
import { boardTerrain } from './battlefield.js';

/**
 * Moving a player between a battle royale's boards (docs/BATTLE_ROYALE.md §3): out of a
 * battlefield onto their own island's board once the battle's last shot is down, and from it
 * onto the next battlefield after the cannon phase. A player's island keeps its mirroring the
 * whole game, so everything on it is carried in the island's own frame — its tiles counted from
 * its box's corner as it lies — and laid down again by translation alone.
 *
 * Exactness is the point: a player carried out of a board and into another the same must come
 * out the same, or two boards built from one carry would differ. The move refuses anything it
 * cannot carry whole — a shot in flight, a tile owned by another island — rather than guess.
 */

/** One player's part of a board, in their island's own frame. */
export interface PlayerCarry {
  name: string;
  isBot: boolean;
  special: TowerVariant | null;
  eliminated: boolean;
  eliminatedRound: number | null;
  /** The chosen castle by its place among the island's castles, or null. */
  startingCastle: number | null;
  enclosedCastles: number;
  cannonsToPlace: number;
  pieceIndex: number;
  pieceRound: number;
  overtimeSpent: boolean;
  score: number;
  wallsDestroyed: number;
  specialsBought: number;
  openingPlacement: boolean;
  /** The island's box, row by row: what stands on each tile. */
  structure: Uint8Array;
  /** Whether each tile's structure is the island's (its `owner`), or no one's. */
  owned: Uint8Array;
  /** Whether each tile is the player's sealed territory. */
  territory: Uint8Array;
  /** Each of the island's castles, in their order: sealed or not. */
  castlesEnclosed: boolean[];
  /** The player's guns and towers, `x` and `y` in the island's frame. */
  cannons: Omit<Cannon, 'id' | 'owner'>[];
  /** Freezes on the island, a Frost Cannon's, their tiles in the island's frame. */
  frozen: Freeze[];
  /** Wall the last barrage cleared on the island, for the Architects, in the island's frame. */
  lostWalls: number[];
  /**
   * The Haunted Towers' ghosts on the island, their tiles in the island's frame and each owner as
   * the game's player — or as the board's, where the move was given no game's — -1 for unknown.
   * Absent where there are none, so a carry is as it was before them.
   */
  ghosts?: CarriedGhost[];
}

/** A ghost carried: its tile in the island's frame, its owner the game's player or -1. */
export type CarriedGhost = Omit<Ghost, 'owner' | 'ownerGame'> & { owner: number };

/** What stands where in a box, counted from its corner. */
function boxOf(
  state: MatchState,
  islandId: number,
): { x: number; y: number; w: number; h: number } {
  const box = islandBoxes(state)[islandId];
  if (box === null || box === undefined) throw new Error(`royale: island ${islandId} has no land`);
  return box;
}

/**
 * A player's part of a board, carried out. Only between phases, with nothing in the air: the
 * board's shots and waves must all be down.
 */
export function carryOut(
  state: MatchState,
  playerId: number,
  /** The game's player in each of the board's seats, to name a ghost's owner by. */
  gameIds?: readonly number[],
): PlayerCarry {
  if (inFlight(state)) throw new Error('royale: a player is moved only with nothing in the air');
  const player = state.players[playerId] as PlayerState;
  const islandId = player.islandId;
  const box = boxOf(state, islandId);
  const size = box.w * box.h;
  const structure = new Uint8Array(size);
  const owned = new Uint8Array(size);
  const territory = new Uint8Array(size);
  const local = (i: number): number => {
    const x = (i % state.width) - box.x;
    const y = Math.floor(i / state.width) - box.y;
    return y * box.w + x;
  };
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const i = (box.y + y) * state.width + box.x + x;
      const at = y * box.w + x;
      const onIsland = state.islandId[i] === islandId;
      const owner = state.owner[i] as number;
      const held = state.territory[i] as number;
      if (!onIsland) {
        // The box's sea: nothing may stand there, and nothing is carried from it.
        if ((state.structure[i] as number) !== 0 || owner !== 0 || held !== 0) {
          throw new Error(`royale: something stands in the sea of island ${islandId}`);
        }
        continue;
      }
      if (owner !== 0 && owner !== islandId) {
        throw new Error(`royale: a tile of island ${islandId} is owned by island ${owner}`);
      }
      if (held !== 0 && held !== playerId + 1) {
        throw new Error(`royale: island ${islandId} holds territory of player ${held - 1}`);
      }
      structure[at] = state.structure[i] as number;
      owned[at] = owner === 0 ? 0 : 1;
      territory[at] = held === 0 ? 0 : 1;
    }
  }

  const castles = state.castles.filter((c) => c.islandId === islandId);
  const startingCastle =
    player.startingCastleId === null
      ? null
      : castles.findIndex((c) => c.id === player.startingCastleId);
  if (startingCastle === -1) throw new Error(`royale: player ${playerId}'s castle is elsewhere`);

  const cannons = state.cannons
    .filter((c) => c.owner === playerId)
    .map(({ id: _id, owner: _owner, ...rest }) => {
      if (rest.shotIds.length > 0) throw new Error('royale: a gun with a shot in the air');
      return { ...rest, shotIds: [], x: rest.x - box.x, y: rest.y - box.y };
    });
  const onIsland = (tile: number): boolean => state.islandId[tile] === islandId;

  return {
    name: player.name,
    isBot: player.isBot,
    special: player.special,
    eliminated: player.eliminated,
    eliminatedRound: player.eliminatedRound,
    startingCastle,
    enclosedCastles: player.enclosedCastles,
    cannonsToPlace: player.cannonsToPlace,
    pieceIndex: player.pieceIndex,
    pieceRound: player.pieceRound,
    overtimeSpent: player.overtimeSpent,
    score: player.score,
    wallsDestroyed: player.wallsDestroyed,
    specialsBought: player.specialsBought,
    openingPlacement: player.openingPlacement,
    // The Drone Tower's aim, the last shot's tile, is not carried: it lay on an island that is
    // not on the next board. Its drones wait for the player's first shot there, as at a match's
    // start (docs/SPECIAL_TOWERS.md §2.10).
    structure,
    owned,
    territory,
    castlesEnclosed: castles.map((c) => c.enclosed),
    cannons,
    frozen: state.frozen
      .filter((f) => onIsland(f.tile))
      .map((f) => ({ ...f, tile: local(f.tile) })),
    lostWalls: state.lostWalls.filter(onIsland).map(local),
    ...carriedGhosts(state, onIsland, local, gameIds),
  };
}

/** The island's ghosts as a carry holds them, or nothing where there are none. */
function carriedGhosts(
  state: MatchState,
  onIsland: (tile: number) => boolean,
  local: (tile: number) => number,
  gameIds: readonly number[] | undefined,
): { ghosts?: CarriedGhost[] } {
  const ghosts = state.ghosts.filter((g) => onIsland(g.tile));
  if (ghosts.length === 0) return {};
  return {
    ghosts: ghosts.map(({ ownerGame, owner, ...rest }) => ({
      ...rest,
      tile: local(rest.tile),
      // Its owner as the game knows them, wherever they now are: a ghost carried home, where its
      // owner is not, still knows them on the next battlefield (SPECIAL_TOWERS §2.13).
      owner: ownerGame ?? (owner < 0 ? -1 : gameIds === undefined ? owner : (gameIds[owner] ?? -1)),
    })),
  };
}

/** A seat on a board: a player's mirroring, and their carry, or null for a fresh start. */
export interface BoardSeat {
  orientation: Orientation;
  carry: PlayerCarry | null;
  /** For a fresh seat: the name, whether a bot plays it, and the tower it brings. */
  name: string;
  isBot: boolean;
  special: TowerVariant | null;
  /**
   * The seat's team on this board, counted from 0 in the order teams first sit; absent, a team of
   * its own (Solo, where the seat's index is its team).
   */
  team?: number;
  /** The game's player in the seat, by which a carried ghost finds its owner; absent in tests. */
  gameId?: number;
}

export interface BoardOptions {
  seed: number;
  /** A board's rules: `royale` set, so it never ends the match itself. */
  ruleset: Ruleset;
  terrainConfig: TerrainConfig;
  royale: RoyaleConfig;
  island: GeneratedIsland;
  seats: readonly BoardSeat[];
  /** The clock: the game's tick and round, and the phase the board stands in. */
  tick: number;
  round: number;
  phase: Phase;
  pendingPhase: Phase | null;
  phaseEndTick: number;
  /** Duos' grids, a team's islands side by side (BATTLE_ROYALE §8.2). */
  duos?: boolean;
}

/**
 * A board for these seats, island `i + 1` the `i`th seat's. Seats with no carry start afresh, as
 * a match does — every seat at the game's start, the clock then the match's own; seats with a
 * carry have it laid down, and the board stands at the clock given.
 */
export function buildBoard(options: BoardOptions): MatchState {
  if (options.ruleset.royale !== true) throw new Error("royale: a board's rules must say so");
  const terrain = boardTerrain(
    options.terrainConfig,
    options.royale,
    options.island,
    options.seats.map((s) => s.orientation),
    options.duos === true,
  );
  const state = createMatch({
    seed: options.seed,
    ruleset: options.ruleset,
    terrainConfig: options.terrainConfig,
    players: options.seats.map((seat, i) => ({
      name: seat.carry?.name ?? seat.name,
      isBot: seat.carry?.isBot ?? seat.isBot,
      team: seat.team ?? i,
      special: seat.carry?.special ?? seat.special,
    })),
    terrain,
  });
  if (options.seats.every((s) => s.carry === null) && options.tick === 0) return state;

  state.tick = options.tick;
  state.round = options.round;
  state.phase = options.phase;
  state.pendingPhase = options.pendingPhase;
  state.phaseEndTick = options.phaseEndTick;
  state.overtime = false;

  options.seats.forEach((seat, playerId) => {
    const carry = seat.carry;
    if (carry === null) return;
    const player = state.players[playerId] as PlayerState;
    const box = boxOf(state, player.islandId);
    const castles = state.castles.filter((c) => c.islandId === player.islandId);
    if (castles.length !== carry.castlesEnclosed.length) {
      throw new Error('royale: an island with another count of castles');
    }
    const global = (tile: number): number => {
      const x = tile % box.w;
      const y = Math.floor(tile / box.w);
      return (box.y + y) * state.width + box.x + x;
    };

    player.eliminated = carry.eliminated;
    player.eliminatedRound = carry.eliminatedRound;
    player.startingCastleId =
      carry.startingCastle === null ? null : (castles[carry.startingCastle]?.id ?? null);
    player.enclosedCastles = carry.enclosedCastles;
    player.cannonsToPlace = carry.cannonsToPlace;
    player.pieceIndex = carry.pieceIndex;
    player.pieceRound = carry.pieceRound;
    player.overtimeSpent = carry.overtimeSpent;
    player.score = carry.score;
    player.wallsDestroyed = carry.wallsDestroyed;
    player.specialsBought = carry.specialsBought;
    player.openingPlacement = carry.openingPlacement;

    for (let y = 0; y < box.h; y++) {
      for (let x = 0; x < box.w; x++) {
        const i = (box.y + y) * state.width + box.x + x;
        if (state.islandId[i] !== player.islandId) continue;
        const at = y * box.w + x;
        state.structure[i] = carry.structure[at] as number;
        state.owner[i] = carry.owned[at] === 1 ? player.islandId : 0;
        state.territory[i] = carry.territory[at] === 1 ? playerId + 1 : 0;
      }
    }
    castles.forEach((castle, k) => {
      castle.enclosed = carry.castlesEnclosed[k] as boolean;
    });
    for (const cannon of carry.cannons) {
      state.cannons.push({
        ...cannon,
        shotIds: [],
        id: state.nextCannonId++,
        owner: playerId,
        x: cannon.x + box.x,
        y: cannon.y + box.y,
      });
    }
    for (const freeze of carry.frozen) state.frozen.push({ ...freeze, tile: global(freeze.tile) });
    for (const tile of carry.lostWalls) state.lostWalls.push(global(tile));
    for (const ghost of carry.ghosts ?? []) {
      const { owner, ...rest } = ghost;
      const named = options.seats.some((s) => s.gameId !== undefined);
      const here = named ? options.seats.findIndex((s) => s.gameId === owner) : owner;
      state.ghosts.push({
        ...rest,
        tile: global(ghost.tile),
        owner: owner < 0 || here < 0 || here >= options.seats.length ? -1 : here,
        ...(named && owner >= 0 ? { ownerGame: owner } : {}),
      });
    }
  });

  // The board's first word to whoever watches it is where its clock stands.
  state.events = [
    {
      kind: 'phase_changed',
      tick: state.tick,
      phase: state.phase,
      round: state.round,
      phaseEndTick: state.phaseEndTick,
      pendingPhase: state.pendingPhase,
    },
  ];
  return state;
}
