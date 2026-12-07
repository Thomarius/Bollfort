import { parentPort } from 'node:worker_threads';

import { RoyaleBotWorker } from './botWorker.js';
import type { ToBotWorker } from './protocol.js';

/**
 * A battle royale's bots' worker on a Node worker thread (BR7): the server's, and the desktop
 * app's own server. All of its work is `RoyaleBotWorker`'s; this only carries the messages.
 * Bundled for a build as `royaleBotWorker.js` beside the server's `main.js`.
 */
const port = parentPort;
if (port === null) throw new Error('the bots’ worker is a worker thread');
const worker = new RoyaleBotWorker();
port.on('message', (message: ToBotWorker) => {
  const answer = worker.handle(message);
  if (answer !== null) port.postMessage(answer);
});
