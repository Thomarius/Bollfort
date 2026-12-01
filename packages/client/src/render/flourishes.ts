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

/** A cannon falling onto its footprint, in tiles, as the style's own gun. */
interface Drop {
  x: number;
  y: number;
  w: number;
  h: number;
  sprite: Sprite;
  start: number;
  landed: boolean;
  onLand: () => void;
  onDone: () => void;
}

/** A ring breaking out from a castle's middle, in tiles. */
interface Ring {
  x: number;
  y: number;
  colour: number;
  start: number;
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
  private readonly trail = new Particles();
  private readonly flyerLayer = new Container();

  private ringList: Ring[] = [];
  private flyers: Flyer[] = [];
  private puffs: Puff[] = [];
  private columns: Column[] = [];
  private laters: Later[] = [];

  constructor(private readonly tune: Flourish) {
    this.board.addChild(this.shadows.container, this.rings, this.dropLayer, this.smoke.container);
    this.screen.addChild(this.trail.container, this.flyerLayer);
  }

  /** Whether anything is under way, so a frame with nothing skips the drawing. */
  private busy(): boolean {
    return (
      this.drops.length > 0 ||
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
   * over and the style's gun should stand there instead.
   */
  dropCannon(
    cells: { x: number; y: number; w: number; h: number },
    texture: Texture,
    onLand: () => void,
    onDone: () => void,
  ): void {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 1);
    this.dropLayer.addChild(sprite);
    this.drops.push({ ...cells, sprite, start: performance.now(), landed: false, onLand, onDone });
  }

  /** Lands every cannon still falling at once: its phase is over. */
  landAll(): void {
    for (const drop of this.drops.splice(0)) {
      if (!drop.landed) drop.onLand();
      drop.onDone();
      drop.sprite.destroy();
    }
  }

  /** The ring breaking out from a castle as it seals, centred on (`x`, `y`) in tiles. */
  sealRing(x: number, y: number, colour: number): void {
    this.ringList.push({ x, y, colour, start: performance.now() });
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
    const { dropMs, dropHeightTiles, squashMs } = this.tune;
    const tile = view.tile;
    this.shadows.begin();
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i] as Drop;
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
        }
        const s = (now - drop.start - dropMs) / squashMs;
        if (s >= 1) {
          drop.onDone();
          drop.sprite.destroy();
          this.drops.splice(i, 1);
          continue;
        }
        // Squashed flat as it lands, springing back a little past round and settling.
        squash = 1 - 0.22 * (1 - s) * Math.cos(Math.PI * 2.5 * s);
      }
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

  private drawRings(view: ViewTransform, now: number): void {
    const g = this.rings;
    clearDrawn(g);
    if (this.ringList.length === 0) return;
    const { sealRingMs, sealRingTiles } = this.tune;
    this.ringList = this.ringList.filter((r) => now - r.start < sealRingMs);
    const tile = view.tile;
    for (const ring of this.ringList) {
      const t = (now - ring.start) / sealRingMs;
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
        g.circle(cx, cy, Math.max(1, eased * sealRingTiles * reach * tile));
        g.stroke({
          color: ring.colour,
          width: Math.max(1, (1 - k) * tile * 0.45),
          alpha: (1 - k) * 0.9,
        });
      }
      // The pop: a four-pointed glint over the castle, flaring and gone in the first third.
      const p = t / 0.35;
      if (p < 1) {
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
    this.flyers = [];
    // The particles' sprites and every sprite in flight are children of the two layers.
    release(this.board);
    release(this.screen);
  }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
