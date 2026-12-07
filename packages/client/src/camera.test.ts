import type { MatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { between, openingShot, peekTowards, placeShot, winnerShot } from './camera.js';

const art = {
  openingZoom: 2,
  openingHold: 0.25,
  winnerZoom: 1.5,
  winnerPushMs: 1000,
  peekMs: 500,
  islandZoomMs: 300,
  islandAutoZoomMs: 3000,
  royaleZoomMs: 1500,
  royaleOutMs: 4000,
  islandMarginTiles: 1,
  islandZoomMax: 4,
};

function state(fields: Partial<Record<string, unknown>>): MatchState {
  return {
    width: 40,
    height: 20,
    phase: 'intermission',
    pendingPhase: 'castle_select',
    round: 0,
    tick: 0,
    phaseEndTick: 100,
    ...fields,
  } as unknown as MatchState;
}

const island = { x: 9, y: 4 };

describe('the opening shot', () => {
  it('starts on the viewer’s island and holds there a moment', () => {
    for (const tick of [0, 20, 25]) {
      expect(openingShot(state({ tick }), 0, island, art)).toEqual({
        zoom: 2,
        focusX: 9.5,
        focusY: 4.5,
      });
    }
  });

  it('pulls out to the whole map by the time the castle choice opens', () => {
    const middle = openingShot(state({ tick: 60 }), 0, island, art)!;
    expect(middle.zoom).toBeGreaterThan(1);
    expect(middle.zoom).toBeLessThan(2);
    expect(openingShot(state({ tick: 100 }), 0, island, art)).toEqual({
      zoom: 1,
      focusX: 20,
      focusY: 10,
    });
  });

  it('is only the opening: not a later intermission, and not without an island', () => {
    expect(openingShot(state({ round: 1 }), 0, island, art)).toBeNull();
    expect(openingShot(state({ pendingPhase: 'combat' }), 0, island, art)).toBeNull();
    expect(openingShot(state({ phase: 'castle_select' }), 0, island, art)).toBeNull();
    expect(openingShot(state({}), 0, undefined, art)).toBeNull();
  });
});

describe('the push onto the winner', () => {
  const over = state({ phase: 'game_over', round: 10 });

  it('grows the winner where it stands, from the whole map to close, then holds', () => {
    // In place: the middle of the screen is the summary's.
    const start = { zoom: 1, focusX: 9.5, focusY: 4.5, inPlace: true };
    expect(winnerShot(over, 0, [island], art)).toEqual(start);
    const end = { ...start, zoom: 1.5 };
    expect(winnerShot(over, 1000, [island], art)).toEqual(end);
    expect(winnerShot(over, 60_000, [island], art)).toEqual(end);
  });

  it('pulls back out to the whole map while the board is shown, about the same spot', () => {
    const end = { zoom: 1.5, focusX: 9.5, focusY: 4.5, inPlace: true };
    expect(winnerShot(over, 1000, [island], art, 0)).toEqual(end);
    expect(winnerShot(over, 1000, [island], art, 1)).toEqual({ ...end, zoom: 1 });
    // Mid-push, from wherever the push has got to.
    const midway = winnerShot(over, 500, [island], art)!.zoom;
    expect(winnerShot(over, 500, [island], art, 0.5)!.zoom).toBeGreaterThan(1);
    expect(winnerShot(over, 500, [island], art, 0.5)!.zoom).toBeLessThan(midway);
  });

  it('eases the pull out over peekMs either way, and holds at its ends', () => {
    expect(peekTowards(0, true, 250, art)).toBe(0.5);
    expect(peekTowards(0.5, true, 1000, art)).toBe(1);
    expect(peekTowards(1, false, 250, art)).toBe(0.5);
    expect(peekTowards(0.2, false, 1000, art)).toBe(0);
  });

  it('starts from the camera as the match ended, zoomed in, and ends as from the whole map', () => {
    // The board fitted at 20 px a tile, the island zoom in at 3x on the player's island.
    const view = { tile: 20, originX: 100, originY: 50, width: 1000, height: 600 };
    const board = { width: 40, height: 20 };
    const zoomedIn = placeShot(view, board, {
      zoom: 3,
      focusX: 30,
      focusY: 15,
      at: { x: 500, y: 300 },
    });
    const place = (ms: number) =>
      placeShot(view, board, winnerShot(over, ms, [island], art, 0, zoomedIn, view));
    // No snap: the first frame is the camera as it stood.
    const first = place(0);
    expect(first.zoom).toBeCloseTo(zoomedIn.zoom);
    expect(first.x).toBeCloseTo(zoomedIn.x);
    expect(first.y).toBeCloseTo(zoomedIn.y);
    // The same view at the end as the push from the whole map gives.
    const whole = placeShot(view, board, winnerShot(over, 1000, [island], art));
    const last = place(1000);
    expect(last.zoom).toBeCloseTo(whole.zoom);
    expect(last.x).toBeCloseTo(whole.x);
    expect(last.y).toBeCloseTo(whole.y);
    // On the way, between the two zooms.
    expect(place(500).zoom).toBeLessThan(3);
    expect(place(500).zoom).toBeGreaterThan(1.5);
    // Not zoomed in as it ended: the push as ever.
    const out = placeShot(view, board, null);
    expect(winnerShot(over, 300, [island], art, 0, out, view)).toEqual(
      winnerShot(over, 300, [island], art),
    );
  });

  it('frames shared winners together, and nobody for a draw', () => {
    const shot = winnerShot(over, 1000, [island, { x: 29, y: 14 }], art)!;
    expect([shot.focusX, shot.focusY]).toEqual([19.5, 9.5]);
    expect(winnerShot(over, 1000, [], art)).toBeNull();
    expect(winnerShot(state({ phase: 'build' }), 1000, [island], art)).toBeNull();
  });
});

describe('moving between shots', () => {
  it('zooms in proportion, so halfway between 1 and 4 is 2', () => {
    const a = { zoom: 1, focusX: 0, focusY: 0 };
    const b = { zoom: 4, focusX: 10, focusY: 0 };
    expect(between(a, b, 0.5)).toEqual({ zoom: 2, focusX: 5, focusY: 0 });
  });
});
