import { RoyaleBotWorker } from '@bollfort/server/royaleBots/worker';
import type { FromBotWorker, ToBotWorker } from '@bollfort/server/royaleBots';

/**
 * A battle royale's bots' worker on this computer (BR7, W4): a Web Worker started by the rooms'
 * worker (`roomWorker.ts`), as a server starts a thread. All of its work is `RoyaleBotWorker`'s;
 * this only carries the messages.
 */
/** Typed with a scope of its own, since the client's types are the page's (as `botWorker.ts`). */
interface WorkerScope {
  onmessage: ((event: { data: ToBotWorker }) => void) | null;
  postMessage(message: FromBotWorker): void;
}
const scope = globalThis as unknown as WorkerScope;
const worker = new RoyaleBotWorker();
scope.onmessage = (event) => {
  const answer = worker.handle(event.data);
  if (answer !== null) scope.postMessage(answer);
};
