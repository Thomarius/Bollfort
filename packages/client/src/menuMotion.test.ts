import { describe, expect, it } from 'vitest';

import { clickOffset } from './menuMotion.js';

const viewport = { width: 1400, height: 900 };

describe('clickOffset', () => {
  it('is where the pointer clicked, from the middle of the window', () => {
    expect(clickOffset({ x: 300, y: 600, detail: 1 }, null, viewport)).toEqual({
      x: -400,
      y: 150,
    });
  });

  it("is the button's middle for a press without a pointer — a controller's, the keyboard's", () => {
    const button = { left: 1000, top: 100, width: 200, height: 40 };
    expect(clickOffset({ x: 0, y: 0, detail: 0 }, button, viewport)).toEqual({ x: 400, y: -330 });
  });

  it('is nowhere for such a press on nothing', () => {
    expect(clickOffset({ x: 0, y: 0, detail: 0 }, null, viewport)).toBeNull();
  });
});
