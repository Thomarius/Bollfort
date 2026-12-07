import type { RoyaleConfig } from '@bollfort/config';
import { botWorkerCount, type BotTransport } from '@bollfort/server/royaleBots';

/**
 * A battle royale's bots' workers on this computer (BR7, W4): Web Workers started from the rooms'
 * worker, nested, as the server starts threads (`nodeBotWorkers`) — one per sixteen players or
 * so, as many as the cores allow beside the page's thread and the rooms' worker's own. None where
 * a worker may not start one: every bot then thinks in the rooms' worker, on its one budget.
 */
export function webBotWorkers(
  workers: RoyaleConfig['workers'],
): (players: number) => BotTransport[] {
  return (players) => {
    if (typeof Worker !== 'function') return [];
    const cores = typeof navigator === 'undefined' ? 0 : (navigator.hardwareConcurrency ?? 0);
    const count = botWorkerCount(players, workers, cores - 2);
    const made: BotTransport[] = [];
    for (let i = 0; i < count; i++) {
      const transport = webWorkerTransport();
      if (transport === null) break;
      made.push(transport);
    }
    return made;
  };
}

function webWorkerTransport(): BotTransport | null {
  let worker: Worker;
  try {
    // Written out whole, so Vite sees the worker and bundles it as one of its own.
    worker = new Worker(new URL('./royaleBotWorker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    console.warn('A battle royale’s bots in the rooms’ worker: no worker could be made.', error);
    return null;
  }
  return {
    post: (message) => worker.postMessage(message),
    listen: (onMessage, onError) => {
      worker.addEventListener('message', (event: MessageEvent) => onMessage(event.data));
      worker.addEventListener('messageerror', () =>
        onError('a message from the worker could not be read'),
      );
      worker.addEventListener('error', (event: ErrorEvent) => {
        // A module that will not load says so here too; its default is a console line.
        event.preventDefault();
        onError(`the worker failed: ${event.message || 'it could not be loaded'}`);
      });
    },
    terminate: () => worker.terminate(),
  };
}
