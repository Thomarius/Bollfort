import { describe, expect, it } from 'vitest';

import { fitBoard } from '../camera.js';
import { RoyaleCamera, boxRect, placementFor, type RoyaleFrame } from './royaleCamera.js';

const SCREEN = { w: 1600, h: 900, top: 60 };
// A battlefield of 70 by 50 tiles, the player's island at its right; the own board 34 by 30.
const battlefield = fitBoard({ width: 70, height: 50 }, SCREEN.w, SCREEN.h, SCREEN.top);
const box = { minX: 38, minY: 4, maxX: 65, maxY: 27 };
const home = fitBoard({ width: 34, height: 30 }, SCREEN.w, SCREEN.h, SCREEN.top);
const homeRect = boxRect(home, { minX: 3, minY: 3, maxX: 30, maxY: 26 });

/** Where the island stands on screen under a placement. */
function islandOnScreen(placement: { zoom: number; x: number; y: number } | null) {
  const p = placement ?? { zoom: 1, x: 0, y: 0 };
  const r = boxRect(battlefield, box);
  return { x: p.x + r.x * p.zoom, y: p.y + r.y * p.zoom, w: r.w * p.zoom, h: r.h * p.zoom };
}

function frame(battleOver: boolean): RoyaleFrame {
  return { kind: 'battlefield', battleOver, view: battlefield, box, homeRect };
}

describe("a battle royale's camera", () => {
  it('shows a box exactly where it is asked to', () => {
    const at = islandOnScreen(placementFor(battlefield, box, homeRect));
    expect(at.x).toBeCloseTo(homeRect.x);
    expect(at.y).toBeCloseTo(homeRect.y);
    expect(at.w).toBeCloseTo(homeRect.w);
  });

  it('holds the island where the own board showed it, then pulls out to the battlefield', () => {
    const camera = new RoyaleCamera(() => 1000);
    camera.enteredBattlefield(0, homeRect);
    const first = camera.frame(0, frame(false));
    expect(islandOnScreen(first.placement).x).toBeCloseTo(homeRect.x);
    // The neighbours veiled as it goes in, revealed as the camera pulls out.
    expect(first.veil).toBe(1);
    expect(camera.frame(500, frame(false)).veil).toBeCloseTo(0.5);
    const half = camera.frame(500, frame(false)).placement;
    expect(half?.zoom).toBeGreaterThan(1);
    expect(half?.zoom).toBeLessThan(first.placement?.zoom ?? 0);
    expect(camera.frame(1000, frame(false)).placement).toBeNull();
    expect(camera.frame(5000, frame(false)).placement).toBeNull();
  });

  it('closes on the island as the battle ends, and is ready for the own board once there', () => {
    const camera = new RoyaleCamera(() => 1000);
    const start = camera.frame(100, frame(true));
    expect(start.closed).toBe(false);
    expect(start.veil).toBe(0);
    expect(islandOnScreen(start.placement).w).toBeCloseTo(boxRect(battlefield, box).w);
    expect(camera.frame(600, frame(true)).closed).toBe(false);
    const there = camera.frame(1100, frame(true));
    expect(there.closed).toBe(true);
    expect(there.veil).toBe(1);
    expect(islandOnScreen(there.placement).x).toBeCloseTo(homeRect.x);
    expect(islandOnScreen(there.placement).w).toBeCloseTo(homeRect.w);
  });

  it('shows the own board whole, the veil lifting off its sea after a swap', () => {
    const camera = new RoyaleCamera(() => 1000);
    expect(camera.frame(0, { ...frame(false), kind: 'home' })).toEqual({
      placement: null,
      closed: true,
      veil: 0,
    });
    camera.enteredHome(0);
    expect(camera.frame(0, { ...frame(false), kind: 'home' }).veil).toBe(1);
    expect(camera.frame(250, { ...frame(false), kind: 'home' }).veil).toBeCloseTo(0.5);
    expect(camera.frame(600, { ...frame(false), kind: 'home' }).veil).toBe(0);
  });
});

describe("the veil's clear tiles", () => {
  it("follow the island's land, grown by a tile, as runs along the rows", async () => {
    const { islandRuns } = await import('./royaleCamera.js');
    // A 6 by 4 board, island 1 an L of three tiles.
    // prettier-ignore
    const islandId = [
      0, 0, 0, 0, 0, 0,
      0, 1, 0, 0, 0, 0,
      0, 1, 1, 0, 0, 0,
      0, 0, 0, 0, 0, 2,
    ];
    expect(islandRuns({ width: 6, height: 4, islandId }, 1)).toEqual([
      { x: 0, y: 0, w: 3 },
      { x: 0, y: 1, w: 4 },
      { x: 0, y: 2, w: 4 },
      { x: 0, y: 3, w: 4 },
    ]);
    expect(islandRuns({ width: 6, height: 4, islandId }, 1, 0)).toEqual([
      { x: 1, y: 1, w: 1 },
      { x: 1, y: 2, w: 2 },
    ]);
  });
});
