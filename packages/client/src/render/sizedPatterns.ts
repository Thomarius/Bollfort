import { FillPattern, Texture } from 'pixi.js';

/**
 * Things made for a tile size, kept by size: the sizes most recently asked for, `kept` of them,
 * the older thrown away (`dispose`). Pure, so tested; `SizedPatterns` is its use.
 */
export class BySize<T> {
  /** By size, then name; a `Map` keeps its sizes in order of use, the most recent last. */
  private readonly sizes = new Map<number, Map<string, T>>();

  constructor(
    private readonly dispose: (thing: T) => void,
    private readonly kept = 3,
  ) {}

  /** The thing of this name for this tile size, made by `make` the first time. */
  get(tile: number, name: string, make: () => T): T {
    let sized = this.sizes.get(tile);
    if (sized === undefined) {
      sized = new Map();
      this.sizes.set(tile, sized);
      for (const [size, old] of this.sizes) {
        if (this.sizes.size <= this.kept) break;
        for (const thing of old.values()) this.dispose(thing);
        this.sizes.delete(size);
      }
    } else if ([...this.sizes.keys()].at(-1) !== tile) {
      this.sizes.delete(tile);
      this.sizes.set(tile, sized);
    }
    let thing = sized.get(name);
    if (thing === undefined) {
      thing = make();
      sized.set(name, thing);
    }
    return thing;
  }

  /** Everything thrown away: the owner's own `destroy`. */
  clear(): void {
    for (const sized of this.sizes.values())
      for (const thing of sized.values()) this.dispose(thing);
    this.sizes.clear();
  }
}

/**
 * A style's fill patterns, drawn for a tile size (`FillPattern`), kept by size (`BySize`).
 *
 * A battle royale draws one look at two sizes around a board swap — the next board's terrain ahead
 * at its size (`Scene.prepareSpare`), its islands meanwhile at the size of the board still shown —
 * so a style that made its patterns again at every change of size, throwing the old away, left
 * whatever was drawn at the other size filled with destroyed textures, and Pixi's batcher threw
 * on reading their sources' `alphaMode` (the Chess style, the user's battle royale, 2026-12-07).
 * Kept by size, the patterns of both stay; by the time a size is the oldest of three, nothing is
 * filled with it any more, every layer drawn again at a change of size.
 */
export class SizedPatterns {
  private readonly patterns = new BySize<FillPattern>((pattern) => pattern.texture.destroy(true));

  /** The pattern of this name for this tile size, its canvas made by `make` the first time. */
  get(tile: number, name: string, make: () => HTMLCanvasElement): FillPattern {
    return this.patterns.get(
      tile,
      name,
      () => new FillPattern({ texture: Texture.from(make()), repetition: 'repeat' }),
    );
  }

  /** Every pattern's texture destroyed: the style's own `destroy`. */
  destroy(): void {
    this.patterns.clear();
  }
}
