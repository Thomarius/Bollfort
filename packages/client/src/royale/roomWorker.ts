import { defaultConfigBundle } from '@bollfort/config';
import { Gateway, type Session } from '@bollfort/server/gateway';
import { RoomManager } from '@bollfort/server/rooms';
import { hostPlayerLimit } from '@bollfort/server/royaleBots';

import { webBotWorkers } from './botWorkers.js';
import type { FromRoom, ToRoom } from './workerDial.js';

/**
 * A battle royale against bots on this computer (docs/BATTLE_ROYALE.md BR6): the server's own
 * gateway and rooms in a worker, so the page plays it as it plays a room online — its board's
 * snapshot and commits — and the coordinator and every bot think off the page's thread. Each
 * link the page dials is a session here; the rooms outlive them, so a page rejoining for a
 * desync finds its seat as it would on a server.
 */
/** Typed with a scope of its own, since the client's types are the page's (as `botWorker.ts`). */
interface WorkerScope {
  onmessage: ((event: { data: ToRoom }) => void) | null;
  postMessage(message: FromRoom): void;
}
const scope = globalThis as unknown as WorkerScope;
const bundle = defaultConfigBundle;
/**
 * The rooms, made as the page says what machine this is, its first word: a battle royale here
 * takes as many players as this computer's cores carry, a Steam Deck 32 (`hostPlayerLimit`,
 * 2026-12-09). Its bots think in workers of their own, where this one may start them (BR7).
 */
let rooms: RoomManager | null = null;
let gateway: Gateway | null = null;
const sessions = new Map<number, Session>();

function open(steamDeck: boolean): Gateway {
  const cores = typeof navigator === 'undefined' ? 0 : (navigator.hardwareConcurrency ?? 0);
  rooms = new RoomManager(
    bundle,
    undefined,
    undefined,
    undefined,
    undefined,
    webBotWorkers(bundle.royale.workers),
    undefined,
    undefined,
    hostPlayerLimit(bundle.royale, cores, steamDeck),
  );
  gateway = new Gateway(bundle, rooms);
  return gateway;
}

const post = (message: FromRoom): void => scope.postMessage(message);

scope.onmessage = (event) => {
  const message = event.data;
  if ('machine' in message) {
    open(message.machine.steamDeck);
  } else if ('open' in message) {
    // The machine is always said first (`workerDial`); the rooms made anyway, should it not be.
    const accepting = gateway ?? open(false);
    const link = message.link;
    sessions.set(
      link,
      accepting.accept({
        send: (text) => post({ link, text }),
        close: () => {
          sessions.get(link)?.closed();
          sessions.delete(link);
          post({ link, closed: true });
        },
      }),
    );
  } else if ('text' in message) {
    sessions.get(message.link)?.receive(message.text);
  } else {
    sessions.get(message.link)?.closed();
    sessions.delete(message.link);
  }
};

const tickMs = 1000 / bundle.ruleset.tickRateHz;
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  rooms?.update(now - last);
  last = now;
}, tickMs);
