import { store, stored } from './storage.js';

/**
 * The co-op campaign's room a teammate holds a seat in, for the menu's **Back to the room**
 * (co-op session, 2026-12-05: a guest who left could not get back in — the room, its seats all
 * held, was not in Find a game, and the menu had no way back). The room holds a teammate's seat
 * until the host frees it (CAMPAIGN §13); the seat's token is the lobby's, kept beside this for
 * the same tab (`bollfort.seat`). Written while a teammate sits in the room, forgotten as they
 * become its host, are removed, or the room ends or turns them away.
 *
 * Under Steam the room is found by its host's Steam ID instead (`steam/backToMatch.ts`).
 */
const KEY = 'bollfort.campaignRoom';

export function keepCampaignRoom(code: string): void {
  store(KEY, code, 'session');
}

export function forgetCampaignRoom(): void {
  store(KEY, '', 'session');
}

/** The room's code, or null where none is held. */
export function keptCampaignRoom(): string | null {
  const code = stored(KEY, 'session');
  return code === null || !/^[A-Z0-9]{4,12}$/.test(code) ? null : code;
}
