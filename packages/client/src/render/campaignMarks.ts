import { Container, type Graphics } from 'pixi.js';
import type { ArtConfig, ShipKind } from '@bollfort/config';
import {
  HEADINGS,
  SHIP_SIZE,
  raidShips,
  shipPosition,
  type Grunt,
  type MatchState,
  type Ship,
  type Shot,
} from '@bollfort/sim';

import { motionReduced } from '../motion.js';
import {
  gruntExit,
  levelCleared,
  retreatShare,
  shipExit,
  type GruntExit,
  type ShipExit,
} from './retreat.js';
import { Discs, StampBook, Stamps } from './stamps.js';
import type { FleetLook } from './fleetLooks.js';
import { hex, tileX, tileY, type ViewTransform } from './theme.js';

/**
 * The campaign's enemy on the board (docs/CAMPAIGN.md §14.4): its motion, shared by both looks
 * (`CampaignMarks`), and each look's drawing of it (`FleetLayer`) — the style's own ships and
 * grunts where it has them, and plainly where it has none: one design told apart by size and sail
 * colour, the same on every board.
 */

/** A ship gone from the match, still fading where it was last seen: recycled at the coast. */
interface Leaving {
  ship: Ship;
  x: number;
  y: number;
  heading: number;
  /** Milliseconds left of its fade. */
  left: number;
}

/** A ship going down where it was sunk, in tiles, its centre. */
interface Sinking {
  ship: Ship;
  x: number;
  y: number;
  heading: number;
  /** Milliseconds since it was sunk. */
  age: number;
}

/** Wake puffs behind a sailing ship, and how far apart, in tiles. */
const WAKE_PUFFS = 4;
const WAKE_STEP = 0.32;

/** How long a hit's splinters fly, and a sinking lasts, in milliseconds. */
const HIT_MS = 500;
const SINK_MS = 1600;

/** Splinters and smoke a hit throws, as fractions of a turn round the ship. */
const SPLINTERS = [0.05, 0.21, 0.38, 0.55, 0.71, 0.88];

/** A grunt's step drawn over this long, its club raised this long after a smash. */
const STEP_MS = 280;
const SMASH_MS = 450;
/** A killed grunt's puff, and a landed one's fade in. */
const POOF_MS = 500;
const LAND_MS = 400;

/** A grunt where it was last drawn, to slide it from there to its new tile. */
interface GruntTrack {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  /** Milliseconds since it last stepped, or since it landed. */
  since: number;
  landed: boolean;
}

/** A grunt's shadow. */
const SHADOW = 0x000000;

/** A ship as one frame draws it, in tiles, its centre. */
interface ShipMark {
  ship: Ship;
  x: number;
  y: number;
  heading: number;
  alpha: number;
  scale?: number;
  /** How far it lists as it goes down, in radians. */
  list?: number;
  /** The heading's step, where it is under way and leaves a wake. */
  wake: readonly [number, number] | null;
  /** How far through a hit's splinters it is, where it was just hit. */
  hit: number | null;
}

/** A grunt as one frame draws it, in tiles, its centre. */
interface GruntMark {
  x: number;
  y: number;
  bob: number;
  alpha: number;
  facing: number;
  smashing: boolean;
}

/**
 * What one frame shows of the enemy, worked out once (`CampaignMarks.advance`) and drawn in each
 * look on screen (`FleetLayer.draw`): during a wipe both, each cut to its side of the banner.
 */
export interface FleetFrame {
  ships: ShipMark[];
  /** Foam spreading where a ship went down, radius in tiles. */
  rings: { x: number; y: number; radius: number; alpha: number }[];
  grunts: GruntMark[];
  /** Puffs where grunts were killed, radius in tiles. */
  poofs: { x: number; y: number; radius: number; alpha: number }[];
  /** Time on screen, which the grunts' rings pulse by; null, steady, under reduced motion. */
  clockMs: number | null;
}

const NO_FLEET: FleetFrame = { ships: [], rings: [], grunts: [], poofs: [], clockMs: null };

/**
 * The enemy as it moves on screen: where each ship and grunt was drawn, what is fading, sinking,
 * splintering or smashing. Shared by both looks and advanced once a frame, so a ship is at the
 * same place in the same state either side of a banner; only the drawing is each look's own.
 */
export class CampaignMarks {
  /** Where each ship was drawn last frame, by id, so one gone fades out there. */
  private seen = new Map<number, { ship: Ship; x: number; y: number; heading: number }>();
  private leaving: Leaving[] = [];
  private sinking: Sinking[] = [];
  /** Ships just hit, by id, and how long ago. */
  private hits = new Map<number, number>();
  /** The grunts, by id, where they were drawn. */
  private tracks = new Map<number, GruntTrack>();
  /** Grunts that just smashed a wall, by id, and how long ago. */
  private smashes = new Map<number, number>();
  /** Grunts just killed, where, and how long ago. */
  private poofs: { x: number; y: number; age: number }[] = [];
  /**
   * A cleared level's retreat (`retreat.ts`): how long it has run, null before; and where each
   * ship and grunt leaves by, worked out as it starts.
   */
  private retreatMs: number | null = null;
  private shipExits = new Map<number, ShipExit>();
  private gruntExits = new Map<string, GruntExit>();
  /** The last frame worked out, for a look primed before it is seen. */
  frame: FleetFrame = NO_FLEET;
  /** Time on screen, for the grunts' rings' pulse. */
  private clockMs = 0;

  /** A ship hit: splinters fly from it a moment. */
  noteHit(shipId: number): void {
    this.hits.set(shipId, 0);
  }

  /** A grunt smashed the wall it faces: its club comes down. */
  noteSmash(gruntId: number): void {
    this.smashes.set(gruntId, 0);
  }

  /** A grunt killed on its tile: a puff where it stood. */
  noteGruntKilled(x: number, y: number): void {
    this.poofs.push({ x: x + 0.5, y: y + 0.5, age: 0 });
  }

  /** A ship sunk at (x, y), its corner in 1/256 of a tile: it goes down there, not fading. */
  noteSunk(ship: Ship, x: number, y: number): void {
    const last = this.seen.get(ship.id);
    this.seen.delete(ship.id);
    this.sinking.push({
      ship,
      x: x / 256 + SHIP_SIZE / 2,
      y: y / 256 + SHIP_SIZE / 2,
      heading: last?.heading ?? 0,
      age: 0,
    });
  }

  /** Moves everything on by `deltaMs`, and works out the frame to draw (`frame`). */
  advance(
    state: MatchState,
    tickFraction: number,
    deltaMs: number,
    fadeMs: number,
    /** A cleared level's retreat, over this long (`art.campaign.retreatMs`). */
    retreatMs = 0,
  ): FleetFrame {
    const fleet = state.campaign;
    // The Grunts mutator's transports and grunts (docs/MUTATORS.md §6), drawn as a campaign's.
    const raid = state.raid;
    const idle =
      this.seen.size === 0 &&
      this.leaving.length === 0 &&
      this.sinking.length === 0 &&
      this.tracks.size === 0 &&
      this.poofs.length === 0;
    if (fleet === null && raid === null && idle) return (this.frame = NO_FLEET);
    const fadeTicks = (fadeMs / 1000) * state.ruleset.tickRateHz;
    const now = state.tick + tickFraction;
    const moving = !motionReduced();
    // Wrapped, so a long session keeps the sine's argument small; a day divides every pulse.
    this.clockMs = (this.clockMs + deltaMs) % 86_400_000;
    const frame: FleetFrame = {
      ships: [],
      rings: [],
      grunts: [],
      poofs: [],
      clockMs: moving ? this.clockMs : null,
    };

    const seen = new Map<number, { ship: Ship; x: number; y: number; heading: number }>();
    for (const ship of fleet?.ships ?? raidShips(state)) {
      // Between this tick's place and the next's, as shots are drawn between ticks.
      const a = shipPosition(ship, state.tick);
      const b = shipPosition(ship, state.tick + 1);
      const x = (a.x + (b.x - a.x) * tickFraction) / 256 + SHIP_SIZE / 2;
      const y = (a.y + (b.y - a.y) * tickFraction) / 256 + SHIP_SIZE / 2;
      const [hx, hy] =
        ship.run === null
          ? (HEADINGS[ship.heading] as readonly [number, number])
          : [ship.run.dx, ship.run.dy];
      const heading = HEADINGS.findIndex(([dx, dy]) => dx === hx && dy === hy);
      const sailing = ship.run !== null && (b.x !== a.x || b.y !== a.y);
      const alpha = Math.min(1, (now - ship.arrivedTick) / Math.max(1, fadeTicks));
      const hit = this.hits.get(ship.id);
      frame.ships.push({
        ship,
        x,
        y,
        heading,
        alpha,
        wake: sailing && moving ? [hx, hy] : null,
        hit: hit === undefined ? null : hit / HIT_MS,
      });
      seen.set(ship.id, { ship, x, y, heading });
    }
    for (const [id, age] of this.hits) {
      if (age + deltaMs >= HIT_MS || !seen.has(id)) this.hits.delete(id);
      else this.hits.set(id, age + deltaMs);
    }

    // Ships gone since the last frame and not sunk fade where they were: recycled at the coast.
    for (const [id, last] of this.seen) {
      if (!seen.has(id)) this.leaving.push({ ...last, left: fadeMs });
    }
    this.seen = seen;
    this.leaving = this.leaving.filter((l) => (l.left -= deltaMs) > 0);
    for (const l of this.leaving) {
      const alpha = l.left / Math.max(1, fadeMs);
      frame.ships.push({ ...l, alpha, wake: null, hit: null });
    }

    // Sinking: it lists, settles and goes under, a ring of foam spreading where it was.
    this.sinking = this.sinking.filter((s) => (s.age += deltaMs) < SINK_MS);
    for (const s of this.sinking) {
      const p = s.age / SINK_MS;
      frame.rings.push({
        x: s.x,
        y: s.y,
        radius: moving ? 0.6 + p * 1.4 : 1.2,
        alpha: 0.5 * (1 - p),
      });
      frame.ships.push({
        ship: s.ship,
        x: s.x,
        y: s.y,
        heading: s.heading,
        alpha: 1 - p,
        scale: 1 - 0.45 * p,
        list: moving ? p * 0.5 : 0,
        wake: null,
        hit: p < 0.4 ? p / 0.4 : null,
      });
    }

    this.advanceGrunts(frame, fleet?.grunts ?? raid?.grunts ?? [], deltaMs, moving);
    if (levelCleared(state) && retreatMs > 0)
      this.retreat(state, frame, deltaMs, retreatMs, moving);
    else this.retreatMs = null;
    return (this.frame = frame);
  }

  /**
   * The fleet seen to give up as a cleared level ends (`retreat.ts`): each ship turned for the
   * map's nearest edge and sailed off it, each grunt walked to the nearest water and gone. Under
   * reduced motion they only fade where they stand.
   */
  private retreat(
    state: MatchState,
    frame: FleetFrame,
    deltaMs: number,
    retreatMs: number,
    moving: boolean,
  ): void {
    if (this.retreatMs === null) {
      this.retreatMs = 0;
      this.shipExits.clear();
      this.gruntExits.clear();
    } else {
      this.retreatMs += deltaMs;
    }
    const ms = this.retreatMs;
    const ships = retreatShare(ms, retreatMs, 'ship');
    frame.ships = frame.ships.map((mark) => {
      let exit = this.shipExits.get(mark.ship.id);
      if (exit === undefined) {
        exit = shipExit(mark.x, mark.y, state.width, state.height);
        this.shipExits.set(mark.ship.id, exit);
      }
      // Gone as it leaves the board: faded over its last tenth.
      const fade = Math.min(1, Math.max(0, (1 - ships) / 0.1));
      if (!moving)
        return { ...mark, alpha: mark.alpha * Math.max(0, 1 - ms / retreatMs), wake: null };
      return {
        ...mark,
        x: mark.x + exit.dx * exit.distance * ships,
        y: mark.y + exit.dy * exit.distance * ships,
        heading: exit.heading,
        alpha: mark.alpha * fade,
        wake: [exit.dx, exit.dy] as const,
      };
    });
    const grunts = retreatShare(ms, retreatMs, 'grunt');
    frame.grunts = frame.grunts.map((mark) => {
      const key = `${Math.round(mark.x - 0.5)},${Math.round(mark.y - 0.5)}`;
      let exit = this.gruntExits.get(key);
      if (exit === undefined) {
        exit = gruntExit(state, Math.round(mark.x - 0.5), Math.round(mark.y - 0.5));
        this.gruntExits.set(key, exit);
      }
      if (!moving) return { ...mark, alpha: mark.alpha * Math.max(0, 1 - ms / retreatMs) };
      const fromX = Math.round(mark.x - 0.5);
      const fromY = Math.round(mark.y - 0.5);
      // A hop at each step of the way, as a grunt walks; gone into the water as it gets there.
      const bob = grunts < 1 ? Math.abs(Math.sin(grunts * Math.PI * 8)) * 0.12 : 0;
      return {
        ...mark,
        x: fromX + (exit.x - fromX) * grunts + 0.5,
        y: fromY + (exit.y - fromY) * grunts + 0.5 - bob,
        bob,
        facing: exit.facing,
        smashing: false,
        alpha: mark.alpha * (grunts < 1 ? 1 : Math.max(0, 1 - (ms - retreatMs * 0.65) / 400)),
      };
    });
  }

  /**
   * The grunts: each slid from its last tile to its new one as it steps, bobbing, faded in as it
   * lands, its club brought down as it smashes; a puff where one was killed.
   */
  private advanceGrunts(
    frame: FleetFrame,
    grunts: readonly Grunt[],
    deltaMs: number,
    moving: boolean,
  ): void {
    const tracks = new Map<number, GruntTrack>();
    for (const grunt of grunts) {
      const old = this.tracks.get(grunt.id);
      const track: GruntTrack =
        old === undefined
          ? { x: grunt.x, y: grunt.y, fromX: grunt.x, fromY: grunt.y, since: 0, landed: true }
          : old.x !== grunt.x || old.y !== grunt.y
            ? { x: grunt.x, y: grunt.y, fromX: old.x, fromY: old.y, since: 0, landed: false }
            : { ...old, since: old.since + deltaMs };
      tracks.set(grunt.id, track);
      const p = moving ? Math.min(1, track.since / STEP_MS) : 1;
      const bob = !track.landed && p < 1 ? Math.sin(p * Math.PI) * 0.12 : 0;
      frame.grunts.push({
        x: track.fromX + (track.x - track.fromX) * p + 0.5,
        y: track.fromY + (track.y - track.fromY) * p + 0.5 - bob,
        bob,
        alpha: track.landed ? Math.min(1, track.since / LAND_MS) : 1,
        facing: grunt.facing,
        smashing: this.smashes.has(grunt.id),
      });
    }
    this.tracks = tracks;
    for (const [id, age] of this.smashes) {
      if (age + deltaMs >= SMASH_MS || !tracks.has(id)) this.smashes.delete(id);
      else this.smashes.set(id, age + deltaMs);
    }
    this.poofs = this.poofs.filter((p) => (p.age += deltaMs) < POOF_MS);
    for (const poof of this.poofs) {
      const p = poof.age / POOF_MS;
      frame.poofs.push({ x: poof.x, y: poof.y, radius: 0.2 + p * 0.45, alpha: 0.6 * (1 - p) });
    }
  }
}

/**
 * One look's drawing of the enemy, the top of its layers (`Scene.slotFor`): so a wipe's scissor,
 * or its mask, cuts the ships and grunts at the banner's line with the rest of the look, and each
 * changes style only as the banner passes over it. Stamped — a ship is drawn once per kind and
 * tile size, then only placed and turned — so a fleet of twenty costs no triangulation a frame
 * (docs/RENDERING.md, Drawing a style cheaply). A render group of its own, so its stamps coming and going
 * every frame rebuild only its own short draw list, not the whole look's.
 */
export class FleetLayer {
  readonly root = new Container({ label: 'campaign', isRenderGroup: true });
  private readonly book = new StampBook();
  /** Foam, wakes and shadows on the water, under the ships. */
  private readonly water = new Discs();
  private readonly ships = new Stamps();
  /** Splinters, smoke and the fleet's balls in the air, over the ships. */
  private readonly air = new Discs();
  /** Whether anything was drawn last time, so an empty frame after an empty one costs nothing. */
  private drawn = false;

  constructor() {
    this.root.addChild(this.water.container, this.ships.container, this.air.container);
  }

  draw(
    frame: FleetFrame,
    view: ViewTransform,
    art: ArtConfig,
    /** The look's own drawing of the enemy, where it has one; the shared one otherwise. */
    style: FleetLook | undefined,
  ): void {
    const empty = frame === NO_FLEET;
    if (empty && !this.drawn) return;
    this.drawn = !empty;
    const tile = view.tile;
    const look = art.campaign;
    this.water.begin(tile);
    this.ships.begin();
    this.air.begin(tile);
    for (const s of frame.ships) {
      // Faded with its ship: a retreating ship's wake once stayed on the end screen after the ship
      // had gone past the edge (the user's, 2026-11-30).
      if (s.wake !== null && s.alpha > 0)
        this.drawWake(view, s.x, s.y, s.wake[0], s.wake[1], look.wake, s.alpha);
    }
    for (const ring of frame.rings) {
      this.water.disc(
        tileX(view, ring.x),
        tileY(view, ring.y),
        tile * ring.radius,
        hex(look.wake),
        ring.alpha,
      );
    }
    for (const s of frame.ships) {
      this.place(view, art, style, s);
      if (s.hit !== null) this.drawHit(view, s.x, s.y, s.hit, look.hull);
    }
    const ring = look.grunt.ring;
    const glow =
      frame.clockMs === null
        ? ring.alpha
        : ring.alpha + ring.pulse * Math.sin((frame.clockMs / ring.pulseMs) * Math.PI * 2);
    for (const g of frame.grunts) this.placeGrunt(view, art, style, g, glow);
    for (const poof of frame.poofs) {
      this.air.disc(
        tileX(view, poof.x),
        tileY(view, poof.y),
        tile * poof.radius,
        0xb8b0a8,
        poof.alpha,
      );
    }
    this.water.end();
    this.ships.end();
    this.air.end();
  }

  destroy(): void {
    this.water.destroy();
    this.ships.destroy();
    this.air.destroy();
    this.book.destroy();
    this.root.destroy();
  }

  /** A grunt, its shadow under it; a style's is drawn facing up and turned. */
  private placeGrunt(
    view: ViewTransform,
    art: ArtConfig,
    style: FleetLook | undefined,
    g: GruntMark,
    /** The ring's opacity this frame, its pulse in it. */
    glow: number,
  ): void {
    const tile = view.tile;
    const pose = g.smashing ? 'smash' : 'stand';
    // A style's grunt is drawn facing up and turned; the shared one is drawn for each facing.
    const body =
      style === undefined
        ? this.book.get(`grunt:${pose}:${g.facing}`, tile, (d) =>
            drawGrunt(d, tile, art, g.facing, g.smashing),
          )
        : this.book.get(`grunt:${style.key}:${pose}`, tile, (d) =>
            style.grunt(d, tile, art, g.smashing),
          );
    this.water.disc(
      tileX(view, g.x),
      tileY(view, g.y + 0.3 + g.bob),
      tile * 0.22,
      SHADOW,
      0.2 * g.alpha,
    );
    // Its ring on the ground under it, every style alike, so it is seen on any board (co-op
    // session, 2026-12-05). Centred on its tile, not lifted with its hop.
    const ring = this.book.get('grunt:ring', tile, (d) => drawGruntRing(d, tile, art));
    this.ships.place(
      ring,
      this.snap(view, style, tileX(view, g.x), view.originX),
      this.snap(view, style, tileY(view, g.y + g.bob), view.originY),
      { alpha: Math.max(0, Math.min(1, glow)) * g.alpha },
    );
    this.ships.place(
      body,
      this.snap(view, style, tileX(view, g.x), view.originX),
      this.snap(view, style, tileY(view, g.y), view.originY),
      {
        alpha: g.alpha,
        rotation: style === undefined ? 0 : (g.facing * Math.PI) / 2,
        ...(style?.tint === undefined ? {} : { tint: style.tint }),
      },
    );
  }

  /** Splinters and a puff of smoke thrown out from a ship, `p` of the way through. */
  private drawHit(view: ViewTransform, x: number, y: number, p: number, hull: string): void {
    const tile = view.tile;
    const reach = 0.3 + p * 0.9;
    this.air.disc(
      tileX(view, x),
      tileY(view, y),
      tile * (0.35 + p * 0.5),
      0x9a9a9a,
      0.45 * (1 - p),
    );
    for (const turn of SPLINTERS) {
      const a = turn * Math.PI * 2;
      this.air.disc(
        tileX(view, x + Math.cos(a) * reach),
        tileY(view, y + Math.sin(a) * reach),
        tile * 0.07,
        hex(hull),
        1 - p,
      );
    }
  }

  /**
   * A ship at its centre, heading one of the eight ways. The shared drawing is turned to the
   * heading; a style's in pixels is its straight or its diagonal sprite turned by quarter turns,
   * its sails marked by the hits taken, on the style's pixel grid, tinted as its board is.
   */
  private place(
    view: ViewTransform,
    art: ArtConfig,
    style: FleetLook | undefined,
    mark: ShipMark,
  ): void {
    const tile = view.tile;
    const { ship, x, y, heading } = mark;
    const { kind } = ship;
    const list = mark.list ?? 0;
    const placed = {
      alpha: mark.alpha,
      ...(mark.scale === undefined ? {} : { scale: mark.scale }),
    };
    if (style === undefined) {
      const body = this.book.get(`ship:${kind}`, tile, (g) => drawShip(g, tile, art, kind));
      const rotation = (heading * Math.PI) / 4 + list;
      this.ships.place(body, tileX(view, x), tileY(view, y), { rotation, ...placed });
      return;
    }
    // A style in pixels has a diagonal sprite of its own and turns by quarters, keeping its pixels
    // square; a drawn one is turned to the heading, as the shared ship is.
    const pixels = style.pixels !== undefined;
    const diagonal = pixels && heading % 2 === 1;
    const hits = Math.min(ship.hits, 4);
    const body = this.book.get(
      `ship:${style.key}:${kind}:${hits}:${diagonal ? 'd' : 's'}`,
      tile,
      (g) => style.ship(g, tile, art, kind, hits, diagonal),
    );
    const rotation =
      (pixels ? Math.floor(heading / 2) * (Math.PI / 2) : (heading * Math.PI) / 4) + list;
    const sx = this.snap(view, style, tileX(view, x), view.originX);
    const sy = this.snap(view, style, tileY(view, y), view.originY);
    this.ships.place(body, sx, sy, {
      rotation,
      ...placed,
      ...(style.tint === undefined ? {} : { tint: style.tint }),
    });
    // By night a lantern burns at the stern.
    if (style.lantern !== undefined) {
      const [hx, hy] = HEADINGS[heading] as readonly [number, number];
      const back = 0.55 / Math.hypot(hx, hy);
      const lx = tileX(view, x - hx * back);
      const ly = tileY(view, y - hy * back);
      this.air.disc(lx, ly, tile * 0.4, style.lantern, 0.22 * mark.alpha);
      this.air.disc(lx, ly, tile * 0.1, style.lantern, 0.9 * mark.alpha);
    }
  }

  /** A position on the style's pixel grid, from the board's origin, where its look is in pixels. */
  private snap(
    view: ViewTransform,
    style: FleetLook | undefined,
    v: number,
    origin: number,
  ): number {
    if (style?.pixels === undefined) return v;
    const pixel = view.tile / style.pixels;
    return origin + Math.round((v - origin) / pixel) * pixel;
  }

  private drawWake(
    view: ViewTransform,
    x: number,
    y: number,
    dx: number,
    dy: number,
    colour: string,
    alpha: number,
  ): void {
    const tile = view.tile;
    const length = Math.hypot(dx, dy);
    for (let k = 1; k <= WAKE_PUFFS; k++) {
      const back = 0.6 + k * WAKE_STEP;
      this.water.disc(
        tileX(view, x - (dx / length) * back),
        tileY(view, y - (dy / length) * back),
        tile * (0.12 + 0.05 * k),
        hex(colour),
        0.45 * (1 - k / (WAKE_PUFFS + 1)) * alpha,
      );
    }
  }
}

/**
 * One ship seen from above, bow up, centred on the origin: a pointed hull, its deck, two masts
 * with their square sails across the beam and a pennant. The kinds differ in length and beam
 * and in the sails' colour; a frost ship glows cold at its bow.
 */
export function drawShip(g: Graphics, tile: number, art: ArtConfig, kind: ShipKind): void {
  const look = art.campaign;
  const length = 1.7 * tile * look.lengths[kind];
  const beam = (kind === 'transport' ? 0.82 : 0.7) * tile * (kind === 'raider' ? 1 : 1.05);
  const half = length / 2;
  const hull = [
    0,
    -half,
    beam / 2,
    -half * 0.35,
    beam / 2,
    half * 0.85,
    0,
    half,
    -beam / 2,
    half * 0.85,
    -beam / 2,
    -half * 0.35,
  ];
  g.poly(hull.map((v, i) => (i % 2 === 1 ? v + tile * 0.06 : v + tile * 0.04)));
  g.fill({ color: 0x000000, alpha: 0.25 });
  g.poly(hull);
  g.fill({ color: hex(look.hull) });
  g.poly(hull.map((v) => v * 0.78));
  g.fill({ color: hex(look.deck) });
  if (kind === 'frostship') {
    g.circle(0, -half * 0.75, beam * 0.45);
    g.fill({ color: 0xbfeaff, alpha: 0.45 });
  }
  const sail = hex(look.sails[kind]);
  for (const at of [-0.28, 0.25]) {
    const y = at * length;
    const width = beam * (at < 0 ? 1.25 : 1.4);
    g.roundRect(-width / 2, y - tile * 0.09, width, tile * 0.18, tile * 0.05);
    g.fill({ color: sail });
    g.stroke({ color: 0x000000, alpha: 0.3, width: Math.max(1, tile * 0.03) });
    g.circle(0, y, tile * 0.06);
    g.fill({ color: hex(look.hull) });
  }
  g.poly([
    0,
    -0.28 * length,
    tile * 0.28,
    -0.28 * length - tile * 0.07,
    0,
    -0.28 * length - tile * 0.14,
  ]);
  g.fill({ color: sail });
  if (kind === 'transport') {
    // Soldiers on deck, waiting to land.
    for (const [px, py] of [
      [-0.15, 0.02],
      [0.15, 0.02],
      [0, -0.06],
    ] as const) {
      g.circle(px * tile, py * length, tile * 0.07);
      g.fill({ color: 0x7a1e1e });
    }
  }
}

/**
 * The ring under every grunt, centred on the origin: the enemy's colour over a dark edge a little
 * wider, so it reads on light boards and dark ones alike.
 */
export function drawGruntRing(g: Graphics, tile: number, art: ArtConfig): void {
  const ring = art.campaign.grunt.ring;
  const radius = tile * ring.radiusTiles;
  const width = Math.max(1, tile * ring.widthTiles);
  g.circle(0, 0, radius);
  g.stroke({ color: hex(ring.edge), width: width + 2, alpha: 0.55 });
  g.circle(0, 0, radius);
  g.stroke({ color: hex(ring.colour), width });
}

/**
 * A grunt from above, centred on its tile: a dark red tunic, a head, and a club held out the way
 * it faces — swung up ahead of it as it smashes. The same in every style, so it reads as the enemy.
 */
export function drawGrunt(
  g: Graphics,
  tile: number,
  art: ArtConfig,
  facing: number,
  smashing: boolean,
): void {
  const colours = art.campaign.grunt;
  const [fx, fy] = FACING_STEPS[facing] as readonly [number, number];
  g.circle(0, 0, tile * 0.3);
  g.fill({ color: hex(colours.tunic) });
  g.stroke({ color: 0x000000, alpha: 0.45, width: Math.max(1, tile * 0.04) });
  g.circle(fx * tile * 0.08, fy * tile * 0.08, tile * 0.14);
  g.fill({ color: hex(colours.skin) });
  const reach = smashing ? 0.5 : 0.38;
  const side = smashing ? 0 : 0.16;
  const sx = -fy * side;
  const sy = fx * side;
  g.moveTo((fx * 0.15 + sx) * tile, (fy * 0.15 + sy) * tile);
  g.lineTo((fx * reach + sx) * tile, (fy * reach + sy) * tile);
  g.stroke({
    color: hex(colours.club),
    width: Math.max(2, tile * (smashing ? 0.13 : 0.09)),
    cap: 'round',
  });
}

/** A grunt's facings as steps, clockwise from north (the sim's `FACINGS`). */
const FACING_STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/**
 * A campaign's fleet shots as the players' shots are, so every style draws them with its own
 * cannonballs (`Scene.drawnState`, CA15): tiles where the fleet's are in 1/256, the ship's middle read as a gun's is (half a
 * tile in from its footprint's corner), and no owner — no player's target ring is drawn for one.
 */
/**
 * The players' Sea mines as every style's own cannonball at rest (CAMPAIGN §10.1, the user's,
 * 2026-12-01): a shot with no owner and no gun, as the fleet's are, so no player's marks are drawn
 * for it; going nowhere, halfway through a flight that never ends, so it has no arc; drawn smaller
 * (`drawScale`, which `shotScale` honours in every style) and bobbing on the water, each mine on
 * its own beat. `nowMs` is the page's clock: the bob is a picture, not the match's.
 */
export function minesAsShots(state: MatchState, art: ArtConfig, nowMs: number): Shot[] {
  const mines = state.campaign?.mines ?? [];
  if (mines.length === 0) return [];
  const { scale, bobTiles, bobMs } = art.campaign.mine;
  return mines.map((mine) => {
    const x = mine.tile % state.width;
    const y = (mine.tile - x) / state.width;
    // A beat of its own from its tile, so the mines do not bob together.
    const phase = ((mine.tile * 0.618034) % 1) * 2 * Math.PI;
    const bob = motionReduced() ? 0 : bobTiles * Math.sin((2 * Math.PI * nowMs) / bobMs + phase);
    const shot: Shot & { drawScale: number } = {
      id: MINE_SHOT_IDS - mine.tile,
      cannonId: -1,
      owner: -1,
      kind: 'cannon',
      cost: 1,
      fromX: x,
      fromY: y + bob,
      toX: x,
      toY: y + bob,
      launchTick: state.tick - MINE_FLIGHT,
      impactTick: state.tick + MINE_FLIGHT,
      drawScale: scale,
    };
    return shot;
  });
}

/** Mines' shots' ids, below the fleet's (`-1 - id`), one a tile. */
const MINE_SHOT_IDS = -1_000_000;
/** Half a flight that never ends, in ticks: a mine is always halfway. */
const MINE_FLIGHT = 1_000_000;

export function fleetShotsAsShots(state: MatchState): Shot[] {
  const fleet = state.campaign;
  if (fleet === null || fleet.shots.length === 0) return [];
  return fleet.shots.map((s) => ({
    id: -1 - s.id,
    cannonId: -1,
    owner: -1,
    kind: 'cannon',
    cost: 1,
    fromX: s.fromX / 256 - 0.5,
    fromY: s.fromY / 256 - 0.5,
    toX: s.toX,
    toY: s.toY,
    launchTick: s.launchTick,
    impactTick: s.impactTick,
  }));
}
