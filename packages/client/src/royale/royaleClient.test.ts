import { Bot } from '@bollfort/ai';
import { defaultConfigBundle } from '@bollfort/config';
import { decodeServerMessage, encode, type ClientMessage } from '@bollfort/protocol';
import { RoomManager } from '@bollfort/server/rooms';
import { Rng, hashMatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import type { ServerConnection } from '../net/connection.js';
import { RoyaleClient } from './royaleClient.js';

/** A small game: battlefields of three, the cut from round 2. */
const bundle = {
  ...defaultConfigBundle,
  royale: { ...defaultConfigBundle.royale, battlefieldMax: 3, graceRounds: 1 },
};

describe('a battle royale played by a page', () => {
  it("plays the person's board from its snapshots and commits, swapped when the screen takes it", () => {
    const rooms = new RoomManager(bundle, 7);
    const room = rooms.createRoyale(false);
    if (room === null) throw new Error('no room');
    // The page's end of the wire: everything over JSON, as a socket or the worker carries it.
    let client: RoyaleClient | null = null;
    const link = {
      id: 'page',
      send: (message: Parameters<RoyaleClient['receive']>[0]) => {
        const heard = decodeServerMessage(encode(message));
        if (heard === null) throw new Error(`refused: ${message.type}`);
        client?.receive(heard);
      },
      close: () => {},
    };
    const connection = {
      send: (message: ClientMessage) => room.handle(link, message),
      rejoin: () => {
        throw new Error('a rejoin: the page fell out of step');
      },
    } as unknown as ServerConnection;
    client = new RoyaleClient(connection);
    room.join(link, 'Ada');
    room.handle(link, { type: 'royaleConfigure', players: 6, levels: { min: 4, max: 6 } });
    room.handle(link, { type: 'start' });
    const page = client;
    expect(page.ready).toBe(true);
    expect(page.kind).toBe('home');
    expect(page.standings?.next?.flat().sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);

    let bot = new Bot(page.humanPlayer, undefined, undefined, undefined, { plansAhead: false });
    const rng = new Rng(1);
    const kinds: string[] = [];
    let waited = 0;
    for (let frame = 0; frame < 100_000 && !page.finished; frame++) {
      if (page.pendingBoard !== null && ++waited >= 5) {
        waited = 0;
        expect(page.takeBoard()).toBe(true);
        kinds.push(page.kind);
        bot = new Bot(page.humanPlayer, undefined, undefined, undefined, { plansAhead: false });
      }
      if (page.pendingBoard === null) {
        const action = bot.think(page.state, rng);
        if (action !== null) page.submit(action);
      }
      room.update(1000 / 30);
      page.advance(1000 / 30);
      // Once taken and caught up, the page's board is the room's, hash for hash.
      const where = room.royale?.seatOf(page.you) ?? null;
      if (
        where !== null &&
        page.pendingBoard === null &&
        where.board.state.tick === page.state.tick
      ) {
        expect(hashMatchState(page.state)).toBe(hashMatchState(where.board.state));
      }
    }
    expect(page.finished).toBe(true);
    expect(page.desynced).toBe(false);
    expect(kinds[0]).toBe('battlefield');
    expect(kinds).toContain('home');
    expect(page.standings?.players[page.you]?.place).not.toBeNull();
  }, 180_000);
});
