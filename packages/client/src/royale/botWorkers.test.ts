import { defaultConfigBundle } from '@bollfort/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { webBotWorkers } from './botWorkers.js';

/** A Web Worker that only counts itself, for the count to be read. */
class FakeWorker {
  static made = 0;
  constructor() {
    FakeWorker.made++;
  }
  postMessage(): void {}
  addEventListener(): void {}
  terminate(): void {}
}

describe('a battle royale’s bots’ workers on this computer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    FakeWorker.made = 0;
  });

  const workers = (players: number, cores: number): number => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('navigator', { hardwareConcurrency: cores });
    FakeWorker.made = 0;
    const made = webBotWorkers(defaultConfigBundle.royale.workers)(players).length;
    expect(FakeWorker.made).toBe(made);
    return made;
  };

  it('are one per sixteen players, beside the page’s thread and the rooms’ worker', () => {
    expect(workers(32, 4)).toBe(2);
    expect(workers(64, 4)).toBe(2);
    expect(workers(64, 8)).toBe(4);
    expect(workers(16, 8)).toBe(1);
    expect(workers(32, 2)).toBe(0);
  });

  it('are none where a worker may not start one', () => {
    vi.stubGlobal('Worker', undefined);
    expect(webBotWorkers(defaultConfigBundle.royale.workers)(32)).toEqual([]);
  });
});
