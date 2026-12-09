import { Bot } from '@bollfort/ai';
import { defaultConfigBundle, type ConfigBundle } from '@bollfort/config';
import { PROTOCOL_VERSION, type ServerMessage } from '@bollfort/protocol';
import { Gateway } from '@bollfort/server/gateway';
import { RoomManager } from '@bollfort/server/rooms';
import type { Royale } from '@bollfort/royale';
import { Rng, hashMatchState } from '@bollfort/sim';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ServerConnection, type RetryPolicy } from '../net/connection.js';
import { FakeNetwork } from '../net/fakeNetwork.js';
import { FakeSteam } from '../net/fakeSteam.js';
import { takePartInHandover } from './handover.js';
import { RoyaleClient } from './royaleClient.js';

/**
 * A battle royale handed over over Steam (docs/BATTLE_ROYALE.md §11.5, BRH4): three machines, each
 * an app with its own server reached by its own page locally and by the others' over a fake Steam,
 * as the Steam build has them. The host's page sits idle and soon goes out; the two guests are
 * played by bots on their own pages, their moves crossing the links as a person's do. The room is
 * handed to one of them and every page follows it there, the game played out exactly to its end.
 */

const ADA = '76561198000000001';
const BO = '76561198000000002';
const CY = '76561198000000003';

const TICK_MS = 1000 / defaultConfigBundle.ruleset.tickRateHz;
/** Rejoining under Steam runs for as long as the game does (S3.2). */
const RETRY: RetryPolicy = { delaysMs: [500, 1000, 2000, 4000, 5000], tries: 200 };

/** A small game: battlefields of three, the cut from round 2, six players. */
const BUNDLE: ConfigBundle = {
  ...defaultConfigBundle,
  royale: {
    ...defaultConfigBundle.royale,
    battlefieldMax: 3,
    graceRounds: 1,
    room: { ...defaultConfigBundle.royale.room, players: 6, levels: { min: 4, max: 6 } },
  },
};

interface App {
  steamId: string;
  rooms: RoomManager;
  /** Its own page's way to its server, on the machine itself, with its Steam ID. */
  home: FakeNetwork;
}

interface Page {
  name: string;
  app: App;
  connection: ServerConnection;
  client: RoyaleClient;
  bot: Bot | null;
  /** The board the bot was made for. */
  botBoard: number;
  rng: Rng;
  plays: boolean;
  moves: { code: string; host: string }[];
  /** The leaderboard's moment as the first move was heard, and once the new room's standings came. */
  latestAt: number[];
  /** Moved, the new room's standings not yet heard. */
  awaitingStandings: boolean;
  readyFor: number;
  heard: ServerMessage[];
}

describe('a battle royale handed over over Steam (BRH4)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // Async, so that the app's answer — a promise, as the bridge's is — is heard between ticks.
  it('follows the room to the successor on every page, exactly, to the end', async () => {
    const steam = new FakeSteam(undefined, 3);
    const apps = [ADA, BO, CY].map((steamId): App => {
      const rooms = new RoomManager(
        BUNDLE,
        steamId.length,
        undefined,
        () => null,
        true,
        undefined,
        true,
      );
      const gateway = new Gateway(BUNDLE, rooms);
      const accept = gateway.accept.bind(gateway);
      steam.machine(steamId, accept);
      const home = new FakeNetwork((peer) => accept(peer, steamId), {
        latencyMs: 0,
        jitterMs: 0,
      });
      return { steamId, rooms, home };
    });
    const appOf = (steamId: string): App => apps.find((a) => a.steamId === steamId) as App;

    const page = (name: string, app: App, host: App, plays: boolean): Page => {
      const local = app === host;
      const connection = new ServerConnection(
        local ? 'local' : host.steamId,
        RETRY,
        local ? app.home.dial : steam.dialAny(app.steamId),
      );
      const client = new RoyaleClient(connection);
      const p: Page = {
        name,
        app,
        connection,
        client,
        bot: null,
        botBoard: -1,
        rng: new Rng(name.charCodeAt(0)),
        plays,
        moves: [],
        latestAt: [],
        awaitingStandings: false,
        readyFor: -1,
        heard: [],
      };
      const ways = {
        steamId: app.steamId,
        name,
        home: { url: 'local', dial: app.home.dial, policy: RETRY },
        away: { dial: steam.dialAny(app.steamId), policy: RETRY },
        adopt: (save: string) => {
          const adopted = app.rooms.adoptRoyale(save);
          return Promise.resolve({ ok: 'room' in adopted });
        },
      };
      connection.onMessage((message) => {
        p.heard.push(message);
        client.receive(message);
        if (message.type === 'royaleMoved' && p.latestAt.length === 0) {
          p.latestAt.push(client.latestAt);
          p.awaitingStandings = true;
        } else if (message.type === 'standings' && p.awaitingStandings) {
          p.latestAt.push(client.latestAt);
          p.awaitingStandings = false;
        }
        const to = takePartInHandover(message, client, connection, ways);
        if (to !== null) p.moves.push(to);
      });
      connection.rejoinWhile(() => client.ready && !client.over);
      void connection.connect().catch(() => undefined);
      return p;
    };

    const [ada, bo, cy] = apps as [App, App, App];
    const pages: Page[] = [page('Ada', ada, ada, false)];
    const pass = async (ms: number): Promise<void> => {
      for (let left = ms; left > 0; left -= TICK_MS) {
        for (const app of apps) app.rooms.update(TICK_MS);
        await vi.advanceTimersByTimeAsync(TICK_MS);
        for (const p of pages) {
          const client = p.client;
          if (!client.ready) continue;
          client.takeBoard();
          client.advance(TICK_MS);
          const state = client.state;
          // Ready for each battlefield at once, as a page whose looks are made.
          if (state.round > p.readyFor && !client.out) {
            p.readyFor = state.round;
            client.sayReady(state.round);
          }
          if (!p.plays || client.finished) continue;
          if (p.bot === null || p.botBoard !== client.boardId) {
            p.bot = new Bot(client.humanPlayer, undefined, BUNDLE.ai, undefined, {
              plansAhead: false,
            });
            p.botBoard = client.boardId;
          }
          const action = p.bot.think(state, p.rng);
          if (action !== null) client.submit(action);
        }
      }
    };

    // Ada's room, Bo and Cy joining it over Steam.
    pages[0]!.connection.send({
      type: 'create',
      protocol: PROTOCOL_VERSION,
      name: 'Ada',
      players: 2,
      public: false,
      mode: 'royale',
    });
    await pass(500);
    const welcome = pages[0]!.heard.find((m) => m.type === 'welcome');
    if (welcome?.type !== 'welcome') throw new Error('Ada was never welcomed');
    const code = welcome.code;
    for (const [name, app] of [
      ['Bo', bo],
      ['Cy', cy],
    ] as const) {
      const guest = page(name, app, ada, true);
      pages.push(guest);
      guest.connection.joinRoom(name, code);
    }
    await pass(6000);
    pages[0]!.connection.send({ type: 'royaleConfigure', players: 6 });
    for (const guest of pages.slice(1)) guest.connection.send({ type: 'ready', ready: true });
    await pass(500);
    pages[0]!.connection.send({ type: 'start' });

    /** The room where it runs now: in whichever app has it, not moved away. */
    /** What the test reads of a battle royale's room (`RoyaleRoom`, not exported by the server). */
    type Held = { moved: boolean; royale: Royale | null };
    const held = (app: App): Held | null => {
      const room = app.rooms.get(code);
      return room !== undefined && 'moved' in room ? (room as unknown as Held) : null;
    };
    const liveRoom = (): Held | null => {
      for (const app of apps) {
        const room = held(app);
        if (room !== null && !room.moved) return room;
      }
      return null;
    };
    const mismatches: string[] = [];
    /** Boards compared after the move, page by page. */
    const compared = new Map<string, number>();
    for (let second = 0; second < 1800 && !pages.every((p) => p.client.over); second++) {
      await pass(1000);
      const room = liveRoom();
      const game = room?.royale ?? null;
      if (game === null) continue;
      for (const p of pages) {
        if (!p.client.ready || p.connection.state !== 'open') continue;
        const board = game.boards.find((b) => b.id === p.client.boardId);
        if (board === undefined) continue;
        // Compared at the same tick: the page may be a few ticks behind its room.
        if (p.client.state.tick !== board.state.tick) continue;
        if (p.moves.length > 0) compared.set(p.name, (compared.get(p.name) ?? 0) + 1);
        if (hashMatchState(p.client.state) !== hashMatchState(board.state)) {
          mismatches.push(`${p.name}@${board.state.tick}`);
        }
      }
    }

    // Handed over from Ada's app, every page following to the same new host.
    expect(pages.every((p) => p.client.over)).toBe(true);
    const moved = pages[0]!.moves[0];
    expect(moved).toBeDefined();
    expect([BO, CY]).toContain(moved?.host);
    for (const p of pages) expect(p.moves[0]).toEqual(moved);
    expect(held(ada)?.moved).toBe(true);
    expect(appOf(moved!.host).rooms.get(code)).toBeDefined();
    // The successor's page on its own app, the others over Steam, none out of step.
    for (const p of pages) {
      expect({ page: p.name, resyncs: p.client.resyncCount }).toEqual({ page: p.name, resyncs: 0 });
      expect({ page: p.name, lost: p.connection.lost }).toEqual({ page: p.name, lost: false });
    }
    expect(mismatches).toEqual([]);
    // Every page's board checked against the new room's, many times over.
    for (const p of pages) expect(compared.get(p.name) ?? 0).toBeGreaterThan(10);
    // The leaderboard's moment kept through the move: the standings sent again were not news.
    for (const p of pages) {
      expect(p.latestAt).toHaveLength(2);
      expect({ page: p.name, at: p.latestAt[1] }).toEqual({ page: p.name, at: p.latestAt[0] });
    }
  }, 300_000);
});
