import { describe, expect, it } from 'vitest';

import { BySize } from './sizedPatterns.js';

describe('patterns kept by tile size', () => {
  function cache() {
    const disposed: string[] = [];
    const made: string[] = [];
    const by = new BySize<string>((thing) => disposed.push(thing));
    const get = (tile: number, name: string) =>
      by.get(tile, name, () => {
        made.push(`${name}@${tile}`);
        return `${name}@${tile}`;
      });
    return { by, get, disposed, made };
  }

  it("keeps both sizes of a battle royale's swap, back and forth, making each once", () => {
    const { get, disposed, made } = cache();
    // The board shown at 20; the next board's terrain drawn ahead at 30; islands at 20 meanwhile;
    // then everything at 30.
    get(20, 'wood');
    get(30, 'wood');
    get(20, 'wood');
    get(30, 'wood');
    get(30, 'leather');
    expect(disposed).toEqual([]);
    expect(made).toEqual(['wood@20', 'wood@30', 'leather@30']);
  });

  it('throws away the least recently used size beyond three', () => {
    const { get, disposed } = cache();
    get(10, 'a');
    get(10, 'b');
    get(20, 'a');
    get(30, 'a');
    // 10 asked for again: 20 is now the oldest.
    get(10, 'a');
    get(40, 'a');
    expect(disposed).toEqual(['a@20']);
    get(50, 'a');
    expect(disposed).toEqual(['a@20', 'a@30']);
  });

  it('throws everything away when cleared', () => {
    const { by, get, disposed } = cache();
    get(10, 'a');
    get(20, 'b');
    by.clear();
    expect(disposed.sort()).toEqual(['a@10', 'b@20']);
  });
});
