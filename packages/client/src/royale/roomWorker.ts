import { defaultConfigBundle } from '@bollfort/config';
import { Gateway, type Session } from '@bollfort/server/gateway';
import { RoomManager } from '@bollfort/server/rooms';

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
// A battle royale's bots think in workers of their own, where this one may start them (BR7).
const rooms = new RoomManager(
  bundle,
  undefined,
  undefined,
  undefined,
  undefined,
  webBotWorkers(bundle.royale.workers),
);
const gateway = new Gateway(bundle, rooms);
const sessions = new Map<number, Session>();

const post = (message: FromRoom): void => scope.postMessage(message);

scope.onmessage = (event) => {
  const message = event.data;
  if ('open' in message) {
    const link = message.link;
    sessions.set(
      link,
      gateway.accept({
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
  rooms.update(now - last);
  last = now;
}, tickMs);
