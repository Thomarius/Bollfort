import { variantCost, variantKind, type BotProfile } from '@bollfort/config';
import {
  NEIGHBOURS_8,
  Structure,
  barrelsOf,
  cannonCentreX,
  cannonCentreY,
  firesItself,
  shotFlightTicks,
  isWallLike,
  neverFires,
  Terrain,
  canPlaceCannon,
  castleHolders,
  choosableCastles,
  distanceFixed,
  distanceSquared,
  footprintOf,
  inRepairReach,
  sameTeam,
  repairRadiusOf,
  specialRefusal,
  towerPrice,
  type Action,
  type CannonKind,
  type MatchState,
  type PlayerState,
  type Rng,
  type Cannon,
  type Castle,
} from '@bollfort/sim';

import { type Builder } from './building.js';
import type { IslandCentres } from './botTurn.js';
import { rivalsOf, ticksFor } from './botTurn.js';
import { type PlanningSlots } from './planning.js';
import { SealGraph, weakestWall } from './tactics.js';

/** Castles an opening choice may weigh beyond cost: those within this of the cheapest. */
const CASTLE_CHOICE_SLACK = 1.2;

/**
 * Clearance a cannon wants between itself and the nearest wall or shore.
 *
 * A cannon jammed against its own wall is what makes a breach there unrepairable. The
 * hole a shot leaves has the cannon on one side and, on a coastal wall, water on the
 * other — so the only tile free to build in is the hole itself, and a piece is at
 * least two cells from round three on. The size schedule stops dealing ones after
 * round two, which turns a one-tile gap from awkward into permanent.
 *
 * Two tiles is enough to leave a piece somewhere to land.
 *
 * It buys nothing in the *opening*, and cannot: a castle sits centred in its starting
 * ring, so at `ringRadiusTiles: 3` the free interior is a band exactly two tiles wide
 * and a 2x2 cannon spans it completely. Surveyed directly — sixteen legal opening
 * spots, every one of them at clearance one. Widening the ring to 4 does make room, and
 * took two-player round-one eliminations from 2 in 12 to none, but an 8x8 starting wall
 * is what the original had and what the game is built around, so the ring stayed at 3.
 *
 * Where this does bite is every round after the first, once a player holds enough
 * ground to have a choice. Before it existed, all 120 opening cannons across twelve
 * matches sat against the wall, because proximity to the enemy was the only thing being
 * scored.
 */
const CANNON_CLEARANCE = 2;

/**
 * What a corner of its wall is worth to a Fortified Tower's siting, against a point a wall tile and
 * three a tile of its weakest wall: enough that a corner decides wherever there is one (the
 * user's, 2026-11-21) — a 3x3 along the weakest wall makes 9 without one.
 */
const CORNER_POINTS = 9;

/** A gun's spot, with the wall it pins and its clearance from its own wall and the water. */
interface Spot {
  x: number;
  y: number;
  pinned: number;
  clear: number;
}

/** Where a bot stands: the castle it opens from, and where each gun it earns goes. */
export class Siting {
  constructor(
    private readonly playerId: number,
    private readonly profile: BotProfile,
    private readonly slots: PlanningSlots,
    private readonly islands: IslandCentres,
    private readonly builder: Builder,
    /** The guns it keeps at the least, a tower among them: `ai.planning.minGuns`. */
    private readonly minGuns = 0,
  ) {}

  private nextCannonTick = 0;

  /** The castle that is cheapest to wall, which on a rough island is several phases of work. */
  chooseCastle(state: MatchState, rng: Rng): Action | null {
    const player = state.players[this.playerId];
    if (!player || player.startingCastleId !== null) return null;
    // Weighing every castle's wall is a plan: with none left at the table, the next tick.
    if (!this.slots.take(state.tick)) return null;
    this.builder.forget();
    // A teammate's main castle in a campaign is refused, so never weighed (CAMPAIGN §6.1).
    const mine = choosableCastles(state, player);
    if (mine.length === 0) return null;
    // Co-op (the user's, 2026-11-29): chosen with the team in mind, each castle costed as the
    // wall round it and the castles teammates have already chosen, so a second castle is one
    // that shares their wall rather than one walled alone across the island.
    const theirs = state.castles.filter((c) =>
      state.players.some(
        (p) => p.id !== this.playerId && !p.eliminated && p.startingCastleId === c.id,
      ),
    );

    // A careless moment takes whichever castle comes to hand. The stream is drawn only by
    // a level with any carelessness, so careful levels play exactly as they did.
    const careless = this.profile.carelessness;
    if (careless > 0 && rng.nextFloat() < careless) {
      const pick = mine[rng.nextInt(mine.length)];
      return pick ? { kind: 'select_castle', player: this.playerId, castleId: pick.id } : null;
    }

    // Cheapest to wall is the obvious measure and a trap: it scores a castle by how
    // tightly it can be strangled, and so picks the one with the least ground around
    // it. Costing the wall that leaves room for guns instead picks a castle worth
    // holding. Falls back to the bare cost only if no castle has room at all, since
    // an unwallable start is worse than a cramped one.
    // One graph for every castle at every width: only the castle cut for differs.
    const graph = new SealGraph(state, this.playerId);
    const pick = (roomRadius: number): (typeof mine)[number] | null => {
      const costed: { castle: (typeof mine)[number]; cost: number }[] = [];
      for (const castle of mine) {
        const plan = graph.plan([...theirs, castle], false, roomRadius);
        if (plan !== null) costed.push({ castle, cost: plan.cost });
      }
      if (costed.length === 0) return null;
      const cheapest = costed.reduce((a, b) => (b.cost < a.cost ? b : a));
      if (this.profile.castleChoice === 'cheapest') return cheapest.castle;
      // Risk as flavour (PLAN 11.6), among castles whose roomy wall costs little more
      // than the cheapest, so nobody opens from a castle it cannot hold: offensive from
      // the one with most castles near it to reach for, defensive from the one farthest
      // from any opponent, whose shots then fly longest and come least often.
      const fair = costed.filter((c) => c.cost <= cheapest.cost * CASTLE_CHOICE_SLACK);
      const score =
        this.profile.castleChoice === 'central'
          ? (c: (typeof mine)[number]): number =>
              -mine.reduce((sum, o) => sum + (o === c ? 0 : Math.hypot(o.x - c.x, o.y - c.y)), 0)
          : (c: (typeof mine)[number]): number => {
              let nearest = Number.POSITIVE_INFINITY;
              for (const rival of rivalsOf(state, this.playerId)) {
                const at = this.islands.centre(state, rival.islandId);
                nearest = Math.min(nearest, Math.hypot(at.x - c.x, at.y - c.y));
              }
              return nearest;
            };
      return fair.reduce((a, b) => (score(b.castle) > score(a.castle) ? b : a)).castle;
    };

    const best = pick(this.profile.roomRadius) ?? pick(0) ?? (mine[0] as (typeof mine)[number]);
    return { kind: 'select_castle', player: this.playerId, castleId: best.id };
  }

  /**
   * Cannons go as close to the enemy as the walls allow: flight time scales with
   * distance and a cannon cannot fire again until its shot lands, so a gun ten tiles
   * nearer is simply a faster gun.
   */
  placeCannon(state: MatchState, rng: Rng): Action | null {
    const player = state.players[this.playerId];
    if (!player || player.cannonsToPlace <= 0) return null;
    // Siting a gun takes a person a moment too, and without this the search below ran
    // on every tick of a 25-second phase.
    if (state.tick < this.nextCannonTick) return null;
    this.nextCannonTick = state.tick + ticksFor(this.profile.placementBaseMs, state);

    // Its tower first, while it is for sale, so the cannons left go round it.
    if (player.special !== null && this.buysTower(state, player)) {
      const tower = { kind: variantKind(player.special), cost: variantCost(player.special) };
      const spot =
        tower.kind === 'fortified'
          ? this.siteFortified(state, player, tower.cost)
          : this.site(state, rng, player, tower);
      if (spot !== null)
        return { kind: 'place_cannon', player: this.playerId, ...spot, special: true };
    }
    const firing = this.handFired(state);
    const saturated = firing.length > 0 && this.saturated(state, firing);
    const spot = this.site(state, rng, player, { kind: 'cannon', cost: 1 }, saturated);
    if (this.skips(state, player, firing.length, saturated, spot)) {
      return { kind: 'skip_cannons', player: this.playerId };
    }
    return spot ? { kind: 'place_cannon', player: this.playerId, x: spot.x, y: spot.y } : null;
  }

  /**
   * Whether to give up the cannons left rather than place this one (`ai.cannonSkip`, the user's,
   * 2026-12-09): never below its level, at an opening, under rules without skipping, or below
   * `minGuns` firing, where any gun is firepower it lacks. Then never beside a pinned wall, and
   * once saturated only where the clearance is `safeClearance`. With nowhere to stand it simply
   * places nothing, as before: the phase ends for it without a skip.
   */
  private skips(
    state: MatchState,
    player: PlayerState,
    firing: number,
    saturated: boolean,
    spot: Spot | null,
  ): boolean {
    const rules = this.profile.cannonSkip;
    if (rules === null || spot === null) return false;
    if (state.ruleset.cannons.skipAfterMisses === null || player.openingPlacement) return false;
    if (firing < rules.minGuns) return false;
    if (spot.pinned > 0) return true;
    return saturated && spot.clear < rules.safeClearance;
  }

  /** Its guns fired by a click and standing on sealed ground, so firing next battle. */
  private handFired(state: MatchState): Cannon[] {
    return state.cannons.filter(
      (c) =>
        c.owner === this.playerId &&
        c.active &&
        !firesItself(c.kind) &&
        !neverFires(state.ruleset, c),
    );
  }

  /**
   * Whether its guns could fire more shells in a battle than it has clicks for: the battle,
   * less the moment before its first shot, over `fireIntervalMs`, against each barrel's shells
   * in the battle, a reload being the flight to its target — the nearest rival castle, or in a
   * campaign the sea `seaTargetTiles` past the nearest water.
   */
  private saturated(state: MatchState, firing: readonly Cannon[]): boolean {
    const rules = this.profile.cannonSkip;
    if (rules === null) return false;
    const hz = state.ruleset.tickRateHz;
    const combat = (state.ruleset.phases.combatMs * hz) / 1000;
    const clicks =
      (combat - (this.profile.readyDelayMs * hz) / 1000) /
      Math.max(1, (this.profile.fireIntervalMs * hz) / 1000);
    const targets =
      state.campaign === null
        ? state.castles.filter((c) => !sameTeam(state, this.playerId, c.islandId - 1))
        : [];
    if (state.campaign === null && targets.length === 0) return false;
    let shells = 0;
    for (const gun of firing) {
      const fromX = cannonCentreX(gun);
      const fromY = cannonCentreY(gun);
      let to: { x: number; y: number } | null = null;
      if (state.campaign === null) {
        let nearest = Number.POSITIVE_INFINITY;
        for (const c of targets) {
          const d = distanceSquared(fromX, fromY, c.x, c.y);
          if (d < nearest) {
            nearest = d;
            to = { x: c.x, y: c.y };
          }
        }
      } else {
        to = this.seaTarget(state, fromX, fromY, rules.seaTargetTiles);
      }
      if (to === null) continue;
      const flight = shotFlightTicks(state, gun, fromX, fromY, to.x, to.y);
      shells += (barrelsOf(gun) * combat) / Math.max(1, flight);
    }
    return shells >= clicks * rules.saturation;
  }

  /**
   * A point `beyond` tiles past the water nearest a gun, along the line to it: where a campaign's
   * shells at the fleet fly, for their flight. Null on a board with no water.
   */
  private seaTarget(
    state: MatchState,
    fromX: number,
    fromY: number,
    beyond: number,
  ): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let nearest = Number.POSITIVE_INFINITY;
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (state.terrain[y * state.width + x] !== Terrain.Water) continue;
        const d = distanceSquared(fromX, fromY, x, y);
        if (d < nearest) {
          nearest = d;
          best = { x, y };
        }
      }
    }
    if (best === null) return null;
    // In 256ths of a tile and exact, as the sim measures a flight.
    const length = distanceFixed(fromX, fromY, best.x, best.y);
    if (length === 0) return best;
    const scale = (length + beyond * 256) / length;
    return {
      x: Math.round(fromX + (best.x - fromX) * scale),
      y: Math.round(fromY + (best.y - fromY) * scale),
    };
  }

  /**
   * Whether to buy its tower now (docs/SPECIAL_TOWERS.md §3.5): whenever the rules sell it,
   * so long as it keeps `minGuns` guns at the least — a tower counted by its barrels, so one
   * for most, a Rapid Cannon as the cannons stacked in it; the cannons it costs not.
   */
  private buysTower(state: MatchState, player: PlayerState): boolean {
    if (player.special === null || specialRefusal(state, player) !== null) return false;
    // A Fortified Tower that never fires is wall, no gun at all.
    const guns = (gun: { kind: CannonKind; cost: number }): number =>
      neverFires(state.ruleset, gun) ? 0 : barrelsOf(gun);
    let owned = 0;
    for (const cannon of state.cannons) if (cannon.owner === this.playerId) owned += guns(cannon);
    const tower = { kind: variantKind(player.special), cost: variantCost(player.special) };
    // Its price, which a campaign's opening discount may make less than its cost (CAMPAIGN §10).
    const after = owned + player.cannonsToPlace - towerPrice(state, player) + guns(tower);
    // In a campaign the tower is the upgrade chosen, and guns count for less than holding the walls
    // (CAMPAIGN §10's sweeps): two guns kept are enough to buy it from the opening.
    const floor = state.campaign === null ? this.minGuns : Math.min(this.minGuns, 2);
    return after >= floor;
  }

  /**
   * Where a gun of this kind and cost goes, or null if nowhere. A tower stands only in ground round a
   * sealed castle, never in a pocket, which a breach elsewhere can leave castleless; the
   * Architect beside the walls it would repair, the rest toward the enemy.
   */
  private site(
    state: MatchState,
    rng: Rng,
    player: PlayerState,
    { kind, cost }: { kind: CannonKind; cost: number },
    /** Saturated, its guns' range is worth little: clearance before nearness, uncapped. */
    safety = false,
  ): Spot | null {
    const special = kind !== 'cannon';
    // Toward the other teams' castles; a teammate's is not the front line.
    const enemies = state.castles.filter((c) => !sameTeam(state, this.playerId, c.islandId - 1));
    // In co-op, near the castles it holds instead (the user's, 2026-11-29): a campaign has no
    // enemy castle, and teammates on one island would otherwise crowd the same roomy corner.
    const homes = this.homeCastles(state);
    const hazard = this.clearanceField(state, player.islandId);
    const [cw, ch] = footprintOf(state.ruleset, kind, cost);
    const main = special ? this.castleGround(state, player.islandId) : null;
    const guarded = kind === 'architect' ? this.guardedWall(state, player.islandId) : null;

    // A careless placement weighs proximity half by chance; decided once a gun, and drawn
    // only by a level with any carelessness.
    const careless = this.profile.carelessness;
    const noisy = careless > 0 && rng.nextFloat() < careless;

    let best: Spot | null = null;
    // Never pinned if there is any alternative, then room, then proximity: compared in
    // that order rather than summed, so there is no exchange rate to invent between them.
    let bestPinned = Number.MAX_SAFE_INTEGER;
    let bestRoom = -1;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (state.territory[y * state.width + x] !== player.islandId) continue;
        if (main !== null && main[y * state.width + x] !== 1) continue;
        if (canPlaceCannon(state, this.playerId, x, y, special) !== null) continue;

        let clear = Number.MAX_SAFE_INTEGER;
        for (let oy = 0; oy < ch; oy++) {
          for (let ox = 0; ox < cw; ox++) {
            clear = Math.min(clear, hazard[(y + oy) * state.width + x + ox] as number);
          }
        }
        // Capped, because clearance beyond this buys nothing and every extra tile of it
        // is a tile of range given away.
        const room = safety ? clear : Math.min(clear, CANNON_CLEARANCE);

        const pinned = this.pinnedWalls(state, player.islandId, x, y, cw, ch);

        let better: boolean;
        let score: number;
        if (guarded !== null) {
          // The Architect: the most of its wall within reach, the weakest counting most, before
          // room — with the larger reach it can stand clear of the wall and still reach it.
          score = this.reach(state, guarded, repairRadiusOf(state.ruleset, cost), x, y, cw, ch);
          better =
            pinned < bestPinned ||
            (pinned === bestPinned &&
              (score > bestScore || (score === bestScore && room > bestRoom)));
        } else {
          let nearest = Number.MAX_SAFE_INTEGER;
          for (const enemy of homes ?? enemies) {
            nearest = Math.min(nearest, distanceSquared(x, y, enemy.x, enemy.y));
          }
          score = -nearest + (noisy ? rng.nextFloat() * 5000 : 0);
          better =
            pinned < bestPinned ||
            (pinned === bestPinned &&
              (room > bestRoom || (room === bestRoom && score > bestScore)));
        }
        if (better) {
          bestPinned = pinned;
          bestRoom = room;
          bestScore = score;
          best = { x, y, pinned, clear };
        }
      }
    }
    return best;
  }

  /**
   * The castles this bot holds in a co-op campaign level, as the rules dealt them at the
   * resolution (`castleHolders`), else its main castle; null outside co-op, where its guns go
   * toward the enemy.
   */
  private homeCastles(state: MatchState): Castle[] | null {
    if (state.campaign === null) return null;
    if (state.players.filter((p) => !p.eliminated).length < 2) return null;
    const enclosed: boolean[] = [];
    for (const castle of state.castles) enclosed[castle.id] = castle.enclosed;
    const holders = castleHolders(state, enclosed);
    const held = state.castles.filter((_, k) => holders[k] === this.playerId);
    if (held.length > 0) return held;
    const main = state.players[this.playerId]?.startingCastleId;
    const own = state.castles.filter((c) => c.id === main);
    return own.length > 0 ? own : null;
  }

  /**
   * Where a Fortified Tower goes (§2.11): over a corner of its wall above all — `CORNER_POINTS` a
   * corner, so a corner decides wherever there is one (the user's, 2026-11-21), a corner being
   * the hardest part to rebuild — then over the most of its own wall, its weakest wall, where
   * shots breach it, counting three; then over the least sealed ground, which it takes from the
   * guns' room and the points. Anywhere it may stand if it covers no wall at all.
   */
  private siteFortified(
    state: MatchState,
    player: PlayerState,
    cost: number,
  ): { x: number; y: number } | null {
    const { width, height } = state;
    const [cw, ch] = footprintOf(state.ruleset, 'fortified', cost);
    const weight = this.guardedWall(state, player.islandId);
    const own = (x: number, y: number): boolean =>
      x >= 0 &&
      y >= 0 &&
      x < width &&
      y < height &&
      isWallLike(state.structure[y * width + x] as number) &&
      state.islandId[y * width + x] === player.islandId;
    let best: { x: number; y: number } | null = null;
    let bestScore = -1;
    let bestGround = Number.MAX_SAFE_INTEGER;
    for (let y = 0; y <= height - ch; y++) {
      for (let x = 0; x <= width - cw; x++) {
        if (canPlaceCannon(state, this.playerId, x, y, true) !== null) continue;
        let score = 0;
        let ground = 0;
        for (let oy = 0; oy < ch; oy++) {
          for (let ox = 0; ox < cw; ox++) {
            const tx = x + ox;
            const ty = y + oy;
            const i = ty * width + tx;
            if (state.structure[i] !== Structure.Wall) {
              ground++;
              continue;
            }
            score += weight[i] as number;
            // A corner: where the wall turns, wall on exactly two sides, one across and one
            // along — not the middle of a thickened wall, which has wall on three or four.
            const across = Number(own(tx - 1, ty)) + Number(own(tx + 1, ty));
            const along = Number(own(tx, ty - 1)) + Number(own(tx, ty + 1));
            if (across === 1 && along === 1) score += CORNER_POINTS;
          }
        }
        if (score > bestScore || (score === bestScore && ground < bestGround)) {
          bestScore = score;
          bestGround = ground;
          best = { x, y };
        }
      }
    }
    return best;
  }

  /**
   * The ground round this player's sealed castles, as 1s: the territory reached from a sealed
   * castle, eight ways as the escape flood goes, so without the pockets apart from it.
   */
  private castleGround(state: MatchState, islandId: number): Uint8Array {
    const mark = new Uint8Array(state.width * state.height);
    const queue: number[] = [];
    for (const castle of state.castles) {
      if (castle.islandId !== islandId || !castle.enclosed) continue;
      const i = castle.y * state.width + castle.x;
      if (state.territory[i] === islandId && mark[i] === 0) {
        mark[i] = 1;
        queue.push(i);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head] as number;
      const x = i % state.width;
      const y = (i - x) / state.width;
      for (const [ox, oy] of NEIGHBOURS_8) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
        const j = ny * state.width + nx;
        if (mark[j] === 1 || state.territory[j] !== islandId) continue;
        mark[j] = 1;
        queue.push(j);
      }
    }
    return mark;
  }

  /**
   * What an Architect would guard, by tile: its own wall 1, its weakest wall — where shots
   * breach it — 3, so it stands by the stretch breached most.
   */
  private guardedWall(state: MatchState, islandId: number): Uint8Array {
    const weight = new Uint8Array(state.width * state.height);
    for (let i = 0; i < weight.length; i++) {
      if (state.structure[i] === Structure.Wall && state.owner[i] === islandId) weight[i] = 1;
    }
    for (const i of weakestWall(state, this.playerId)) weight[i] = 3;
    return weight;
  }

  /** The guarded wall within an Architect's reach of a footprint (`inRepairReach`), by weight. */
  private reach(
    state: MatchState,
    guarded: Uint8Array,
    r: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ): number {
    let sum = 0;
    const footprint = { x, y, w, h };
    const out = Math.ceil(r);
    for (let ty = Math.max(0, y - out); ty <= Math.min(state.height - 1, y + h - 1 + out); ty++) {
      for (let tx = Math.max(0, x - out); tx <= Math.min(state.width - 1, x + w - 1 + out); tx++) {
        if (inRepairReach(footprint, r, tx, ty)) sum += guarded[ty * state.width + tx] as number;
      }
    }
    return sum;
  }

  /**
   * Wall tiles beside a cannon footprint that a single shot would turn into a permanent
   * hole.
   *
   * A wall block touching the cannon's side, with nothing buildable beyond it — water,
   * another island, the map's edge. Shot out, its hole is bounded by the cannon on one
   * side and that on the other, and the wall carries on either side of it, so the only
   * cell free to build in is the hole itself. One-cell pieces stop being dealt after
   * the early rounds, so from then on it can never be closed, and the castle behind it
   * is lost for good. Clearance alone did not separate this from a cannon against an
   * inland wall, which leaves a piece somewhere to land: every spot in a tight ring
   * touches some wall, and the tie went to range — toward the enemy, which is where the
   * coast usually is.
   */
  private pinnedWalls(
    state: MatchState,
    islandId: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ): number {
    const buildable = (tx: number, ty: number): boolean => {
      if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return false;
      const i = ty * state.width + tx;
      if (state.terrain[i] !== Terrain.Land || state.islandId[i] !== islandId) return false;
      const s = state.structure[i];
      return s === Structure.Empty || s === Structure.Wall;
    };
    let pinned = 0;
    const check = (tx: number, ty: number, dx: number, dy: number): void => {
      if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return;
      const i = ty * state.width + tx;
      if (state.structure[i] !== Structure.Wall || state.islandId[i] !== islandId) return;
      if (!buildable(tx + dx, ty + dy)) pinned++;
    };
    for (let ox = 0; ox < w; ox++) {
      check(x + ox, y - 1, 0, -1);
      check(x + ox, y + h, 0, 1);
    }
    for (let oy = 0; oy < h; oy++) {
      check(x - 1, y + oy, -1, 0);
      check(x + w, y + oy, 1, 0);
    }
    return pinned;
  }

  /**
   * Chebyshev distance from every tile to the nearest thing a cannon should stand off
   * from: this player's own wall, or water.
   *
   * Own wall, because that is what has to be repaired under fire. Water, because a wall
   * that runs along the coast has nothing behind it either — a cannon pressed against
   * the shore leaves the future wall there the same one-tile gap.
   *
   * Eight-connected unit steps, which is exactly Chebyshev distance, and one pass over
   * the board rather than a scan per candidate.
   */
  private clearanceField(state: MatchState, islandId: number): Int32Array {
    const size = state.width * state.height;
    const dist = new Int32Array(size).fill(0x7fffffff);
    const queue = new Int32Array(size);
    let tail = 0;

    for (let i = 0; i < size; i++) {
      const hazard =
        state.terrain[i] === Terrain.Water ||
        (state.structure[i] === Structure.Wall && state.islandId[i] === islandId);
      if (!hazard) continue;
      dist[i] = 0;
      queue[tail++] = i;
    }

    for (let head = 0; head < tail; head++) {
      const i = queue[head] as number;
      const x = i % state.width;
      const y = (i - x) / state.width;
      const next = (dist[i] as number) + 1;
      for (const [ox, oy] of NEIGHBOURS_8) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
        const j = ny * state.width + nx;
        if (dist[j] !== 0x7fffffff) continue;
        dist[j] = next;
        queue[tail++] = j;
      }
    }
    return dist;
  }
}
