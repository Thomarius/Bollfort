import type { Seat } from '@bollfort/protocol';
import { describe, expect, it } from 'vitest';

import { pausableOnline } from './pausePrefs.js';

function seat(playerId: number, connected: boolean, isBot = false): Seat {
  return { playerId, name: `P${playerId}`, isBot, connected, ready: true, special: null };
}

describe('pausableOnline', () => {
  it('pauses anything with the switch on', () => {
    expect(pausableOnline(true, [seat(0, true), seat(1, true), seat(2, true)])).toBe(true);
  });

  it('with it off, pauses for one person alone, and not for two', () => {
    expect(pausableOnline(false, [seat(0, true)])).toBe(true);
    expect(pausableOnline(false, [seat(0, true), seat(1, true)])).toBe(false);
  });

  it('counts the people connected now: one whose seat a bot plays is gone', () => {
    // Bo dropped: his seat is held, his bot plays it, and Ada is alone at the table.
    expect(pausableOnline(false, [seat(0, true), seat(1, false)])).toBe(true);
    // The host watching their bot still counts.
    expect(pausableOnline(false, [seat(0, true, true), seat(1, true)])).toBe(false);
  });
});
