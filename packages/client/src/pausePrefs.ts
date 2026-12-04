import type { Seat } from '@bollfort/protocol';

import { store, stored } from './storage.js';

/**
 * The pause switch (the user's, 2026-12-04): a room's host chooses whether a match of two people
 * or more may be paused. The switch is remembered as this host last set it, in whichever room —
 * a single match's, a tournament's, a campaign's — and a new room of theirs opens with it.
 * Off until a host first turns it on: a public room has no pause to be held up by.
 */

const KEY = 'bollfort.pauses';

export function preferredPauses(): boolean {
  return stored(KEY) === '1';
}

export function savePauses(on: boolean): void {
  store(KEY, on ? '1' : '0');
}

/**
 * Whether this page may ask its room for a pause: the switch on, or one person at the table.
 * The server counts too — a person dropped and still within the grace before their bot takes
 * over is one more there, unseen here — and refuses what it does not take; the menu opens
 * either way, and says whether the match goes on, so a guess wrong this way costs nothing.
 */
export function pausableOnline(pauses: boolean, seats: readonly Seat[]): boolean {
  return pauses || seats.filter((seat) => seat.connected).length <= 1;
}
