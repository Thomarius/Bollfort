import {
  SHIP_KINDS,
  variantConfig,
  variantOf,
  type BotProfile,
  type LightningVariant,
  type TowerCost,
} from '@bollfort/config';
import {
  FACINGS,
  SHIP_SIZE,
  Structure,
  besideLand,
  cannonCentreX,
  cannonCentreY,
  craterTilesOf,
  distanceSquared,
  findReadyCannon,
  fireRingOf,
  hauntedOf,
  isAwake,
  isImpactTower,
  isLoaded,
  ringOffsets,
  shipPosition,
  shotFlightTicks,
  strikesOnFiring,
  subwooferOf,
  targetAt,
  targetsNear,
  traceLaser,
  walkRay,
  waveRays,
  type Cannon,
  type Grunt,
  type MatchState,
  type Rng,
  type Ship,
  upgradesOf,
  sameTeam,
} from '@bollfort/sim';

/**
 * Where to aim for a shot of this player's to meet the ship along its present run: the tile under
 * its middle as it will be when the shot lands, from the gun that would fire, worked out again from
 * the new tile a few times, since the tile chooses the gun and the gun the flight. A bot's lead, and
 * the campaign's training's help with leading (docs/CAMPAIGN_TUTORIAL.md §4). Null with no gun
 * ready or the tile off the map.
 */
export function leadOnShip(
  state: MatchState,
  playerId: number,
  ship: Ship,
): { x: number; y: number; flight: number; now: { x: number; y: number } } | null {
  const now = middleTile(shipPosition(ship, state.tick));
  let at = now;
  let flight = 0;
  for (let i = 0; i < 3; i++) {
    const f = flightFrom(state, playerId, at.x, at.y);
    if (f === null) return null;
    flight = f;
    at = middleTile(shipPosition(ship, state.tick + flight));
  }
  if (at.x < 0 || at.y < 0 || at.x >= state.width || at.y >= state.height) return null;
  return { ...at, flight, now };
}

/** The flight of a shot fired now at (x, y), from the gun the rules would fire; null for none. */
function flightFrom(state: MatchState, playerId: number, x: number, y: number): number | null {
  const cannon = findReadyCannon(state, playerId, x, y);
  if (cannon === null) return null;
  return delayOf(state, cannon, x, y);
}

/**
 * How long until a shot from this gun at (x, y) does its work, or null out of range: a shell's
 * flight; nothing for a bolt or a beam, which strike on the tick they fire; a wave's travel.
 */
function delayOf(state: MatchState, cannon: Cannon, x: number, y: number): number | null {
  const fromX = cannonCentreX(cannon);
  const fromY = cannonCentreY(cannon);
  const range = state.ruleset.shots.maxRangeTiles;
  if (range !== null && distanceSquared(fromX, fromY, x, y) > range * range) return null;
  if (cannon.kind === 'subwoofer') {
    const along = Math.max(Math.abs(x - fromX), Math.abs(y - fromY));
    const speed = subwooferOf(state, cannon.cost).waveTilesPerSecond;
    return Math.ceil((along * state.ruleset.tickRateHz) / speed);
  }
  if (strikesOnFiring(cannon.kind)) return 0;
  return shotFlightTicks(state, cannon, fromX, fromY, x, y);
}

/**
 * A bot's aim in a campaign level (docs/CAMPAIGN.md CA12): at the fleet's ships and the grunts
 * ashore, where versus play's `Gunner` aims at rivals' walls, of which a campaign has none.
 *
 * In order, as the user ranked the danger: a **transport at the coast** — or bound for it on its
 * present run — which lands grunts at every build phase; then a grunt facing the team's wall or a
 * castle nobody held, before its one blow of the battle; then any other ship; then any other
 * grunt. Among ships the one fewest hits from sinking first, then the nearest in flight; among
 * grunts the nearest. A ship its team's shots in the air will sink, and a grunt one is already
 * headed for, are left be.
 *
 * It leads a ship along its present run only, which is what a person sees it do: where the run
 * ends it may turn, and the bot cannot know where. A shot is led right at the level's
 * `fleetAccuracy`; a miss is not led — aimed where the ship is — as the user's were: fitted to
 * their sessions of 2026-11-29 (CAMPAIGN CA12), whose shells at sea hit 53 % and whose misses fell
 * behind the ship along its course, 1.75 tiles on average. A shot at a grunt that misses is a tile
 * off (`aim.fleetUnledShare` sets the share of misses not led).
 */
export class FleetAim {
  constructor(
    private readonly playerId: number,
    private readonly profile: BotProfile,
  ) {}

  /** The tile to fire at now, or null with nothing worth a shot or no gun ready. */
  aim(state: MatchState, rng: Rng): { x: number; y: number } | null {
    const fleet = state.campaign;
    if (fleet === null) return null;
    // A ready impact tower fires before any gun whatever is clicked (docs/SPECIAL_TOWERS.md §2.2):
    // aimed where it does most, by its kind (CAMPAIGN §10).
    const tower = this.readyTower(state);
    if (tower !== null) {
      const best = this.towerTarget(state, tower);
      if (best !== null) return this.missed(state, rng, best);
    }
    const candidates: {
      tier: number;
      order: number;
      at: {
        x: number;
        y: number;
        now?: { x: number; y: number };
        ahead?: { x: number; y: number };
      };
    }[] = [];
    const mining =
      this.profile.laysMines && upgradesOf(state.ruleset, this.playerId).seaMines !== null;
    // The team's shots, not this bot's alone (the user's, 2026-11-29): co-op bots leave a ship to a
    // teammate whose shots will sink it, as people calling targets to each other would.
    const flying = state.shots.filter((s) => sameTeam(state, this.playerId, s.owner));

    for (const ship of fleet.ships) {
      const needed = this.hitsToSink(state, ship);
      const inbound = flying.filter((s) => this.strikes(ship, s.toX, s.toY, s.impactTick)).length;
      if (inbound >= needed) continue;
      const led = this.lead(state, ship);
      if (led === null) continue;
      const atCoast = besideLand(state, ship) || besideLand(state, runEnd(ship));
      const tier = ship.kind === 'transport' && atCoast ? 0 : 2;
      const ahead = mining ? aheadOf(ship, state.tick + led.flight) : null;
      candidates.push({
        tier,
        order: needed * 10_000 + led.flight,
        at: ahead === null ? led : { ...led, ahead },
      });
    }

    for (const grunt of fleet.grunts) {
      if (flying.some((s) => s.toX === grunt.x && s.toY === grunt.y)) continue;
      const flight = this.flightTo(state, grunt.x, grunt.y);
      if (flight === null) continue;
      const tier = this.threatens(state, grunt) ? 1 : 3;
      candidates.push({ tier, order: flight, at: { x: grunt.x, y: grunt.y } });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.tier - b.tier || a.order - b.order);
    const best = candidates[0] as (typeof candidates)[number];
    return this.missed(state, rng, best.at);
  }

  /** Hits still needed to sink it, the bot's own first-hit upgrade counted (CAMPAIGN §10). */
  private hitsToSink(state: MatchState, ship: Ship): number {
    const rules = state.ruleset.campaign;
    if (rules === undefined) return 1;
    const total = rules.fleet.hitsToSink[SHIP_KINDS.indexOf(ship.kind)] as number;
    const bonus = ship.hits === 0 ? upgradesOf(state.ruleset, this.playerId).firstHitExtra : 0;
    return Math.max(1, total - ship.hits - bonus);
  }

  /** Whether a shot landing on (x, y) at `tick` strikes the ship, as `shipStruck` judges it. */
  private strikes(ship: Ship, x: number, y: number, tick: number): boolean {
    const at = shipPosition(ship, tick);
    const px = x * 256 + 128;
    const py = y * 256 + 128;
    const span = SHIP_SIZE * 256;
    return px > at.x - 128 && px < at.x + span + 128 && py > at.y - 128 && py < at.y + span + 128;
  }

  /** Where to aim for the shot to meet the ship along its present run (`leadOnShip`). */
  private lead(
    state: MatchState,
    ship: Ship,
  ): { x: number; y: number; flight: number; now: { x: number; y: number } } | null {
    return leadOnShip(state, this.playerId, ship);
  }

  /** The flight of a shot fired now at (x, y), from the gun the rules would fire; null for none. */
  private flightTo(state: MatchState, x: number, y: number): number | null {
    return flightFrom(state, this.playerId, x, y);
  }

  private delayOf(state: MatchState, cannon: Cannon, x: number, y: number): number | null {
    return delayOf(state, cannon, x, y);
  }

  /** Its impact tower ready to fire, the nearest first as a click would fire it; null for none. */
  private readyTower(state: MatchState): Cannon | null {
    for (const cannon of state.cannons) {
      if (cannon.owner !== this.playerId || !cannon.active || !isImpactTower(cannon.kind)) continue;
      if (isLoaded(cannon) && isAwake(state, cannon)) return cannon;
    }
    return null;
  }

  /**
   * Where its impact tower does most now (CAMPAIGN §10): each ship where the tower's work would
   * meet it and each grunt, scored by what the tower would do there — Big Bertha's tiles on ships
   * and grunts in her cross, the Biggest Bertha's ships and grunts in her blast as they will
   * stand, a bolt's targets in reach of its jumps, a beam's or a wave's targets on their lines.
   * Null where it would do nothing.
   */
  private towerTarget(
    state: MatchState,
    tower: Cannon,
  ): { x: number; y: number; now?: { x: number; y: number } } | null {
    const fleet = state.campaign;
    if (fleet === null) return null;
    const spots: { x: number; y: number; now?: { x: number; y: number } }[] = [];
    for (const ship of fleet.ships) {
      const now = middleTile(shipPosition(ship, state.tick));
      const delay = this.delayOf(state, tower, now.x, now.y);
      if (delay === null) continue;
      const at = middleTile(shipPosition(ship, state.tick + delay));
      spots.push({ ...at, now });
    }
    for (const grunt of fleet.grunts) spots.push({ x: grunt.x, y: grunt.y });
    // A Ring of Fire spares the tile clicked: its fire meets what stands on the ring round it, so
    // it is aimed at a tile near the targets, never on them.
    if (tower.kind === 'firering') {
      const reach = Math.ceil(fireRingOf(state, tower.cost).radius);
      const centres = new Map<number, { x: number; y: number }>();
      for (const spot of spots) {
        for (let dy = -reach; dy <= reach; dy++) {
          for (let dx = -reach; dx <= reach; dx++) {
            const x = spot.x + dx;
            const y = spot.y + dy;
            centres.set(y * state.width + x, { x, y });
          }
        }
      }
      spots.length = 0;
      spots.push(...centres.values());
    }
    let best: (typeof spots)[number] | null = null;
    let bestScore = 0;
    for (const spot of spots) {
      if (spot.x < 0 || spot.y < 0 || spot.x >= state.width || spot.y >= state.height) continue;
      const score = this.towerScore(state, tower, spot.x, spot.y);
      if (score > bestScore) {
        bestScore = score;
        best = spot;
      }
    }
    return best;
  }

  /** What an impact tower fired at (x, y) now would do, in hits and kills (`towerTarget`). */
  private towerScore(state: MatchState, tower: Cannon, x: number, y: number): number {
    const fleet = state.campaign;
    if (fleet === null) return 0;
    const fromX = cannonCentreX(tower);
    const fromY = cannonCentreY(tower);
    const gruntAt = (i: number): boolean => fleet.grunts.some((g) => g.y * state.width + g.x === i);
    switch (tower.kind) {
      case 'bertha':
      case 'biggest': {
        const delay = this.delayOf(state, tower, x, y) ?? 0;
        const tiles = craterTilesOf(state.ruleset, tower.kind, tower.cost);
        let score = 0;
        const reached = new Set<number>();
        for (const [ox, oy] of tiles) {
          const tx = x + ox;
          const ty = y + oy;
          if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) continue;
          if (gruntAt(ty * state.width + tx)) score++;
          for (const ship of fleet.ships) {
            if (!this.strikes(ship, tx, ty, state.tick + delay)) continue;
            // The Biggest Bertha sinks a ship however much of it she reaches.
            if (tower.kind === 'biggest') {
              if (!reached.has(ship.id)) score += this.hitsToSink(state, ship);
              reached.add(ship.id);
            } else {
              score++;
            }
          }
        }
        return score;
      }
      case 'lightning': {
        const config = variantConfig(
          state.ruleset.specials,
          variantOf('lightning', tower.cost as TowerCost),
        ) as LightningVariant;
        const first = targetAt(state, x, y) === null ? 0 : 1;
        const near = targetsNear(state, x, y, config.jumpRadius).length - first;
        return first + Math.min(config.jumps, Math.max(0, near)) * 0.8;
      }
      case 'laser':
        return traceLaser(state, this.playerId, fromX, fromY, x, y, 3).hits.length;
      case 'subwoofer': {
        const rays = waveRays(fromX, fromY, x, y, subwooferOf(state, tower.cost).waveWidth) ?? [];
        let lanes = 0;
        for (const ray of rays) {
          walkRay(state, ray, (i) => {
            const tx = i % state.width;
            const hit = targetAt(state, tx, (i - tx) / state.width) !== null;
            if (hit) lanes++;
            return hit;
          });
        }
        return lanes;
      }
      case 'haunted': {
        // The shot's tiles on ships — a `line` shot's two beside its own half the time each way —
        // and, where anything is near enough for its ghost, the hits that ghost will strike later,
        // worth half as much: the target may be gone by then.
        const config = hauntedOf(state, tower.cost);
        const delay = this.delayOf(state, tower, x, y) ?? 0;
        const tileHits = (tx: number, ty: number): number => {
          if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return 0;
          if (gruntAt(ty * state.width + tx)) return 1;
          return fleet.ships.some((s) => this.strikes(s, tx, ty, state.tick + delay)) ? 1 : 0;
        };
        let score = tileHits(x, y);
        if (config.shot === 'line') {
          score +=
            (tileHits(x - 1, y) + tileHits(x + 1, y) + tileHits(x, y - 1) + tileHits(x, y + 1)) / 2;
        }
        if (targetsNear(state, x, y, config.fleetRadius ?? 3).length > 0) {
          score += (config.fleetHits ?? 1) / 2;
        }
        return score;
      }
      case 'firering': {
        // The ring's tiles on each ship as it will stand when the shot is fired, each worth its
        // hits a tile, no more than it takes to sink it, and the grunts on the ring — `burns` at
        // most.
        const config = fireRingOf(state, tower.cost);
        const perShip = new Map<number, number>();
        let grunts = 0;
        for (const [ox, oy] of ringOffsets(config.radius)) {
          const tx = x + ox;
          const ty = y + oy;
          if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) continue;
          const ship = fleet.ships.find((s) => this.strikes(s, tx, ty, state.tick));
          if (ship !== undefined) perShip.set(ship.id, (perShip.get(ship.id) ?? 0) + 1);
          else if (gruntAt(ty * state.width + tx)) grunts++;
        }
        let hits = grunts;
        for (const ship of fleet.ships) {
          const tiles = (perShip.get(ship.id) ?? 0) * (config.fleetHitsPerTile ?? 1);
          hits += Math.min(tiles, this.hitsToSink(state, ship));
        }
        return Math.min(hits, Math.ceil(config.burns));
      }
      default:
        return 0;
    }
  }

  /**
   * Whether a grunt faces the team's wall or a castle nobody held, as it will strike once this
   * battle; one that has struck already (a person sees the blow) is no longer a danger in it.
   */
  private threatens(state: MatchState, grunt: Grunt): boolean {
    if (state.phase === 'combat' && grunt.nextActTick < 0) return false;
    const [dx, dy] = FACINGS[grunt.facing] as readonly [number, number];
    const x = grunt.x + dx;
    const y = grunt.y + dy;
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) return false;
    const i = y * state.width + x;
    if (state.structure[i] === Structure.Wall) return state.owner[i] !== 0;
    if (state.structure[i] !== Structure.Castle) return false;
    const castle = state.castles.find(
      (c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h,
    );
    return castle !== undefined && !castle.enclosed;
  }

  /**
   * The tile as fired: led right at the level's accuracy, else not led, or led a tile off. A bot
   * laying Sea mines puts a shot it would miss ahead on the ship's run instead, to lie there as a
   * mine (CAMPAIGN §10.1).
   */
  private missed(
    state: MatchState,
    rng: Rng,
    at: { x: number; y: number; now?: { x: number; y: number }; ahead?: { x: number; y: number } },
  ): { x: number; y: number } {
    if (this.profile.fleetAccuracy >= 1 || rng.nextFloat() < this.profile.fleetAccuracy) {
      return { x: at.x, y: at.y };
    }
    if (at.ahead !== undefined) return at.ahead;
    if (at.now !== undefined && rng.nextFloat() < this.profile.fleetUnledShare) return at.now;
    const [dx, dy] = OFFSETS[rng.nextInt(OFFSETS.length)] as readonly [number, number];
    return {
      x: Math.min(state.width - 1, Math.max(0, at.x + dx)),
      y: Math.min(state.height - 1, Math.max(0, at.y + dy)),
    };
  }
}

const OFFSETS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

/** The tile whose middle is nearest a ship's middle, its top-left corner given in 1/256 tile. */
function middleTile(corner: { x: number; y: number }): { x: number; y: number } {
  const half = (SHIP_SIZE * 256) / 2;
  return { x: Math.floor((corner.x + half) / 256), y: Math.floor((corner.y + half) / 256) };
}

/**
 * Where a mine would lie in a ship's way (Sea mines, CAMPAIGN §10.1): the tile under its middle
 * two tiles further along its run than where a shot landing at `impact` meets it, so the shell
 * lands clear of it and the ship sails onto it; null where the run ends before then, or there is
 * none.
 */
function aheadOf(ship: Ship, impact: number): { x: number; y: number } | null {
  const run = ship.run;
  if (run === null) return null;
  const end = run.startTick + run.tiles * run.ticksPerTile;
  const tick = impact + MINE_LEAD_TILES * run.ticksPerTile;
  if (tick > end) return null;
  return middleTile(shipPosition(ship, tick));
}

/** How far ahead of a ship's meeting point a bot lays a mine, in tiles along its run. */
const MINE_LEAD_TILES = 2;

/** The ship as it will stand at its present run's end. */
function runEnd(ship: Ship): Ship {
  const run = ship.run;
  if (run === null) return ship;
  return { ...ship, x: ship.x + run.dx * run.tiles, y: ship.y + run.dy * run.tiles, run: null };
}
