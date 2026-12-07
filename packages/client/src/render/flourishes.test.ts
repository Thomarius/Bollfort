import { defaultArtConfig } from '@bollfort/config';
import { Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import { Flourishes } from './flourishes.js';

const view = { tile: 20, originX: 0, originY: 0, width: 10, height: 10, top: 0 };

function texture(): Texture {
  return new Texture({ source: new TextureSource({ width: 8, height: 8 }) });
}

/** A texture destroyed with its source has none left, which Pixi's batcher then reads. */
const destroyed = (t: Texture): boolean => t.source === null;

describe('the flourishes and the looks thrown away', () => {
  it('destroy a look’s gun textures at once where nothing of theirs shows them', () => {
    const flourishes = new Flourishes(defaultArtConfig.effects.flourishes);
    const gun = texture();
    flourishes.release([gun]);
    expect(destroyed(gun)).toBe(true);
  });

  it('keep a gun’s texture while it flies into the HUD, and destroy it once it has landed', () => {
    // A battle royale's swap threw the shown look away with guns still in flight, and Pixi threw
    // reading the destroyed texture's source (the user's battle royale, 2026-12-07).
    const tune = defaultArtConfig.effects.flourishes;
    const flourishes = new Flourishes(tune);
    const gun = texture();
    flourishes.guns([{ x: 0, y: 0 }], () => ({ x: 100, y: 100 }), gun, 16, 2, null);
    flourishes.release([gun]);
    expect(destroyed(gun)).toBe(false);
    const start = performance.now();
    flourishes.draw(view, start + 10);
    expect(destroyed(gun)).toBe(false);
    // Both guns down, the second 90 ms after the first; the texture goes the frame after.
    flourishes.draw(view, start + tune.gunFlightMs + 200);
    flourishes.draw(view, start + tune.gunFlightMs + 220);
    expect(destroyed(gun)).toBe(true);
  });

  it('keep a falling cannon’s texture until it has landed', () => {
    const tune = defaultArtConfig.effects.flourishes;
    const flourishes = new Flourishes(tune);
    const gun = texture();
    const other = texture();
    flourishes.dropCannon(
      { x: 1, y: 1, w: 2, h: 2 },
      gun,
      () => {},
      () => {},
    );
    flourishes.release([gun, other]);
    expect(destroyed(gun)).toBe(false);
    expect(destroyed(other)).toBe(true);
    flourishes.landAll();
    flourishes.draw(view);
    expect(destroyed(gun)).toBe(true);
  });

  it('destroy what they kept when they are destroyed', () => {
    const flourishes = new Flourishes(defaultArtConfig.effects.flourishes);
    const gun = texture();
    flourishes.guns([{ x: 0, y: 0 }], () => ({ x: 9, y: 9 }), gun, 16, 1, null);
    flourishes.release([gun]);
    flourishes.destroy();
    expect(destroyed(gun)).toBe(true);
  });
});
