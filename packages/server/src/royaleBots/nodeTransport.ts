import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

import type { RoyaleConfig } from '@bollfort/config';

import { botWorkerCount, type BotTransport } from './driver.js';
import type { FromBotWorker } from './protocol.js';

/**
 * The bots' worker's code: the TypeScript beside this file where the server runs from source
 * (tsx, whose loader a worker thread inherits), or the bundle the build writes beside `main.js`
 * (`build.js`), where this file is bundled into `main.js` itself.
 */
export const BOT_WORKER_URL = import.meta.url.endsWith('.ts')
  ? new URL('./nodeWorker.ts', import.meta.url)
  : // In the packaged desktop app the bundle is kept out of the archive (`asarUnpack`), as a
    // thread is not to be counted on to load its code from inside one.
    new URL(
      new URL('./royaleBotWorker.js', import.meta.url).href.replace(
        '/app.asar/',
        '/app.asar.unpacked/',
      ),
    );

/** A bots' worker on a Node worker thread. */
export function nodeWorkerTransport(url: URL = BOT_WORKER_URL): BotTransport {
  // From source with no TypeScript loader in this process (as under vitest), the worker is given
  // tsx's; under tsx it inherits it.
  const loader =
    url.pathname.endsWith('.ts') && !process.execArgv.some((arg) => arg.includes('tsx'));
  const worker = new Worker(url, loader ? { execArgv: ['--import', 'tsx'] } : {});
  let ended = false;
  return {
    post(message) {
      worker.postMessage(message);
    },
    listen(onMessage, onError) {
      worker.on('message', (message: FromBotWorker) => onMessage(message));
      worker.on('error', (error: unknown) => onError(`the thread failed: ${String(error)}`));
      worker.on('exit', (code) => {
        if (!ended) onError(`the thread ended, code ${code}`);
      });
    },
    terminate() {
      ended = true;
      void worker.terminate();
    },
  };
}

/**
 * The bots' workers a battle royale's room is given on this machine (`royale.workers`): one per
 * sixteen players or so, as many as its cores allow beside the server's own thread and a page's —
 * the host's, playing on the same machine, as with the desktop app and `npm start` (a dedicated
 * server gives up a worker it could have had).
 */
export function nodeBotWorkers(
  workers: RoyaleConfig['workers'],
  cores: number = availableParallelism(),
): (players: number) => BotTransport[] {
  return (players) =>
    Array.from({ length: botWorkerCount(players, workers, cores - 2) }, () =>
      nodeWorkerTransport(),
    );
}
