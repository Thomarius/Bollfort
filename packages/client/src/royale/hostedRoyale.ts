import { RoyaleProgressSchema, type RoyaleProgress } from '@bollfort/protocol';

import { store, stored } from '../storage.js';

/**
 * The battle royale this page left while it ran: its room lives on for everyone still in, so the
 * menu says so and offers the way back in. Kept for the tab by the room's code and the seat's
 * token, as a campaign room's seat is (`campaignSeat.ts`); forgotten as the page goes back in, or
 * once the game is over.
 *
 * - **The host** (BATTLE_ROYALE §11.6, BRH1), where the room is on this computer's server
 *   (`serverIsHere`): their app runs it, so the line says to keep it open.
 * - **A guest** (2026-12-09, the user's: coming back as in the other modes), outside Steam, where
 *   the room is always on the server the page came from, so the same code, token and progress
 *   reach it. Under Steam a guest's way back is Back to the match (`guestSteamRoyale`).
 */
const KEY = 'bollfort.royaleHosted';

export interface HostedRoyale {
  code: string;
  token: string;
  /** The game's host, whose app runs it; a guest otherwise. */
  host: boolean;
}

export function keepHostedRoyale(kept: HostedRoyale): void {
  store(KEY, `${kept.code}:${kept.token}:${kept.host ? 'host' : 'guest'}`, 'session');
}

export function forgetHostedRoyale(): void {
  store(KEY, '', 'session');
}

/** The game left, or null where none is kept. One kept before guests were is the host's. */
export function keptHostedRoyale(): HostedRoyale | null {
  const match = /^([A-Z0-9]{4,12}):([a-z0-9]{1,40})(?::(host|guest))?$/.exec(
    stored(KEY, 'session') ?? '',
  );
  if (match === null) return null;
  return { code: match[1] as string, token: match[2] as string, host: match[3] !== 'guest' };
}

/**
 * Whether a page leaving a running game keeps it for the menu's way back: outside Steam anyone,
 * the room being on the page's own server; under Steam the host alone, whose app runs it, a
 * guest coming back by Back to the match instead.
 */
export function keepsLeftRoyale(facts: { steam: boolean; host: boolean; serverHere: boolean }): {
  keep: boolean;
  host: boolean;
} {
  const host = facts.host && facts.serverHere;
  return { keep: !facts.steam || host, host };
}

/**
 * Whether the server this page talks to runs on this computer: the desktop app's own, under Steam
 * or not, or `npm start` here. Only then is a room the host made the host's to keep alive — a page
 * at another machine's server leaves its game in that machine's keeping.
 */
export function serverIsHere(hostname: string = globalThis.location.hostname): boolean {
  return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
}

/** The left game's progress from this page's server; not running where it cannot say. */
export async function hostedProgress(code: string): Promise<RoyaleProgress> {
  try {
    const response = await fetch(`/api/royale?code=${encodeURIComponent(code)}`, {
      cache: 'no-store',
    });
    const parsed = RoyaleProgressSchema.safeParse(await response.json());
    if (parsed.success) return parsed.data;
  } catch {
    // No server, or an older one: nothing to say.
  }
  return { running: false, round: 0, stillIn: 0 };
}
