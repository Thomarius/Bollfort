import { Bot } from '@bollfort/ai';
import { defaultConfigBundle } from '@bollfort/config';
import { decodeServerMessage, encode, type ClientMessage } from '@bollfort/protocol';
import { RoomManager } from '@bollfort/server/rooms';
import { Rng, hashMatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import type { ServerConnection } from '../net/connection.js';
import { RoyaleClient } from './royaleClient.js';
import { royaleSession } from './royaleSession.js';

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

  it('watches the player it follows once out, switched at once at any time', () => {
    const rooms = new RoomManager(bundle, 7);
    const room = rooms.createRoyale(false);
    if (room === null) throw new Error('no room');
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
    const game = room.royale;
    if (game === null) throw new Error('no game');
    // Idle, the person soon goes out; following is refused until then.
    page.follow(1);
    expect(page.following).toBe(null);
    for (let frame = 0; frame < 100_000 && !page.out; frame++) {
      if (page.pendingBoard !== null) page.takeBoard();
      room.update(1000 / 30);
      page.advance(1000 / 30);
    }
    expect(page.out).toBe(true);
    expect(page.over).toBe(false);

    const alive = () => game.players.filter((p) => p.out === null).map((p) => p.id);
    let switched = 0;
    let cuts = 0;
    let compared = 0;
    for (let frame = 0; frame < 100_000 && !page.over; frame++) {
      // A new player every 200 frames, and whenever the one watched has gone out.
      const left = alive();
      if (page.following === null || !left.includes(page.following) || frame % 200 === 199) {
        const next = left.find((id) => id !== page.following) ?? left[0];
        if (next !== undefined && next !== page.following) {
          page.follow(next);
          switched++;
        }
      }
      if (page.pendingBoard !== null) {
        if (page.pendingBoard.cut) cuts++;
        page.takeBoard();
      }
      room.update(1000 / 30);
      page.advance(1000 / 30);
      const where = page.following === null ? null : game.seatOf(page.following);
      if (
        where !== null &&
        page.pendingBoard === null &&
        where.board.id === game.boards.find((b) => b.members.join() === page.members.join())?.id &&
        where.board.state.tick === page.state.tick
      ) {
        expect(page.members[page.humanPlayer]).toBe(page.following);
        expect(hashMatchState(page.state)).toBe(hashMatchState(where.board.state));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(100);
    expect(page.over).toBe(true);
    expect(page.desynced).toBe(false);
    expect(switched).toBeGreaterThan(2);
    expect(cuts).toBeGreaterThan(0);
  }, 180_000);
});

describe('a battle royale of duos played by a page', () => {
  it("plays its team's boards, its partner beside it, hash for hash to the end", () => {
    const duos = {
      ...defaultConfigBundle,
      royale: { ...defaultConfigBundle.royale, battlefieldMax: 6, graceRounds: 1 },
    };
    const rooms = new RoomManager(duos, 7);
    const room = rooms.createRoyale(false, true);
    if (room === null) throw new Error('no room');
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
    room.handle(link, { type: 'royaleConfigure', players: 8, levels: { min: 4, max: 6 } });
    room.handle(link, { type: 'start' });
    const page = client;
    expect(page.duos).toBe(true);
    // Ada and her bot partner, on the duo's board side by side.
    expect(page.teammates(page.you)).toEqual([0, 1]);
    expect(page.members).toEqual([0, 1]);
    expect(page.state.players.map((p) => p.team)).toEqual([0, 0]);

    let bot = new Bot(page.humanPlayer, undefined, undefined, undefined, { plansAhead: false });
    const rng = new Rng(1);
    for (let frame = 0; frame < 100_000 && !page.over; frame++) {
      if (page.pendingBoard !== null) {
        expect(page.takeBoard()).toBe(true);
        bot = new Bot(page.humanPlayer, undefined, undefined, undefined, { plansAhead: false });
        // Every board holds the pair, side by side.
        const seats = page.teammates(page.viewer).map((id) => page.members.indexOf(id));
        if (!page.out) expect(seats[1]).toBe((seats[0] as number) + 1);
      }
      if (page.pendingBoard === null && !page.finished) {
        const action = bot.think(page.state, rng);
        if (action !== null) page.submit(action);
      }
      room.update(1000 / 30);
      page.advance(1000 / 30);
      const where = room.royale?.seatOf(page.viewer) ?? null;
      if (
        where !== null &&
        page.pendingBoard === null &&
        where.board.state.tick === page.state.tick
      ) {
        expect(hashMatchState(page.state)).toBe(hashMatchState(where.board.state));
      }
    }
    expect(page.over).toBe(true);
    expect(page.desynced).toBe(false);
    // Places by team: Ada's and her partner's the same.
    const places = page.standings?.players.map((p) => p.place);
    expect(places?.[0]).toBe(places?.[1]);
  }, 180_000);
});

describe("a battle royale's standings on a page (§9.3)", () => {
  it('takes the outs of the last resolution in effect at the release, not before', () => {
    const rooms = new RoomManager(bundle, 7);
    const room = rooms.createRoyale(false);
    if (room === null) throw new Error('no room');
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
    // The person idle: their castle falls at the first resolution.
    let marked: { release: number } | null = null;
    let versionAtMark = 0;
    for (let frame = 0; frame < 100_000 && !page.out; frame++) {
      if (page.pendingBoard !== null) page.takeBoard();
      room.update(1000 / 30);
      page.advance(1000 / 30);
      const latest = page.latest;
      const markedOut = (latest?.players[page.you]?.out ?? null) !== null;
      if (marked === null && markedOut && latest !== null && latest.release !== null) {
        marked = { release: latest.release };
        versionAtMark = page.version;
      }
      if (marked !== null && !page.out) {
        // Marked out in the newest, still in by the standings in effect.
        expect(page.state.tick).toBeLessThan(marked.release);
        expect(page.standings?.players[page.you]?.out ?? null).toBeNull();
        expect(page.finished).toBe(false);
      }
    }
    expect(marked).not.toBeNull();
    expect(page.out).toBe(true);
    expect(page.state.tick).toBeGreaterThanOrEqual(marked?.release ?? Infinity);
    // The page's drawing told of it as it came into effect.
    expect(page.version).toBeGreaterThan(versionAtMark);

    // The board taken down, its tick stands still: the leaderboard goes all the same, for the end
    // card under it to be reached (the users' report, 2026-12-23), and no later round's covers it.
    const royale = royaleSession(page, connection).royale;
    if (royale === undefined || royale === null) throw new Error('no royale');
    expect(royale.leaderboard()).not.toBeNull();
    const rate = page.state.ruleset.tickRateHz;
    const banner = Math.ceil((page.state.ruleset.phases.transitionBannerMs * rate) / 1000);
    const stoodAt = page.state.tick;
    const outRound = page.latest?.round ?? 0;
    for (let frame = 0; frame < banner + 2; frame++) {
      room.update(1000 / 30);
      page.advance(1000 / 30);
    }
    expect(page.state.tick).toBe(stoodAt);
    expect(royale.leaderboard()).toBeNull();
    for (let frame = 0; frame < 20_000 && !page.over; frame++) {
      room.update(1000 / 30);
      page.advance(1000 / 30);
      expect(royale.leaderboard()).toBeNull();
      if ((page.latest?.round ?? 0) > outRound && page.inEffect) break;
    }
    expect(page.latest?.round ?? 0).toBeGreaterThan(outRound);
    // Watch pressed: someone still in is followed, unless the game ended meanwhile.
    royale.watchNow();
    if (!page.over) expect(royale.spectating()?.following ?? null).not.toBeNull();
  }, 120_000);
});

describe("two people of one duo out together (the users' report, 2026-12-23)", () => {
  it('leaves both pages at the end card, and each can watch from there', () => {
    const rooms = new RoomManager(
      { ...bundle, royale: { ...bundle.royale, battlefieldMax: 6 } },
      7,
    );
    const room = rooms.createRoyale(false, true);
    if (room === null) throw new Error('no room');
    const pages = ['Ada', 'Bo'].map((name) => {
      let client: RoyaleClient | null = null;
      const link = {
        id: name,
        // Over JSON, as the wire carries it: the two pages must not share a snapshot's objects.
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
      room.join(link, name);
      return { link, client, connection };
    });
    const [ada, bo] = pages;
    if (ada === undefined || bo === undefined) throw new Error('pages');
    room.handle(bo.link, { type: 'royaleTeam', team: 0 });
    room.handle(bo.link, { type: 'ready', ready: true });
    room.handle(ada.link, { type: 'royaleConfigure', players: 8, levels: { min: 4, max: 6 } });
    room.handle(ada.link, { type: 'start' });
    expect(ada.client.teammates(ada.client.you)).toEqual([0, 1]);
    const frame = (): void => {
      room.update(1000 / 30);
      for (const { client } of pages) {
        if (client.pendingBoard !== null) client.takeBoard();
        client.advance(1000 / 30);
      }
    };
    // Both idle: their castles fall at the first resolution.
    for (let i = 0; i < 100_000 && !pages.every((p) => p.client.out); i++) frame();
    const { ruleset } = ada.client.state;
    const banner = Math.ceil((ruleset.phases.transitionBannerMs * ruleset.tickRateHz) / 1000);
    for (let i = 0; i < banner + 2; i++) frame();
    for (const { client, connection } of pages) {
      expect(client.out).toBe(true);
      expect(client.over).toBe(false);
      const royale = royaleSession(client, connection).royale;
      expect(royale?.leaderboard()).toBeNull();
      expect(royale?.standings().final).not.toBeNull();
      royale?.watchNow();
      const following = royale?.spectating()?.following ?? null;
      expect(following).not.toBeNull();
      frame();
      expect(client.members).toContain(following);
      expect(client.takenDown).toBe(false);
    }
  }, 120_000);
});

describe("a battle royale's page in a hand-over (BATTLE_ROYALE §11.5)", () => {
  /** A client on a connection that only records what it sends. */
  function recording(): { client: RoyaleClient; sent: ClientMessage[] } {
    const sent: ClientMessage[] = [];
    const connection = {
      send: (message: ClientMessage) => sent.push(message),
    } as unknown as ServerConnection;
    return { client: new RoyaleClient(connection), sent };
  }

  it('gathers the save from its parts in order, and drops a part out of order', () => {
    const { client, sent } = recording();
    const part = (n: number, parts: number, data: string) =>
      client.receive({ type: 'royaleHandover', part: n, parts, data });
    part(0, 3, '{"a":');
    part(1, 3, '"b');
    expect(client.takeHandover()).toBeNull();
    part(2, 3, '"}');
    expect(client.takeHandover()).toBe('{"a":"b"}');
    expect(client.takeHandover()).toBeNull();
    // A part missed: nothing whole until an offer begins again from its first.
    part(0, 2, 'x');
    part(1, 2, 'y');
    expect(client.takeHandover()).toBe('xy');
    part(1, 2, 'y');
    expect(client.takeHandover()).toBeNull();
    client.answerHandover(true);
    expect(sent).toEqual([{ type: 'handoverReady', ok: true }]);
  });

  it('says it is ready again on coming back, since the old room lost what came after its save', () => {
    const { client, sent } = recording();
    const welcome = {
      type: 'welcome',
      protocol: 65,
      code: 'ROYAL1',
      playerId: 1,
      token: 't',
      hostId: 0,
    } as const;
    // Before the game, and before saying anything: nothing to say again.
    client.receive(welcome);
    client.receive({
      type: 'royale',
      seed: 1,
      royale: defaultConfigBundle.royale,
      players: [
        { name: 'Ada', isBot: false },
        { name: 'Bo', isBot: false },
      ],
      you: 1,
      nemesis: null,
    });
    client.receive(welcome);
    expect(sent).toEqual([]);
    client.sayReady(3);
    client.receive({ type: 'royaleMoved', code: 'ROYAL1', host: '76561198000000002' });
    expect(client.takeMove()).toEqual({ code: 'ROYAL1', host: '76561198000000002' });
    expect(client.takeMove()).toBeNull();
    client.receive(welcome);
    expect(sent).toEqual([
      { type: 'royaleReady', round: 3 },
      { type: 'royaleReady', round: 3 },
    ]);
  });
});
