import type { ServerMessage } from '@bollfort/protocol';

import type { RetryPolicy, ServerConnection } from '../net/connection.js';
import type { Dial } from '../net/transport.js';
import type { RoyaleClient } from './royaleClient.js';

/**
 * A battle royale's hand-over as a page takes part in it (docs/BATTLE_ROYALE.md §11.5, BRH4): the
 * successor's page passes the room's save to its app and tells the room whether the app runs it;
 * every page, told the room has moved, follows it there — the successor's to its own app's server,
 * everyone else's over Steam's links to the new host — keeping its match screen. DOM-free, so the
 * transport suite drives it over a fake Steam as the lobby does.
 */
export interface HandoverWays {
  /** This player's Steam ID: a move to it is a move to this app's own server. */
  steamId: string;
  /** The name a join carries. */
  name: string;
  /** This app's own server. */
  home: { url: string; dial: Dial; policy: RetryPolicy };
  /** Another player's app, its address their Steam ID. */
  away: { dial: Dial; policy: RetryPolicy };
  /** Asks this app to run the game from the save; whether it does. */
  adopt(save: string): Promise<{ ok: boolean }>;
}

/**
 * After the client has heard `message`: the save, once whole, passed to the app and the answer
 * sent; the room followed once it has moved. Without `ways` — no Steam, no app to run it — the
 * offer is refused at once. Where the room moved to, or null.
 */
export function takePartInHandover(
  message: ServerMessage,
  client: RoyaleClient,
  connection: ServerConnection,
  ways: HandoverWays | null,
): { code: string; host: string } | null {
  if (message.type === 'royaleHandover') {
    const save = client.takeHandover();
    if (save === null) return null;
    if (ways === null) {
      client.answerHandover(false);
      return null;
    }
    ways
      .adopt(save)
      .then((answer) => client.answerHandover(answer.ok))
      .catch(() => client.answerHandover(false));
    return null;
  }
  if (message.type !== 'royaleMoved') return null;
  const to = client.takeMove();
  if (to === null || ways === null) return null;
  const { url, dial, policy } =
    to.host === ways.steamId ? ways.home : { url: to.host, ...ways.away };
  connection.moveTo(url, dial, policy, ways.name);
  return to;
}
