import { describe, expect, it } from 'vitest';

import { firstToFollow, peopleStillIn, stepFollowing } from './spectating.js';

const ranking = (...ids: number[]) => ids.map((id) => ({ id }));
// Players 0 and 1 are people, the rest bots; 5 is the archnemesis.
const players = Array.from({ length: 6 }, (_, id) => ({ id, isBot: id > 1 }));

describe('whom a person who is out watches first', () => {
  it('is the leading person still in', () => {
    expect(firstToFollow(ranking(3, 5, 1, 4), players, 5, 0)).toBe(1);
  });

  it('is the archnemesis when no other person is in', () => {
    expect(firstToFollow(ranking(3, 5, 4), players, 5, 0)).toBe(5);
  });

  it('is the leader when neither is', () => {
    expect(firstToFollow(ranking(3, 4), players, 5, 0)).toBe(3);
    expect(firstToFollow(ranking(3, 4), players, null, 0)).toBe(3);
  });

  it('is nobody once nobody is in', () => {
    expect(firstToFollow([], players, 5, 0)).toBe(null);
  });
});

describe('stepping through those still in', () => {
  it('goes round the ends both ways', () => {
    expect(stepFollowing(ranking(3, 5, 4), 5, 1)).toBe(4);
    expect(stepFollowing(ranking(3, 5, 4), 4, 1)).toBe(3);
    expect(stepFollowing(ranking(3, 5, 4), 3, -1)).toBe(4);
  });

  it('starts from the leader when the one watched is no longer in', () => {
    expect(stepFollowing(ranking(3, 5, 4), 1, 1)).toBe(3);
    expect(stepFollowing([], 1, 1)).toBe(null);
  });
});

describe('the people a host leaving is warned of', () => {
  it('counts only the other people still in, not those out and spectating', () => {
    const out = { round: 2, by: 'cut' };
    const all = [
      { id: 0, isBot: false, out: null },
      { id: 1, isBot: false, out: null },
      { id: 2, isBot: false, out },
      { id: 3, isBot: true, out: null },
    ];
    expect(peopleStillIn(all, 0)).toBe(1);
    expect(peopleStillIn(all, 1)).toBe(1);
    expect(peopleStillIn(all, 2)).toBe(2);
  });
});
