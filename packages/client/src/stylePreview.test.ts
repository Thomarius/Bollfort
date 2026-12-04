import { computeEnclosure } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { saveGraphics } from './graphics.js';
import { roseSpot } from './render/corner.js';
import { cornerState, pictureKeyPrefix, previewState } from './stylePreview.js';
import { timerSpot } from './timerSpot.js';

describe('the island each style is previewed on', () => {
  const state = previewState();
  const enclosure = computeEnclosure(state);

  it('seals the crowned main castle with both guns, and leaves the other outside', () => {
    expect(state.players[0]?.startingCastleId).toBe(0);
    expect(enclosure.castleEnclosed).toEqual([true, false]);
    expect(state.cannons).toHaveLength(2);
    expect(enclosure.cannonActive).toEqual([true, true]);
  });

  it('is clear weather at noon, so every style shows plainly', () => {
    expect(state.seed).toBe(5);
    expect(state.round).toBe(5);
  });
});

describe('the open sea each style’s corner piece is pictured on', () => {
  it('has room for the largest piece in its bottom-right corner, clear of the timer', () => {
    const state = cornerState();
    const timer = timerSpot(state);
    const spot = roseSpot(state, 0, 0, timer);
    expect(spot?.size).toBe(4);
    // In the corner the island is not in.
    expect(spot!.x).toBeGreaterThan(state.width / 2);
    expect(spot!.y).toBeGreaterThan(state.height / 2);
  });
});

describe('the key the looks’ pictures are kept under between visits', () => {
  it('keeps none on the dev server, whose stamp stays as the code changes, nor unstamped', () => {
    expect(pictureKeyPrefix('v0.11.2', true)).toBeNull();
    expect(pictureKeyPrefix(null, false)).toBeNull();
  });

  it('changes with the build and the graphics, so no old picture is shown', () => {
    saveGraphics('high');
    const high = pictureKeyPrefix('v0.11.2', false);
    saveGraphics('low');
    const low = pictureKeyPrefix('v0.11.2', false);
    expect(high).toMatch(/^v0\.11\.2\|high\|/);
    expect(low).toMatch(/^v0\.11\.2\|low\|1\|/);
    expect(pictureKeyPrefix('v0.11.3', false)).not.toBe(low);
    saveGraphics('medium');
  });

  it('changes with the supporter package a build carries, which the build’s stamp does not', () => {
    const plain = pictureKeyPrefix('v0.11.2', false, null);
    const carried = pictureKeyPrefix('v0.11.2', false, 'abc123');
    expect(carried).toMatch(/^v0\.11\.2\+abc123\|/);
    expect(carried).not.toBe(plain);
    expect(pictureKeyPrefix('v0.11.2', false, 'def456')).not.toBe(carried);
  });
});
