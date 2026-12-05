import { computeEnclosure } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { saveGraphics } from './graphics.js';
import { pictureKeyPrefix, previewState } from './stylePreview.js';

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
