import type { ArtConfig } from '@bollfort/config';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';

import { clearDrawn } from './clearDrawn.js';
import { Particles } from './particles.js';
import { release } from './release.js';
import type { ViewTransform } from './theme.js';

type Flourish = ArtConfig['effects']['flourishes'];

/** A point on the screen, in the canvas's CSS pixels: where the HUD's nodes are placed too. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * A special tower's landing, beyond an ordinary gun's: heavier, a ring in its owner's colour, and
 * its badge stamped on after. The badge is the towers' layer's own drawing (`drawEmblem`), lent to
 * the flourishes until it has landed.
 */
export interface TowerLanding {
  /** Its owner's colour, for the ring. */
  colour: number;
  /** Draws the badge into `g` at its place on the board, at `alpha`; returns its centre there. */
  badge: (g: Graphics, view: ViewTransform, alpha: number) => ScreenPoint;
  /** The badge is down: the towers' layer draws it from now on. */
  onStamped: () => void;
}

/**
 * A cannon falling onto its footprint, in tiles, as the style's own gun; none for a tower that
 * does not fall, whose landing is all that is shown.
 */
interface Drop {
  x: number;
  y: number;
  w: number;
  h: number;
  sprite: Sprite | null;
  start: number;
  landed: boolean;
  onLand: () => void;
  onDone: () => void;
  tower: TowerLanding | null;
}

/** A ring breaking out from a castle's middle, or a tower's footprint, in tiles. */
interface Ring {
  x: number;
  y: number;
  colour: number;
  start: number;
  ms: number;
  /** How far it spreads, in tiles. */
  reach: number;
  /** The seal's glint over it. */
  glint: boolean;
}

/** A tower's badge being stamped on, over its place: drawn by its tower, scaled about its centre. */
interface Stamp {
  tower: TowerLanding;
  start: number;
  /** The badge's drawing, in a container that scales it about the badge's centre. */
  holder: Container;
  g: Graphics;
}

/** Something flying across the screen into the HUD: a spark of points, or a gun. */
interface Flyer {
  from: ScreenPoint;
  /** Asked each frame, since the HUD's node may move — the guns' icons follow the cursor. */
  to: () => ScreenPoint | null;
  /** Where it was last headed, kept if the node goes, so it still lands somewhere. */
  last: ScreenPoint;
  colour: number;
  start: number;
  flightMs: number;
  /** Which way its arc bows, -1 to 1, so a stream of them fans out. */
  bow: number;
  /** A gun's picture, or none for a spark, and its size across at rest. */
  sprite: Sprite | null;
  sizePx: number;
  onArrive: (() => void) | null;
}

/** A disc of smoke, in tiles, rising and spreading as it fades. */
interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  lifeMs: number;
  size: number;
  shade: number;
}

/** A column of smoke going up from a tile, puffing until `until`. */
interface Column {
  x: number;
  y: number;
  until: number;
  next: number;
}

/** Something to do a moment later: one gun of a player out going up. */
interface Later {
  at: number;
  run: () => void;
}

const SMOKE_EVERY_MS = 110;
const SMOKE_LIFE_MS = 2400;
const SPARK_TRAIL = 4;

/**
 * The flourishes in a match (PLAN §11 item 15), drawn once over every style in its colours rather
 * than once per style: the cannon dropped in, the ring of the person's seal, points and guns
 * flying into the HUD, the smoke of a player out. One layer under the camera, for what stands on
 * the board, and one on the stage over it, for what flies to the HUD in screen space. Asked for
 * only when `flourishes()` allows; with nothing in flight a frame costs a few comparisons.
 */
export class Flourishes {
  /** On the board, under the camera, over both looks and the towers' marks. */
  readonly board = new Container();
  /** On the stage, over the board, in screen space. */
  readonly screen = new Container();

  private readonly shadows = new Particles();
  private readonly rings = new Graphics();
  private readonly smoke = new Particles();
  private readonly drops: Drop[] = [];
  private readonly dropLayer = new Container();
  private readonly stampLayer = new Container();
  private stamps: Stamp[] = [];
  private readonly trail = new Particles();
  private readonly flyerLayer = new Container();

  private ringList: Ring[] = [];
  private flyers: Flyer[] = [];
  private puffs: Puff[] = [];
  private columns: Column[] = [];
  private laters: Later[] = [];
  /**
   * Guns' textures whose look has been thrown away while a sprite here still showed them
   * (`release`), destroyed as the last such sprite goes.
   */
  private readonly orphans = new Set<Texture>();

  constructor(private readonly tune: Flourish) {
    this.board.addChild(
      this.shadows.container,
      this.rings,
      this.dropLayer,
      this.stampLayer,
      this.smoke.container,
    );
    this.screen.addChild(this.trail.container, this.flyerLayer);
  }

  /**
   * Destroys these textures, a look's guns as it is thrown away (`Scene.drop`), or takes them
   * over while a cannon falling or a gun flying still shows one, until it has gone. A battle
   * royale's swap throws the shown look away a frame after, and the guns flying into the HUD
   * kept a destroyed texture, which Pixi's batcher threw on as it read its source's `alphaMode`
   * (the user's battle royale under Random, 2026-12-07).
   */
  release(textures: Iterable<Texture>): void {
    const used = this.texturesShown();
    for (const texture of textures) {
      if (used.has(texture)) this.orphans.add(texture);
      else texture.destroy(true);
    }
  }

  /** The textures the sprites here show: the cannons falling and the guns in flight. */
  private texturesShown(): Set<Texture> {
    const used = new Set<Texture>();
    for (const drop of this.drops) if (drop.sprite !== null) used.add(drop.sprite.texture);
    for (const f of this.flyers) if (f.sprite !== null) used.add(f.sprite.texture);
    return used;
  }

  /** Destroys the orphaned textures no sprite shows any more. */
  private sweepOrphans(): void {
    if (this.orphans.size === 0) return;
    const used = this.texturesShown();
    for (const texture of this.orphans) {
      if (used.has(texture)) continue;
      this.orphans.delete(texture);
      texture.destroy(true);
    }
  }

  /** Whether anything is under way, so a frame with nothing skips the drawing. */
  private busy(): boolean {
    return (
      this.drops.length > 0 ||
      this.stamps.length > 0 ||
      this.ringList.length > 0 ||
      this.flyers.length > 0 ||
      this.puffs.length > 0 ||
      this.columns.length > 0 ||
      this.laters.length > 0
    );
  }

  /**
   * A cannon falling onto its footprint as `texture`, the style's own gun drawn for a footprint
   * of that size; `onLand` as it touches down (the style's dust), `onDone` when its squash is
   * over and the style's gun should stand there instead. A special tower falls heavier and is
   * followed by its ring and its badge (`tower`); one with no `texture` is not seen to fall at all,
   * only to land.
   */
  dropCannon(
    cells: { x: number; y: number; w: number; h: number },
    texture: Texture | null,
    onLand: () => void,
    onDone: () => void,
    tower: TowerLanding | null = null,
  ): void {
    let sprite: Sprite | null = null;
    if (texture !== null) {
      sprite = new Sprite(texture);
      sprite.anchor.set(0.5, 1);
      this.dropLayer.addChild(sprite);
    }
    // Not falling, it is down at once: its squash's time is its landing's.
    const fall = tower === null ? this.tune.dropMs : this.tune.towerDropMs;
    const start = performance.now() - (sprite === null ? fall : 0);
    this.drops.push({ ...cells, sprite, start, landed: false, onLand, onDone, tower });
  }

  /** Lands every cannon still falling at once, and stamps every badge: its phase is over. */
  landAll(): void {
    for (const drop of this.drops.splice(0)) {
      if (!drop.landed) drop.onLand();
      drop.onDone();
      drop.tower?.onStamped();
      drop.sprite?.destroy();
    }
    for (const stamp of this.stamps.splice(0)) {
      stamp.tower.onStamped();
      release(stamp.holder);
    }
  }

  /** The ring breaking out from a castle as it seals, centred on (`x`, `y`) in tiles. */
  sealRing(x: number, y: number, colour: number): void {
    const { sealRingMs: ms, sealRingTiles: reach } = this.tune;
    this.ringList.push({ x, y, colour, start: performance.now(), ms, reach, glint: true });
  }

  /**
   * Sparks of `colour` flying from `from` to wherever `to` says, launched one after another over
   * `spreadMs`; `onArrive` as each lands.
   */
  sparks(
    from: readonly ScreenPoint[],
    to: () => ScreenPoint | null,
    colour: number,
    count: number,
    spreadMs: number,
    onArrive: (() => void) | null,
  ): void {
    const target = to();
    if (target === null || from.length === 0) return;
    const now = performance.now();
    for (let k = 0; k < count; k++) {
      const origin = from[k % from.length] as ScreenPoint;
      this.flyers.push({
        from: {
          x: origin.x + (Math.random() - 0.5) * 16,
          y: origin.y + (Math.random() - 0.5) * 16,
        },
        to,
        last: target,
        colour,
        start: now + (count > 1 ? (spreadMs * k) / (count - 1) : 0),
        flightMs: this.tune.sparkFlightMs * (0.85 + Math.random() * 0.3),
        bow: Math.random() * 2 - 1,
        sprite: null,
        sizePx: 0,
        onArrive,
      });
    }
  }

  /** Guns flying from `from` to the icons `to` finds, each as `texture`, `sizePx` across. */
  guns(
    from: readonly ScreenPoint[],
    to: () => ScreenPoint | null,
    texture: Texture,
    sizePx: number,
    count: number,
    onArrive: (() => void) | null,
  ): void {
    const target = to();
    if (target === null || from.length === 0) return;
    const now = performance.now();
    for (let k = 0; k < count; k++) {
      const origin = from[k % from.length] as ScreenPoint;
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.flyerLayer.addChild(sprite);
      this.flyers.push({
        from: origin,
        to,
        last: target,
        colour: 0xffffff,
        start: now + k * 90,
        flightMs: this.tune.gunFlightMs,
        bow: k % 2 === 0 ? 0.6 : -0.6,
        sprite,
        sizePx,
        onArrive,
      });
    }
  }

  /** Runs `run` after `ms`: a player's guns going up one after another. */
  later(ms: number, run: () => void): void {
    this.laters.push({ at: performance.now() + ms, run });
  }

  /** A column of smoke going up from (`x`, `y`) in tiles for `ms`. */
  smokeColumn(x: number, y: number, ms: number): void {
    const now = performance.now();
    this.columns.push({ x, y, until: now + ms, next: now });
  }

  draw(view: ViewTransform, now = performance.now()): void {
    this.sweepOrphans();
    if (!this.busy()) {
      if (this.rings.visible) {
        clearDrawn(this.rings);
        this.rings.visible = false;
      }
      this.shadows.begin();
      this.shadows.end();
      this.smoke.begin();
      this.smoke.end();
      this.trail.begin();
      this.trail.end();
      return;
    }
    this.rings.visible = true;
    this.runLaters(now);
    this.drawDrops(view, now);
    this.drawStamps(view, now);
    this.drawRings(view, now);
    this.drawSmoke(view, now);
    this.drawFlyers(now);
  }

  private runLaters(now: number): void {
    if (this.laters.length === 0) return;
    const due = this.laters.filter((l) => l.at <= now);
    if (due.length === 0) return;
    this.laters = this.laters.filter((l) => l.at > now);
    for (const l of due) l.run();
  }

  private drawDrops(view: ViewTransform, now: number): void {
    const tile = view.tile;
    this.shadows.begin();
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i] as Drop;
      const heavy = drop.tower !== null;
      const dropMs = heavy ? this.tune.towerDropMs : this.tune.dropMs;
      const dropHeightTiles = heavy ? this.tune.towerDropHeightTiles : this.tune.dropHeightTiles;
      const squashMs = heavy ? this.tune.towerSquashMs : this.tune.squashMs;
      const depth = heavy ? this.tune.towerSquash : 0.22;
      const t = (now - drop.start) / dropMs;
      const cx = view.originX + (drop.x + drop.w / 2) * tile;
      const foot = view.originY + (drop.y + drop.h) * tile;
      const size = Math.min(drop.w, drop.h) * tile;
      let fall = 0;
      let squash = 1;
      if (t < 1) {
        // Falling under gravity: slow at the top, fastest as it lands.
        fall = (1 - t * t) * dropHeightTiles * tile;
      } else {
        if (!drop.landed) {
          drop.landed = true;
          drop.onLand();
          if (drop.tower !== null) this.towerRing(drop, now);
        }
        const s = (now - drop.start - dropMs) / squashMs;
        if (s >= 1) {
          drop.onDone();
          drop.sprite?.destroy();
          this.drops.splice(i, 1);
          if (drop.tower !== null) this.stamp(drop.tower, now);
          continue;
        }
        // Squashed flat as it lands, springing back a little past round and settling.
        squash = 1 - depth * (1 - s) * Math.cos(Math.PI * 2.5 * s);
      }
      if (drop.sprite === null) continue;
      const near = Math.min(1, Math.max(0, t));
      this.shadows.disc(
        cx,
        foot - size * 0.18,
        size * 0.5 * (0.35 + 0.65 * near),
        size * 0.2 * (0.35 + 0.65 * near),
        0x000000,
        0.32 * near,
      );
      drop.sprite.position.set(cx, foot - fall);
      drop.sprite.width = size;
      drop.sprite.height = size;
      drop.sprite.scale.y *= squash;
      drop.sprite.scale.x *= 1 + (1 - squash) * 0.7;
    }
    this.shadows.end();
  }

  /** A tower's ring as it lands, from its footprint's middle, wider for a wider tower. */
  private towerRing(drop: Drop, now: number): void {
    const tower = drop.tower as TowerLanding;
    this.ringList.push({
      x: drop.x + drop.w / 2,
      y: drop.y + drop.h / 2,
      colour: tower.colour,
      start: now,
      ms: this.tune.towerRingMs,
      reach: (this.tune.towerRingTiles * Math.max(drop.w, drop.h)) / 2,
      glint: false,
    });
  }

  /** A tower down: its badge to be stamped on after a beat. */
  private stamp(tower: TowerLanding, now: number): void {
    const holder = new Container();
    const g = new Graphics();
    holder.addChild(g);
    holder.visible = false;
    this.stampLayer.addChild(holder);
    this.stamps.push({ tower, start: now + this.tune.stampDelayMs, holder, g });
  }

  /**
   * Each badge coming down on its tower as a stamp does: large and faint, pressed past its size,
   * and settling, with a flash of white as it strikes. Drawn afresh each frame, for the half second
   * one takes: a tower is bought at most once a round.
   */
  private drawStamps(view: ViewTransform, now: number): void {
    if (this.stamps.length === 0) return;
    const { stampMs } = this.tune;
    for (let i = this.stamps.length - 1; i >= 0; i--) {
      const stamp = this.stamps[i] as Stamp;
      const t = (now - stamp.start) / stampMs;
      if (t < 0) continue;
      if (t >= 1) {
        stamp.tower.onStamped();
        release(stamp.holder);
        this.stamps.splice(i, 1);
        continue;
      }
      // Down from 2.4 times its size in the first 45%, pressed to 0.88, back to 1.
      const scale =
        t < 0.45
          ? 2.4 - 1.52 * easeIn(t / 0.45)
          : 0.88 + 0.12 * Math.sin(((t - 0.45) / 0.55) * (Math.PI / 2));
      const alpha = Math.min(1, t / 0.3);
      const g = stamp.g;
      clearDrawn(g);
      const centre = stamp.tower.badge(g, view, alpha);
      // The strike: a white disc over it, fading from the moment it is down.
      if (t >= 0.45) {
        const flash = 1 - (t - 0.45) / 0.55;
        g.circle(centre.x, centre.y, view.tile * 0.62);
        g.fill({ color: 0xffffff, alpha: 0.75 * flash * flash });
      }
      stamp.holder.pivot.set(centre.x, centre.y);
      stamp.holder.position.set(centre.x, centre.y);
      stamp.holder.scale.set(scale);
      stamp.holder.visible = true;
    }
  }

  private drawRings(view: ViewTransform, now: number): void {
    const g = this.rings;
    clearDrawn(g);
    if (this.ringList.length === 0) return;
    this.ringList = this.ringList.filter((r) => now - r.start < r.ms);
    const tile = view.tile;
    for (const ring of this.ringList) {
      const t = (now - ring.start) / ring.ms;
      const cx = view.originX + ring.x * tile;
      const cy = view.originY + ring.y * tile;
      // Two rings, the second a beat behind, easing out as a shock front does.
      for (const [delay, reach] of [
        [0, 1],
        [0.18, 0.7],
      ] as const) {
        const k = (t - delay) / (1 - delay);
        if (k <= 0) continue;
        const eased = 1 - (1 - k) * (1 - k) * (1 - k);
        g.circle(cx, cy, Math.max(1, eased * ring.reach * reach * tile));
        g.stroke({
          color: ring.colour,
          width: Math.max(1, (1 - k) * tile * 0.45),
          alpha: (1 - k) * 0.9,
        });
      }
      // The pop: a four-pointed glint over the castle, flaring and gone in the first third.
      const p = t / 0.35;
      if (ring.glint && p < 1) {
        const r = tile * 2.2 * Math.sin(Math.PI * p);
        const waist = r * 0.16;
        g.poly([
          cx,
          cy - r,
          cx + waist,
          cy - waist,
          cx + r,
          cy,
          cx + waist,
          cy + waist,
          cx,
          cy + r,
          cx - waist,
          cy + waist,
          cx - r,
          cy,
          cx - waist,
          cy - waist,
        ]);
        g.fill({ color: 0xffffff, alpha: 0.9 * (1 - p * 0.5) });
      }
    }
  }

  private drawSmoke(view: ViewTransform, now: number): void {
    this.smoke.begin();
    if (this.columns.length > 0) {
      for (const c of this.columns) {
        while (c.next <= now && c.next < c.until) {
          this.puffs.push({
            x: c.x + (Math.random() - 0.5) * 0.8,
            y: c.y + (Math.random() - 0.5) * 0.5,
            vx: 0.25 + Math.random() * 0.35,
            vy: -(1.2 + Math.random() * 0.8),
            born: c.next,
            lifeMs: SMOKE_LIFE_MS * (0.8 + Math.random() * 0.4),
            size: 0.5 + Math.random() * 0.35,
            shade: 0x2e2e33 + Math.floor(Math.random() * 3) * 0x101010,
          });
          c.next += SMOKE_EVERY_MS;
        }
      }
      this.columns = this.columns.filter((c) => c.next < c.until);
    }
    if (this.puffs.length > 0) {
      this.puffs = this.puffs.filter((p) => now - p.born < p.lifeMs);
      const tile = view.tile;
      for (const p of this.puffs) {
        const age = (now - p.born) / p.lifeMs;
        const secs = (now - p.born) / 1000;
        const r = (p.size + age * 1.4) * tile;
        this.smoke.disc(
          view.originX + (p.x + p.vx * secs) * tile,
          view.originY + (p.y + p.vy * secs) * tile,
          r,
          r,
          p.shade,
          0.55 * (1 - age) * Math.min(1, age * 6),
        );
      }
    }
    this.smoke.end();
  }

  private drawFlyers(now: number): void {
    this.trail.begin();
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i] as Flyer;
      if (now < f.start) continue;
      const target = f.to() ?? f.last;
      f.last = target;
      const t = (now - f.start) / f.flightMs;
      if (t >= 1) {
        f.onArrive?.();
        f.sprite?.destroy();
        this.flyers.splice(i, 1);
        continue;
      }
      if (f.sprite !== null) {
        const at = this.along(f, target, easeInOut(t));
        // A gun lifts off, swells a little in flight and comes down to the icon's size.
        const swell = 1 + 0.35 * Math.sin(Math.PI * t);
        f.sprite.visible = true;
        f.sprite.position.set(at.x, at.y);
        f.sprite.alpha = Math.min(1, t * 5);
        f.sprite.setSize(f.sizePx * swell);
        continue;
      }
      // A spark: a bright head and a trail behind it, along the arc.
      for (let k = SPARK_TRAIL - 1; k >= 0; k--) {
        const back = Math.max(0, t - k * 0.035);
        const at = this.along(f, target, easeInOut(back));
        const fade = 1 - k / SPARK_TRAIL;
        const r = (k === 0 ? 4 : 3) * fade + 1;
        this.trail.disc(at.x, at.y, r, r, k === 0 ? 0xffffff : f.colour, 0.9 * fade);
      }
    }
    this.trail.end();
  }

  /** The flyer's place at `t` along an arc bowed upward and to one side. */
  private along(f: Flyer, to: ScreenPoint, t: number): ScreenPoint {
    const dx = to.x - f.from.x;
    const dy = to.y - f.from.y;
    const length = Math.hypot(dx, dy) || 1;
    // The control point beside the straight course, lifted, so the arcs fan and climb.
    const side = f.bow * length * 0.35;
    const cx = f.from.x + dx * 0.5 - (dy / length) * side;
    const cy = f.from.y + dy * 0.5 + (dx / length) * side - length * 0.25;
    const u = 1 - t;
    return {
      x: u * u * f.from.x + 2 * u * t * cx + t * t * to.x,
      y: u * u * f.from.y + 2 * u * t * cy + t * t * to.y,
    };
  }

  destroy(): void {
    this.drops.length = 0;
    this.stamps = [];
    this.flyers = [];
    // The particles' sprites and every sprite in flight are children of the two layers.
    release(this.board);
    release(this.screen);
    for (const texture of this.orphans) texture.destroy(true);
    this.orphans.clear();
  }
}

function easeIn(t: number): number {
  return t * t;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
