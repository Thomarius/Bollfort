import type { CameraPlacement, FittedView } from '../camera.js';
import type { Rect, TileBox } from '../islandZoom.js';

/**
 * A battle royale's camera across the moves between boards (docs/BATTLE_ROYALE.md §6.2, the
 * user's): both ways a swap under a close camera. The player's own board is their island alone,
 * shown whole. Into combat, the battlefield takes its place with the camera holding the island
 * exactly where the own board showed it, then pulls out to the whole battlefield, the opponents
 * revealed. Out of combat, once the battle is over, the camera closes on the island until it
 * stands where the own board will show it, and only then is the board swapped, unseen.
 *
 * Pure, as `islandZoom.ts` is, so tested rather than watched.
 */

/** Where a box of tiles stands on screen with the board seen whole. */
export function boxRect(view: FittedView, box: TileBox): Rect {
  return {
    x: view.originX + box.minX * view.tile,
    y: view.originY + box.minY * view.tile,
    w: (box.maxX - box.minX + 1) * view.tile,
    h: (box.maxY - box.minY + 1) * view.tile,
  };
}

/** The camera that shows the box at this rectangle of the screen (by its width; the boxes match). */
export function placementFor(view: FittedView, box: TileBox, rect: Rect): CameraPlacement {
  const zoom = rect.w / ((box.maxX - box.minX + 1) * view.tile);
  return {
    zoom,
    x: rect.x - (view.originX + box.minX * view.tile) * zoom,
    y: rect.y - (view.originY + box.minY * view.tile) * zoom,
  };
}

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Between two rectangles, eased; its width growing in proportion, so the zoom feels even. */
export function towardsRect(from: Rect, to: Rect, t: number): Rect {
  const e = smoothstep(t);
  const w = from.w * (to.w / from.w) ** e;
  const h = from.h * (to.h / from.h) ** e;
  const cx = from.x + from.w / 2 + (to.x + to.w / 2 - (from.x + from.w / 2)) * e;
  const cy = from.y + from.h / 2 + (to.y + to.h / 2 - (from.y + from.h / 2)) * e;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** What the camera does on the board shown, frame by frame. */
export interface RoyaleFrame {
  kind: 'home' | 'battlefield';
  /** The battle on this battlefield is over: the camera closes on the island. */
  battleOver: boolean;
  /** The board seen whole, and the player's island on it. */
  view: FittedView;
  box: TileBox | null;
  /** Where the player's own board shows their island, for the moves both ways. */
  homeRect: Rect;
}

export class RoyaleCamera {
  /** The pull out onto a battlefield: from where the island stood, and since when. */
  private out: { from: Rect; at: number } | null = null;
  /** The close in on the island at a battle's end, since when. */
  private closeAt: number | null = null;
  /** The own board taken in, since when: the veil lifts off its sea. */
  private homeAt: number | null = null;

  constructor(private readonly durationMs: () => number) {}

  /** A battlefield taken in: the island held where the own board showed it, to pull out from. */
  enteredBattlefield(now: number, homeRect: Rect): void {
    this.out = { from: homeRect, at: now };
    this.closeAt = null;
    this.homeAt = null;
  }

  /** The own board taken in: shown whole, the veil lifting off it. */
  enteredHome(now: number): void {
    this.out = null;
    this.closeAt = null;
    this.homeAt = now;
  }

  /**
   * A spectator's change of whom is watched (BATTLE_ROYALE §8): the new board seen whole at once,
   * no move to make; a home board's veil lifted off its sea as after any swap.
   */
  cutTo(now: number, kind: 'home' | 'battlefield'): void {
    if (kind === 'home') {
      this.enteredHome(now);
      return;
    }
    this.out = null;
    this.closeAt = null;
    this.homeAt = null;
  }

  /**
   * The camera for this frame, or null for the board seen whole; whether it stands where the own
   * board will show the island, so that the own board may be swapped in; and how much of the veil
   * lies over everything but the island, 0 to 1 — the neighbours faded out as the camera closes
   * in, in as it pulls out, and the own board's sea faded in after a swap.
   */
  frame(
    now: number,
    at: RoyaleFrame,
  ): { placement: CameraPlacement | null; closed: boolean; veil: number } {
    const ms = Math.max(1, this.durationMs());
    if (at.kind === 'home' || at.box === null) {
      const t = this.homeAt === null ? 1 : (now - this.homeAt) / (ms / 2);
      if (t >= 1) this.homeAt = null;
      return { placement: null, closed: true, veil: 1 - smoothstep(t) };
    }
    const whole = boxRect(at.view, at.box);
    if (at.battleOver) {
      this.out = null;
      this.closeAt ??= now;
      const t = (now - this.closeAt) / ms;
      const rect = towardsRect(whole, at.homeRect, t);
      return {
        placement: placementFor(at.view, at.box, rect),
        closed: t >= 1,
        veil: smoothstep(t),
      };
    }
    if (this.out !== null) {
      const t = (now - this.out.at) / ms;
      if (t >= 1) {
        this.out = null;
        return { placement: null, closed: false, veil: 0 };
      }
      const rect = towardsRect(this.out.from, whole, t);
      return {
        placement: placementFor(at.view, at.box, rect),
        closed: false,
        veil: 1 - smoothstep(t),
      };
    }
    return { placement: null, closed: false, veil: 0 };
  }
}

/** A run of tiles along a row: from `x`, `w` long, on row `y`. */
export interface TileRun {
  x: number;
  y: number;
  w: number;
}

/**
 * The tiles the veil leaves clear (BR7): the island's land grown by `grow` tiles every way, so its
 * shore and foam stay inside, as runs along the rows. In the island's own shape rather than its
 * box, whose square corners of sea stood out against the veil's plain colour.
 */
export function islandRuns(
  state: { width: number; height: number; islandId: ArrayLike<number> },
  island: number,
  grow = 1,
): TileRun[] {
  const { width, height, islandId } = state;
  const clear = new Uint8Array(width * height);
  for (let i = 0; i < islandId.length; i++) {
    if (islandId[i] !== island) continue;
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -grow; dy <= grow; dy++) {
      for (let dx = -grow; dx <= grow; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) clear[ny * width + nx] = 1;
      }
    }
  }
  const runs: TileRun[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      if (clear[y * width + x] === 0) {
        x++;
        continue;
      }
      const from = x;
      while (x < width && clear[y * width + x] === 1) x++;
      runs.push({ x: from, y, w: x - from });
    }
  }
  return runs;
}
