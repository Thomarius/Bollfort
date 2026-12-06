import { PROTOCOL_VERSION, type ServerMessage } from '@bollfort/protocol';
import type { TowerVariant } from '@bollfort/config';

import { ServerConnection } from '../net/connection.js';
import type { NetworkReading } from '../network.js';
import { runSession } from '../matchScreen.js';
import { DEFAULT_SETTINGS, type Setup } from '../session.js';
import type { LookChoices } from '../looks.js';
import { RoyaleClient } from './royaleClient.js';
import { royaleSession } from './royaleSession.js';
import { dialRooms, stopRooms } from './workerDial.js';

/** A battle royale to play: its table, and whether on a server or on this computer. */
export interface RoyaleTable {
  /** On the server the page came from; otherwise this computer's rooms' worker. */
  online: boolean;
  name: string;
  players: number;
  levels: { min: number; max: number };
  specials: boolean;
  /** The person's tower, where towers are played. */
  special: TowerVariant | null;
  styles: LookChoices;
  isPublic: boolean;
}

/** One try for the rooms' worker: it is on this computer, and there is nothing to wait out. */
const ONCE = { delaysMs: [0], tries: 1 };

/**
 * A battle royale begun from a table set on this page (BR6): a room made — on the server, or in
 * this computer's rooms' worker, the same room and the same messages either way — the table set,
 * started, and the match screen opened on the person's own board once it comes.
 */
export async function playRoyale(table: RoyaleTable): Promise<() => void> {
  const connection = table.online
    ? new ServerConnection(ServerConnection.defaultUrl())
    : new ServerConnection('rooms:', ONCE, dialRooms);
  await connection.connect();
  const client = new RoyaleClient(connection);
  const heard = new Promise<void>((resolve, reject) => {
    connection.onMessage((message: ServerMessage) => {
      client.receive(message);
      if (message.type === 'welcome' && !client.ready) {
        connection.send({
          type: 'royaleConfigure',
          players: table.players,
          levels: table.levels,
          specials: table.specials,
        });
        connection.send({ type: 'special', special: table.special });
        connection.send({ type: 'start' });
      }
      if (message.type === 'error') reject(new Error(message.message));
      if (client.ready) resolve();
    });
    connection.onLost(() => reject(new Error('the room was lost')));
  });
  connection.rejoinWhile(() => client.ready && !client.finished);
  connection.send({
    type: 'create',
    protocol: PROTOCOL_VERSION,
    name: table.name,
    players: 2,
    public: table.isPublic,
    mode: 'royale',
    ...(connection.browserId === null ? {} : { browserId: connection.browserId }),
  });
  await heard;
  const network = (): NetworkReading | null =>
    table.online
      ? {
          latencyMs: connection.latencyMs,
          behind: 0,
          desynced: client.desynced,
          link: connection.lost
            ? 'lost'
            : connection.state === 'reconnecting'
              ? 'reconnecting'
              : 'open',
        }
      : null;
  const setup: Setup = {
    seats: [null],
    seed: client.game?.seed ?? 0,
    styles: table.styles,
    name: table.name,
    settings: DEFAULT_SETTINGS,
  };
  return runSession(
    royaleSession(client, connection, network, () => {
      if (!table.online) stopRooms();
    }),
    setup,
  );
}
