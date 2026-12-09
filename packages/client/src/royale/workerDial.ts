import { onSteamDeck } from '../host.js';
import type { Dial } from '../net/transport.js';

/**
 * What the page says to the rooms' worker: first the machine it runs on, which bounds a battle
 * royale's players (`hostPlayerLimit`), then everything by link.
 */
export type ToRoom =
  | { machine: { steamDeck: boolean } }
  | { link: number; open: true }
  | { link: number; text: string }
  | { link: number; close: true };
/** What the rooms' worker says back. */
export type FromRoom = { link: number; text: string } | { link: number; closed: true };

/**
 * Links to the rooms' worker (`roomWorker.ts`), a server on this computer: one worker for the page,
 * made at the first dial, each dial a session in it — so a rejoin, which drops its link and dials
 * again, finds the room it left. `stopRooms` ends it, the game left.
 */
let worker: Worker | null = null;
let nextLink = 0;
const links = new Map<number, Parameters<Dial>[1]>();

function roomsWorker(): Worker {
  if (worker !== null) return worker;
  // Written out whole, so Vite sees the worker and bundles it as one of its own.
  const made = new Worker(new URL('./roomWorker.ts', import.meta.url), { type: 'module' });
  made.onmessage = (event: MessageEvent<FromRoom>) => {
    const message = event.data;
    const events = links.get(message.link);
    if (events === undefined) return;
    if ('text' in message) events.message(message.text);
    else {
      links.delete(message.link);
      events.close();
    }
  };
  made.onerror = (error) => {
    console.error('The rooms’ worker failed.', error);
    for (const events of links.values()) {
      events.error();
      events.close();
    }
    links.clear();
  };
  // Its cores it counts itself; whether it is a Steam Deck only the app's bridge says.
  made.postMessage({ machine: { steamDeck: onSteamDeck() } } satisfies ToRoom);
  worker = made;
  return made;
}

export const dialRooms: Dial = (_address, events) => {
  const room = roomsWorker();
  const link = nextLink++;
  links.set(link, events);
  room.postMessage({ link, open: true } satisfies ToRoom);
  // Never from inside the dial itself (`LinkEvents`): the caller holds the link first.
  queueMicrotask(() => {
    if (links.has(link)) events.open();
  });
  return {
    send: (text) => room.postMessage({ link, text } satisfies ToRoom),
    close: () => {
      if (!links.delete(link)) return;
      room.postMessage({ link, close: true } satisfies ToRoom);
    },
  };
};

/** The rooms' worker ended, with every room in it: the game on this computer left. */
export function stopRooms(): void {
  worker?.terminate();
  worker = null;
  links.clear();
}
