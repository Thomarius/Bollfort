import { RoyaleProgressSchema, type RoyaleProgress } from '@bollfort/protocol';

import { store, stored } from '../storage.js';

/**
 * The battle royale this page hosted and left while it ran (BATTLE_ROYALE §11.6, BRH1): its room
 * lives on in this computer's server for everyone still in, so the menu says so and offers the way
 * back in. Kept for the tab by the room's code and the seat's token, as a campaign room's seat is
 * (`campaignSeat.ts`); forgotten as the page goes back in, or once the game is over.
 */
const KEY = 'bollfort.royaleHosted';

export interface HostedRoyale {
  code: string;
  token: string;
}

export function keepHostedRoyale(kept: HostedRoyale): void {
  store(KEY, `${kept.code}:${kept.token}`, 'session');
}

export function forgetHostedRoyale(): void {
  store(KEY, '', 'session');
}

/** The game left, or null where none is kept. */
export function keptHostedRoyale(): HostedRoyale | null {
  const match = /^([A-Z0-9]{4,12}):([a-z0-9]{1,40})$/.exec(stored(KEY, 'session') ?? '');
  return match === null ? null : { code: match[1] as string, token: match[2] as string };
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
