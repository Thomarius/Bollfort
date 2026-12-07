import { describe, expect, it } from 'vitest';

import { BoardAssignment } from './workers.js';

describe('BoardAssignment', () => {
  it('deals new boards to the worker holding fewest, the lowest of those alike', () => {
    const a = new BoardAssignment(3);
    expect([0, 1, 2, 3, 4].map((b) => a.assign(b))).toEqual([0, 1, 2, 0, 1]);
    a.release(2);
    a.release(0);
    // Worker 0 holds one now, 1 two, 2 none: the fewest first, then the lowest of those alike.
    expect(a.assign(5)).toBe(2);
    expect(a.assign(6)).toBe(0);
    expect(a.assign(7)).toBe(2);
  });

  it('keeps a board where it was put until it is taken down', () => {
    const a = new BoardAssignment(2);
    expect(a.assign(10)).toBe(0);
    expect(a.assign(10)).toBe(0);
    expect(a.workerOf(10)).toBe(0);
    a.release(10);
    expect(a.workerOf(10)).toBeNull();
    a.release(10);
    expect(a.assign(11)).toBe(0);
  });

  it('refuses no workers', () => {
    expect(() => new BoardAssignment(0)).toThrow();
  });
});
