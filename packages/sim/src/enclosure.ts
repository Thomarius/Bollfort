import { NEIGHBOURS_4, NEIGHBOURS_8 } from './grid.js';
import { heldCastles } from './campaign/coop.js';
import { isWallLike, Structure, Terrain, type MatchState } from './types.js';

/**
 * The enclosure solver — the most load-bearing function in the simulation.
 *
 * A castle counts only when a complete wall loop on land separates it from the open
 * map. The coastline is worth nothing: water is traversable by the escape flood, so
 * a shoreline gap leaks exactly like a missing wall block.
 *
 * Only walls block. Castles and cannons do not, which stops a player from parking a
 * cannon in a gap and calling the loop sealed.
 *
 * The flood is 8-connected while the wall is not, which is what forces a wall to turn
 * its corners: the sea slips through a diagonal join, so two blocks meeting at a point
 * do not seal and the corner block has to actually be there.
 */
export interface EnclosureResult {
  /** 1 where a tile is reachable from the map border without crossing a wall. */
  outside: Uint8Array;
  /** Owning player + 1 for tiles inside a sealed region holding that player's castle. */
  territory: Uint8Array;
  /** Indexed by castle id. */
  castleEnclosed: boolean[];
  /** Indexed by player id. */
  enclosedCastlesByPlayer: number[];
  /** Indexed by position in `state.cannons`. */
  cannonActive: boolean[];
}

/** The neighbour lists as offsets, for the flood's inner loop. */
const offsets = (list: readonly (readonly [number, number])[]) => ({
  dx: Int8Array.from(list, ([x]) => x),
  dy: Int8Array.from(list, ([, y]) => y),
});
const OFFSETS_4 = offsets(NEIGHBOURS_4);
const OFFSETS_8 = offsets(NEIGHBOURS_8);

/**
 * The floods' working arrays, kept between calls: the enclosure is computed at every
 * placement, by every bot's plan and by the client's preview, and nothing it returns is
 * one of these.
 */
let scratch: { queue: Int32Array; region: Int32Array } | null = null;

function scratchFor(size: number): { queue: Int32Array; region: Int32Array } {
  if (scratch === null || scratch.queue.length !== size) {
    scratch = { queue: new Int32Array(size), region: new Int32Array(size) };
  }
  return scratch;
}

export function computeEnclosure(state: MatchState): EnclosureResult {
  if (state.campaign === null) {
    const shapes = shapesOf(state);
    if (shapes.whole) return byIslands(state, shapes);
  }
  return enclosureByFlood(state);
}

/**
 * The whole map flooded from its edge: what `computeEnclosure` does where the islands cannot
 * be solved alone, and in a campaign. The reference the islands' solve is tested against.
 */
export function enclosureByFlood(state: MatchState): EnclosureResult {
  const { width: w, height: h, structure } = state;
  const size = w * h;
  const { dx, dy } = state.ruleset.enclosure.connectivity === 8 ? OFFSETS_8 : OFFSETS_4;
  const reach = dx.length;
  const { queue, region } = scratchFor(size);

  // Flood inward from the border. Water is traversable — the sea is "outside".
  const outside = new Uint8Array(size);
  let head = 0;
  let tail = 0;

  const seed = (x: number, y: number): void => {
    const i = y * w + x;
    if (outside[i] === 1 || isWallLike(structure[i] as number)) return;
    outside[i] = 1;
    queue[tail++] = i;
  };
  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }

  while (head < tail) {
    const i = queue[head++] as number;
    const x = i % w;
    const y = (i - x) / w;
    for (let k = 0; k < reach; k++) {
      const nx = x + (dx[k] as number);
      const ny = y + (dy[k] as number);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (outside[ni] === 1 || isWallLike(structure[ni] as number)) continue;
      outside[ni] = 1;
      queue[tail++] = ni;
    }
  }

  // A castle survives only if the flood never reached any of its tiles.
  const castleEnclosed: boolean[] = [];
  for (const castle of state.castles) {
    let enclosed = true;
    for (let oy = 0; oy < castle.h && enclosed; oy++) {
      for (let ox = 0; ox < castle.w; ox++) {
        if (outside[(castle.y + oy) * w + castle.x + ox] === 1) {
          enclosed = false;
          break;
        }
      }
    }
    castleEnclosed[castle.id] = enclosed;
  }

  // Counted before the regions, since whether a pocket is territory depends on it.
  // A campaign's castles stand on the team's one island and go to the players who hold them
  // (CAMPAIGN §6.1); versus play's are their island's player's.
  const campaign = state.campaign !== null;
  const enclosedCastlesByPlayer = campaign
    ? heldCastles(state, castleEnclosed)
    : new Array<number>(state.players.length).fill(0);
  for (const castle of state.castles) {
    if (campaign || !castleEnclosed[castle.id]) continue;
    const player = castle.islandId - 1;
    enclosedCastlesByPlayer[player] = (enclosedCastlesByPlayer[player] as number) + 1;
  }
  // In a campaign a pocket counts while the team holds a sealed castle anywhere.
  const teamHolds = campaign && enclosedCastlesByPlayer.some((n) => n > 0);

  // A sealed region holding one of an island's castles is that island's territory. One
  // holding none — a pocket — is too, as in the original, while its island's player
  // holds a sealed castle somewhere (`castlelessRegionsCount`): a gun there fires, its
  // tiles score, and it all goes the moment the last castle is breached. Without a castle
  // sealed a pocket is nothing, so it can never keep a player in the round on its own.
  const pockets = state.ruleset.enclosure.castlelessRegionsCount;
  region.fill(-1);
  const regionOwner: number[] = [];
  let regionCount = 0;

  for (let start = 0; start < size; start++) {
    if (outside[start] === 1 || region[start] !== -1) continue;
    if (isWallLike(structure[start] as number)) continue;
    const id = regionCount++;
    head = 0;
    tail = 0;
    queue[tail++] = start;
    region[start] = id;
    let owner = 0;
    // The island the region lies on. Only one: islands are parted by sea, which the
    // escape flood crosses, so no sealed region spans two.
    let island = 0;

    while (head < tail) {
      const i = queue[head++] as number;
      const x = i % w;
      const y = (i - x) / w;
      if (structure[i] === Structure.Castle) owner = state.islandId[i] as number;
      if (island === 0) island = state.islandId[i] as number;
      for (let k = 0; k < reach; k++) {
        const nx = x + (dx[k] as number);
        const ny = y + (dy[k] as number);
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (outside[ni] === 1 || region[ni] !== -1) continue;
        if (isWallLike(structure[ni] as number)) continue;
        region[ni] = id;
        queue[tail++] = ni;
      }
    }
    if (owner === 0 && pockets && island > 0) {
      const player = state.players[island - 1];
      if (campaign) {
        if (teamHolds) owner = island;
      } else if (
        player !== undefined &&
        !player.eliminated &&
        (enclosedCastlesByPlayer[player.id] as number) > 0
      ) {
        owner = island;
      }
    }
    regionOwner[id] = owner;
  }

  const territory = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const id = region[i] as number;
    if (id >= 0) territory[i] = (regionOwner[id] ?? 0) as number;
  }

  // A cannon fires only from inside its owner's sealed territory: their island's, which in a
  // campaign is the team's.
  const islandOf = (player: number): number => state.players[player]?.islandId ?? player + 1;
  const cannonActive: boolean[] = [];
  for (let c = 0; c < state.cannons.length; c++) {
    const cannon = state.cannons[c] as (typeof state.cannons)[number];
    if (cannon.kind === 'fortified') {
      // Wall itself, never territory: active while it touches its owner's sealed ground.
      cannonActive[c] = state.ruleset.cannons.inertWhenNotEnclosed
        ? touchesTerritory(territory, w, h, cannon, islandOf(cannon.owner))
        : true;
      continue;
    }
    let active = true;
    for (let oy = 0; oy < cannon.h && active; oy++) {
      for (let ox = 0; ox < cannon.w; ox++) {
        if (territory[(cannon.y + oy) * w + cannon.x + ox] !== islandOf(cannon.owner)) {
          active = false;
          break;
        }
      }
    }
    cannonActive[c] = state.ruleset.cannons.inertWhenNotEnclosed ? active : true;
  }

  return { outside, territory, castleEnclosed, enclosedCastlesByPlayer, cannonActive };
}

/** Whether a tile orthogonally beside this footprint, outside it, is this island's territory. */
function touchesTerritory(
  territory: Uint8Array,
  w: number,
  h: number,
  box: { x: number; y: number; w: number; h: number },
  mark: number,
): boolean {
  const at = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && territory[y * w + x] === mark;
  for (let ox = 0; ox < box.w; ox++) {
    if (at(box.x + ox, box.y - 1) || at(box.x + ox, box.y + box.h)) return true;
  }
  for (let oy = 0; oy < box.h; oy++) {
    if (at(box.x - 1, box.y + oy) || at(box.x + box.w, box.y + oy)) return true;
  }
  return false;
}

/** Runs the solver and writes the outcome back into the match state. */
export function applyEnclosure(state: MatchState): EnclosureResult {
  const result = computeEnclosure(state);
  state.territory = result.territory;
  for (const castle of state.castles) castle.enclosed = result.castleEnclosed[castle.id] ?? false;
  for (let c = 0; c < state.cannons.length; c++) {
    (state.cannons[c] as (typeof state.cannons)[number]).active = result.cannonActive[c] ?? false;
  }
  for (const player of state.players) {
    player.enclosedCastles = result.enclosedCastlesByPlayer[player.id] ?? 0;
  }
  return result;
}

/** What a solve of one island gives: as `EnclosureResult`, but for the flood from the border. */
export type IslandEnclosureResult = Omit<EnclosureResult, 'outside'>;

/**
 * An island's part of the map as the enclosure sees it, worked out once a map: its land and
 * the water only it can enclose, as a graph of its own.
 */
interface IslandShape {
  /** Map index by local index, ascending. */
  tiles: Int32Array;
  /** Local index by map index, -1 off the island. */
  localOf: Int32Array;
  /** Each tile's neighbours by local index: `next[start[j]]` to `next[start[j + 1]]`. */
  start: Int32Array;
  next: Int32Array;
  /** 1 where the tile touches the open sea or the map's edge: where the escape flood comes in. */
  entry: Uint8Array;
  /**
   * The solve's working arrays, kept between calls as the flood's are (`scratch`): nothing
   * outlives the call that fills them but `outside` and `owned`, read before the next.
   */
  queue: Int32Array;
  blocked: Uint8Array;
  outside: Uint8Array;
  owned: Uint8Array;
  seen: Uint8Array;
}

/** A map's islands as the enclosure sees them, worked out once a map. */
interface Shapes {
  /** 1 on the open sea, outside whatever stands anywhere. */
  open: Uint8Array;
  /** By island id: its shape, or null where it cannot be solved alone. */
  islands: (IslandShape | null)[];
  /** Every island solves alone and every tile is open sea or some island's: the map is theirs. */
  whole: boolean;
}

/** By terrain, then connectivity. */
const islandShapes = new WeakMap<Uint8Array, Map<number, Shapes>>();

/**
 * Each island's shape. The open sea — water joined to the map's edge through water alone — is
 * outside whatever stands anywhere, since nothing is ever built on water. So a tile is outside
 * exactly when the flood reaches it from the open sea or the map's edge through the island's own
 * ground and the water only it encloses — never through another island's, which is why an island
 * whose ground or enclosed water touches another's is left to the whole map's solve.
 */
function shapesOf(state: MatchState): Shapes {
  const { width: w, height: h, terrain, islandId } = state;
  const connectivity = state.ruleset.enclosure.connectivity;
  let byConnectivity = islandShapes.get(terrain);
  if (byConnectivity === undefined) {
    byConnectivity = new Map();
    islandShapes.set(terrain, byConnectivity);
  }
  const known = byConnectivity.get(connectivity);
  if (known !== undefined) return known;

  const { dx, dy } = connectivity === 8 ? OFFSETS_8 : OFFSETS_4;
  const size = w * h;
  const water = (i: number): boolean => islandId[i] === 0 && terrain[i] !== Terrain.Land;
  const neighbours = (i: number, visit: (n: number) => void): void => {
    const x = i % w;
    const y = (i - x) / w;
    for (let k = 0; k < dx.length; k++) {
      const nx = x + (dx[k] as number);
      const ny = y + (dy[k] as number);
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) visit(ny * w + nx);
    }
  };
  const onEdge = (i: number): boolean => {
    const x = i % w;
    const y = (i - x) / w;
    return x === 0 || y === 0 || x === w - 1 || y === h - 1;
  };

  // The open sea.
  const open = new Uint8Array(size);
  const queue: number[] = [];
  for (let i = 0; i < size; i++) {
    if (onEdge(i) && water(i)) {
      open[i] = 1;
      queue.push(i);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    neighbours(queue[head] as number, (n) => {
      if (open[n] === 1 || !water(n)) return;
      open[n] = 1;
      queue.push(n);
    });
  }

  let islands = 0;
  for (let i = 0; i < size; i++) islands = Math.max(islands, islandId[i] as number);
  const shapes: (IslandShape | null)[] = [null];
  const covered = open.slice();
  for (let island = 1; island <= islands; island++) {
    // Its ground, and what the flood could cross from it without the open sea.
    const member = new Uint8Array(size);
    const found: number[] = [];
    for (let i = 0; i < size; i++) {
      if (islandId[i] === island) {
        member[i] = 1;
        found.push(i);
      }
    }
    let alone = found.length > 0;
    for (let head = 0; head < found.length && alone; head++) {
      neighbours(found[head] as number, (n) => {
        if (member[n] === 1 || open[n] === 1) return;
        if (islandId[n] !== 0 && islandId[n] !== island) alone = false;
        else if (islandId[n] === 0 && terrain[n] === Terrain.Land) alone = false;
        member[n] = 1;
        found.push(n);
      });
    }
    if (!alone) {
      shapes.push(null);
      continue;
    }
    const tiles = Int32Array.from(found.sort((a, b) => a - b));
    for (const i of tiles) covered[i] = 1;
    const localOf = new Int32Array(size).fill(-1);
    tiles.forEach((i, j) => (localOf[i] = j));
    const start = new Int32Array(tiles.length + 1);
    const next: number[] = [];
    const entry = new Uint8Array(tiles.length);
    tiles.forEach((i, j) => {
      start[j] = next.length;
      if (onEdge(i)) entry[j] = 1;
      neighbours(i, (n) => {
        if (open[n] === 1) entry[j] = 1;
        else if (localOf[n] !== -1) next.push(localOf[n] as number);
      });
    });
    start[tiles.length] = next.length;
    shapes.push({
      tiles,
      localOf,
      start,
      next: Int32Array.from(next),
      entry,
      queue: new Int32Array(tiles.length),
      blocked: new Uint8Array(tiles.length),
      outside: new Uint8Array(tiles.length),
      owned: new Uint8Array(tiles.length),
      seen: new Uint8Array(tiles.length),
    });
  }
  const result: Shapes = {
    open,
    islands: shapes,
    whole:
      shapes.every((shape, island) => island === 0 || shape !== null) &&
      covered.every((c) => c === 1),
  };
  byConnectivity.set(connectivity, result);
  return result;
}

/**
 * An island solved: by local index, the escape flood's reach and its player's sealed ground —
 * the shape's own arrays, good until the island is solved again.
 */
interface IslandSolve {
  outside: Uint8Array;
  owned: Uint8Array;
}

/**
 * One island's escape flood and sealed regions on `structure`, exactly as `computeEnclosure`
 * finds them there; its castles' state written into `castleEnclosed`, by castle id.
 */
function solveIsland(
  state: MatchState,
  shape: IslandShape,
  island: number,
  structure: Uint8Array,
  castleEnclosed: boolean[],
): IslandSolve {
  const { tiles, localOf, start, next, entry, queue, blocked, outside, owned, seen } = shape;
  const n = tiles.length;

  // Each tile's wall read once: the floods below look at every tile once for each neighbour.
  for (let j = 0; j < n; j++) {
    blocked[j] = isWallLike(structure[tiles[j] as number] as number) ? 1 : 0;
  }
  outside.fill(0);
  owned.fill(0);
  seen.fill(0);

  // The escape flood, from where the open sea and the map's edge meet the island.
  let tail = 0;
  for (let j = 0; j < n; j++) {
    if (entry[j] === 1 && blocked[j] === 0) {
      outside[j] = 1;
      queue[tail++] = j;
    }
  }
  for (let head = 0; head < tail; head++) {
    const j = queue[head] as number;
    const end = start[j + 1] as number;
    for (let e = start[j] as number; e < end; e++) {
      const m = next[e] as number;
      if (outside[m] === 1 || blocked[m] === 1) continue;
      outside[m] = 1;
      queue[tail++] = m;
    }
  }

  let enclosedHere = 0;
  for (const castle of state.castles) {
    if (castle.islandId !== island) continue;
    let enclosed = true;
    for (let oy = 0; oy < castle.h && enclosed; oy++) {
      for (let ox = 0; ox < castle.w; ox++) {
        const j = localOf[(castle.y + oy) * state.width + castle.x + ox] as number;
        if (j === -1 || outside[j] === 1) {
          enclosed = false;
          break;
        }
      }
    }
    castleEnclosed[castle.id] = enclosed;
    if (enclosed) enclosedHere++;
  }

  // The sealed regions; a pocket is the island's while its player holds a sealed castle.
  const player = state.players[island - 1];
  const pocketsHeld =
    state.ruleset.enclosure.castlelessRegionsCount &&
    player !== undefined &&
    !player.eliminated &&
    enclosedHere > 0;
  for (let s = 0; s < n; s++) {
    if (outside[s] === 1 || seen[s] === 1 || blocked[s] === 1) continue;
    seen[s] = 1;
    tail = 0;
    queue[tail++] = s;
    let castle = false;
    let land = false;
    for (let head = 0; head < tail; head++) {
      const j = queue[head] as number;
      const i = tiles[j] as number;
      if (structure[i] === Structure.Castle) castle = true;
      if (state.islandId[i] !== 0) land = true;
      const end = start[j + 1] as number;
      for (let e = start[j] as number; e < end; e++) {
        const m = next[e] as number;
        if (outside[m] === 1 || seen[m] === 1 || blocked[m] === 1) continue;
        seen[m] = 1;
        queue[tail++] = m;
      }
    }
    if (!castle && !(land && pocketsHeld)) continue;
    for (let k = 0; k < tail; k++) owned[queue[k] as number] = 1;
  }
  return { outside, owned };
}

/**
 * Whether each gun fires from where it stands, on `territory`: from inside its owner's sealed
 * ground, or, a Fortified Tower, touching it. Only the guns standing on `island` when given,
 * the rest as the state holds them.
 */
function gunsActive(state: MatchState, territory: Uint8Array, island?: number): boolean[] {
  const { width: w, height: h } = state;
  // Their island's, which in a campaign is the team's.
  const islandOf = (player: number): number => state.players[player]?.islandId ?? player + 1;
  const inert = state.ruleset.cannons.inertWhenNotEnclosed;
  const cannonActive: boolean[] = [];
  for (let c = 0; c < state.cannons.length; c++) {
    const cannon = state.cannons[c] as (typeof state.cannons)[number];
    if (island !== undefined && state.islandId[cannon.y * w + cannon.x] !== island) {
      cannonActive[c] = cannon.active;
      continue;
    }
    if (!inert) {
      cannonActive[c] = true;
      continue;
    }
    if (cannon.kind === 'fortified') {
      // Wall itself, never territory: active while it touches its owner's sealed ground.
      cannonActive[c] = touchesTerritory(territory, w, h, cannon, islandOf(cannon.owner));
      continue;
    }
    let active = true;
    for (let oy = 0; oy < cannon.h && active; oy++) {
      for (let ox = 0; ox < cannon.w; ox++) {
        if (territory[(cannon.y + oy) * w + cannon.x + ox] !== islandOf(cannon.owner)) {
          active = false;
          break;
        }
      }
    }
    cannonActive[c] = active;
  }
  return cannonActive;
}

/**
 * The whole map's enclosure as its islands' own, where the map is theirs (`Shapes.whole`): the
 * open sea outside, each island solved alone over its graph — no flood of the sea, no division
 * for a tile's place. Half the whole flood's work and less (ARCHIVE 17n).
 */
function byIslands(state: MatchState, shapes: Shapes): EnclosureResult {
  const size = state.width * state.height;
  const outside = shapes.open.slice();
  const territory = new Uint8Array(size);
  const castleEnclosed: boolean[] = [];
  for (const castle of state.castles) castleEnclosed[castle.id] = false;
  for (let island = 1; island < shapes.islands.length; island++) {
    const shape = shapes.islands[island] as IslandShape;
    const solved = solveIsland(state, shape, island, state.structure, castleEnclosed);
    const { tiles } = shape;
    for (let j = 0; j < tiles.length; j++) {
      const i = tiles[j] as number;
      if (solved.outside[j] === 1) outside[i] = 1;
      if (solved.owned[j] === 1) territory[i] = island;
    }
  }
  const enclosedCastlesByPlayer = new Array<number>(state.players.length).fill(0);
  for (const castle of state.castles) {
    if (!castleEnclosed[castle.id]) continue;
    const player = castle.islandId - 1;
    enclosedCastlesByPlayer[player] = (enclosedCastlesByPlayer[player] as number) + 1;
  }
  const cannonActive = gunsActive(state, territory);
  return { outside, territory, castleEnclosed, enclosedCastlesByPlayer, cannonActive };
}

/**
 * The enclosure with only `island` solved again, on `structure` — the board's own when absent:
 * the same as `computeEnclosure` on that island, everywhere else what the state holds. A tenth
 * of the whole map's work at eight players, where the whole map's was 43% of the bots' time
 * (ARCHIVE 17n). Null where the island cannot be solved alone (`shapesOf`) and in a campaign,
 * whose castles are held across its one island by players (`heldCastles`).
 */
export function islandEnclosure(
  state: MatchState,
  island: number,
  structure: Uint8Array = state.structure,
): IslandEnclosureResult | null {
  if (state.campaign !== null) return null;
  const shape = shapesOf(state).islands[island];
  if (shape === undefined || shape === null) return null;
  const castleEnclosed: boolean[] = [];
  for (const castle of state.castles) castleEnclosed[castle.id] = castle.enclosed;
  const solved = solveIsland(state, shape, island, structure, castleEnclosed);
  let enclosedHere = 0;
  for (const castle of state.castles) {
    if (castle.islandId === island && castleEnclosed[castle.id] === true) enclosedHere++;
  }
  const enclosedCastlesByPlayer = state.players.map((p) => p.enclosedCastles);
  enclosedCastlesByPlayer[island - 1] = enclosedHere;
  const territory = state.territory.slice();
  const { tiles } = shape;
  for (let j = 0; j < tiles.length; j++) {
    territory[tiles[j] as number] = solved.owned[j] === 1 ? island : 0;
  }
  const cannonActive = gunsActive(state, territory, island);
  return { territory, castleEnclosed, enclosedCastlesByPlayer, cannonActive };
}

/**
 * `applyEnclosure` after a change to `island`'s board alone, such as a piece laid on it: the rest
 * of the board's enclosure, refreshed by every placement, resolution and build phase's opening,
 * stands as it was. Where the island cannot be solved alone, the whole map is.
 */
export function applyIslandEnclosure(state: MatchState, island: number): void {
  const result = islandEnclosure(state, island);
  if (result === null) {
    applyEnclosure(state);
    return;
  }
  state.territory = result.territory;
  for (const castle of state.castles) {
    if (castle.islandId === island) castle.enclosed = result.castleEnclosed[castle.id] ?? false;
  }
  const w = state.width;
  for (let c = 0; c < state.cannons.length; c++) {
    const cannon = state.cannons[c] as (typeof state.cannons)[number];
    if (state.islandId[cannon.y * w + cannon.x] === island) {
      cannon.active = result.cannonActive[c] ?? false;
    }
  }
  const player = state.players[island - 1];
  if (player !== undefined) {
    player.enclosedCastles = result.enclosedCastlesByPlayer[island - 1] ?? 0;
  }
}
