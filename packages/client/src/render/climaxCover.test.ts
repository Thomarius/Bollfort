import { describe, expect, it } from 'vitest';

import { boardRect, coverAlpha, exitDistance, fillCover, overBoard } from './climaxCover.js';
import type { ViewTransform } from './theme.js';

/** A 1000x600 canvas under a 60-pixel HUD, a 30x20 board of 25-pixel tiles centred across it. */
const view: ViewTransform = {
  tile: 25,
  originX: 125,
  originY: 60,
  width: 1000,
  height: 600,
  top: 60,
};
const board = boardRect({ width: 30, height: 20 }, view);

/** The fills a cover makes, each its rectangles and its opacity. */
function fills(draw: (g: never) => void): { rects: number[][]; alpha: number }[] {
  const made: { rects: number[][]; alpha: number }[] = [];
  let rects: number[][] = [];
  const g = {
    rect: (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]),
    fill: ({ alpha }: { alpha: number }) => {
      made.push({ rects, alpha });
      rects = [];
    },
  };
  draw(g as never);
  return made;
}

describe('what a climax may cover (climaxCover)', () => {
  it('finds the board on the screen, cut below the HUD bar', () => {
    expect(board).toEqual({ x0: 125, y0: 60, x1: 875, y1: 560 });
    const zoomed = boardRect({ width: 30, height: 20 }, { ...view, originY: 0, tile: 40 });
    expect(zoomed.y0).toBe(60);
    expect(zoomed.y1).toBe(600);
  });

  it('fades only a shape whose box reaches over the board', () => {
    expect(overBoard(board, 0, 100, 100, 50)).toBe(false);
    expect(overBoard(board, 100, 100, 50, 50)).toBe(true);
    expect(coverAlpha(board, { x: 0, y: 100, w: 100, h: 50 }, 0.9, 0.3)).toBe(0.9);
    expect(coverAlpha(board, { x: 100, y: 100, w: 50, h: 50 }, 0.9, 0.3)).toBe(0.3);
    // A shape fainter than the cap is left as it is.
    expect(coverAlpha(board, { x: 100, y: 100, w: 50, h: 50 }, 0.2, 0.3)).toBe(0.2);
  });

  it('fills a band solid beyond the board and faint over it, every pixel once', () => {
    // High noon's top bar: across the whole screen, under the HUD.
    const made = fills((g) => fillCover(g, board, { x: 0, y: 60, w: 1000, h: 40 }, 0, 0.92, 0.3));
    expect(made).toEqual([
      {
        rects: [
          [0, 60, 125, 40],
          [875, 60, 125, 40],
        ],
        alpha: 0.92,
      },
      { rects: [[125, 60, 750, 40]], alpha: 0.3 },
    ]);
    const area = made.flatMap((f) => f.rects).reduce((sum, [, , w, h]) => sum + w! * h!, 0);
    expect(area).toBe(1000 * 40);
    // Clear of the board, one fill at its own opacity.
    expect(
      fills((g) => fillCover(g, board, { x: 0, y: 100, w: 100, h: 40 }, 0, 0.92, 0.3)),
    ).toEqual([{ rects: [[0, 100, 100, 40]], alpha: 0.92 }]);
  });

  it('finds where a line from inside the board leaves it', () => {
    expect(exitDistance(board, 500, 300, 1, 0)).toBe(375);
    expect(exitDistance(board, 500, 300, 0, -1)).toBe(240);
    expect(exitDistance(board, 500, 300, Math.SQRT1_2, Math.SQRT1_2)).toBeCloseTo(260 * Math.SQRT2);
    expect(exitDistance(board, 50, 300, 1, 0)).toBe(0);
  });
});
