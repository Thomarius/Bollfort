// A worker thread's TypeScript from source (`nodeWorkerTransport`): tsx's loader registered from
// inside the thread, then the worker imported. Under Node 24.8 and tsx 4.23 a thread given
// `--import tsx`, or inheriting it, loads its entry but resolves none of its `./x.js` imports to
// their `.ts`, so the bots' workers never started from source and the room took their boards
// (2026-12-08); registered here, they do. Never part of a build, whose worker is a bundle.
import { workerData } from 'node:worker_threads';

import { register } from 'tsx/esm/api';

register();
await import(workerData.entry);
