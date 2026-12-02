import type { Graphics } from 'pixi.js';

import type { ViewTransform } from './theme.js';

/**
 * What a style's climax may cover (2026-12-02, the user's): high noon's bars, the chocolate's melt,
 * the gods leaning in and the rest are drawn at the screen's edges, which is open sea in a versus
 * match but an island where the board reaches them — a campaign's land runs to the map's edge, and
 * Wild West's bars hid the person's ground as their build phase closed. So what a climax draws is
 * as opaque as its style likes in the margin beyond the board, and over the board no more than
 * `art.effects.climaxOverBoard`: still there, never hiding what is under it. Tints, light and
 * weather over the whole screen are not covers, and are left as they are.
 */

/** A rectangle on the screen, in the view's pixels: `x0` to `x1` across, `y0` to `y1` down. */
export interface ScreenRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The board's rectangle on the screen, cut to the canvas below the HUD bar. */
export function boardRect(
  board: { width: number; height: number },
  view: ViewTransform,
): ScreenRect {
  return {
    x0: Math.max(0, view.originX),
    y0: Math.max(view.top, view.originY),
    x1: Math.min(view.width, view.originX + board.width * view.tile),
    y1: Math.min(view.height, view.originY + board.height * view.tile),
  };
}

/** Whether a box `w` by `h` at (`x`, `y`) reaches over the board at all. */
export function overBoard(board: ScreenRect, x: number, y: number, w: number, h: number): boolean {
  return x < board.x1 && x + w > board.x0 && y < board.y1 && y + h > board.y0;
}

/**
 * A shape's opacity: `alpha` clear of the board, at most `cap` where its box reaches over it. A
 * shape is faded whole, so one leaning in from the margin fades as it crosses the board's edge
 * rather than being cut there.
 */
export function coverAlpha(
  board: ScreenRect,
  box: { x: number; y: number; w: number; h: number },
  alpha: number,
  cap: number,
): number {
  return overBoard(board, box.x, box.y, box.w, box.h) ? Math.min(alpha, cap) : alpha;
}

/**
 * Fills a rectangle in `color`, at `alpha` where it lies beyond the board and at most `cap` over
 * it: up to four pieces round the part over the board, then that part. Plain rectangles, so it
 * costs a few vertices and no mask.
 */
export function fillCover(
  g: Graphics,
  board: ScreenRect,
  rect: { x: number; y: number; w: number; h: number },
  color: number,
  alpha: number,
  cap: number,
): void {
  const { x, y, w, h } = rect;
  if (w <= 0 || h <= 0) return;
  const ix0 = Math.max(x, board.x0);
  const iy0 = Math.max(y, board.y0);
  const ix1 = Math.min(x + w, board.x1);
  const iy1 = Math.min(y + h, board.y1);
  if (ix0 >= ix1 || iy0 >= iy1) {
    g.rect(x, y, w, h);
    g.fill({ color, alpha });
    return;
  }
  // Above and below the part over the board, the rectangle's whole width; beside it, its height.
  const pieces = [
    { x, y, w, h: iy0 - y },
    { x, y: iy1, w, h: y + h - iy1 },
    { x, y: iy0, w: ix0 - x, h: iy1 - iy0 },
    { x: ix1, y: iy0, w: x + w - ix1, h: iy1 - iy0 },
  ].filter((p) => p.w > 0 && p.h > 0);
  if (pieces.length > 0) {
    for (const p of pieces) g.rect(p.x, p.y, p.w, p.h);
    g.fill({ color, alpha });
  }
  g.rect(ix0, iy0, ix1 - ix0, iy1 - iy0);
  g.fill({ color, alpha: Math.min(alpha, cap) });
}

/**
 * How far from (`x`, `y`), inside the board, a ray along (`dx`, `dy`) runs before it leaves the
 * board's rectangle; 0 from a point outside it. Where a line drawn out along it leaves the board.
 */
export function exitDistance(
  board: ScreenRect,
  x: number,
  y: number,
  dx: number,
  dy: number,
): number {
  if (x < board.x0 || x > board.x1 || y < board.y0 || y > board.y1) return 0;
  const along = (from: number, d: number, lo: number, hi: number): number =>
    d > 0 ? (hi - from) / d : d < 0 ? (lo - from) / d : Infinity;
  return Math.min(along(x, dx, board.x0, board.x1), along(y, dy, board.y0, board.y1));
}

/**
 * `&climax=1` (dev only): every climax held at its height, whatever the phase and the clock, so a
 * style's can be looked at in a still picture (`tools/climax.sh`).
 */
export const CLIMAX_HELD =
  new URLSearchParams(globalThis.location?.search ?? '').get('climax') === '1';
