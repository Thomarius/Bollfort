import {
  defaultConfigBundle,
  offeredVariants,
  type RoyaleConfig,
  type TowerVariant,
} from '@bollfort/config';
import {
  RoyaleBoards,
  decodeClientMessage,
  decodeServerMessage,
  encode,
  type ServerMessage,
} from '@bollfort/protocol';
import { applyAction, hashMatchState, step, type MatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import type { Connection } from './room.js';
import { RoomManager } from './rooms.js';
import { RoyaleBotWorker } from './royaleBots/botWorker.js';
import { inProcessTransport, type BotTransport } from './royaleBots/driver.js';
import { RoyaleRoom } from './royaleRoom.js';

/**
 * A page of a battle royale with no socket: it lays out each board it is moved onto from the
 * `royale` and `board` messages, and replays that board's commits, as the browser will.
 */
class RoyaleClient implements Connection {
  readonly received: ServerMessage[] = [];
  boards: RoyaleBoards | null = null;
  state: MatchState | null = null;
  board = -1;
  playerId = -1;
  token = '';
  desyncs: number[] = [];
  /** Commits that did not follow on from the board's clock. */
  gaps: number[] = [];
  /** Every message the wire's schema refused. */
  refused: string[] = [];
  closedWith: string[] = [];

  constructor(readonly id: string) {}

  send(sent: ServerMessage): void {
    // As it comes over the wire: everything the room sends must pass the schema a page reads it
    // by, and nothing of it may be the server's own (a snapshot's guns share their shots' lists).
    const message = decodeServerMessage(encode(sent));
    if (message === null) {
      this.refused.push(sent.type);
      return;
    }
    this.received.push(message);
    switch (message.type) {
      case 'welcome':
        this.playerId = message.playerId;
        this.token = message.token;
        return;
      case 'royale':
        this.boards = new RoyaleBoards(message);
        return;
      case 'board': {
        if (this.boards === null) throw new Error('a board before the game');
        this.state = this.boards.board(message);
        this.board = message.board;
        return;
      }
      case 'commit': {
        const state = this.state;
        if (state === null) return;
        if (state.tick !== message.tick) this.gaps.push(message.tick);
        for (const action of message.actions) applyAction(state, action);
        step(state);
        if (message.hash !== undefined && hashMatchState(state) !== message.hash) {
          this.desyncs.push(message.tick);
        }
        return;
      }
      default:
        return;
    }
  }

  close(reason: string): void {
    this.closedWith.push(reason);
  }
}

/** A small game: battlefields of three, the cut from round 2, so a table of six ends soon. */
const SMALL: RoyaleConfig = {
  ...defaultConfigBundle.royale,
  battlefieldMax: 3,
  graceRounds: 1,
  room: { ...defaultConfigBundle.royale.room, players: 6, levels: { min: 4, max: 6 } },
};

function royaleRoom(
  royale: RoyaleConfig = SMALL,
  seed = 5,
  botWorkers?: (players: number) => BotTransport[],
): RoyaleRoom {
  return new RoyaleRoom({
    ...(botWorkers === undefined ? {} : { botWorkers }),
    code: 'ROYAL1',
    ruleset: defaultConfigBundle.ruleset,
    terrain: defaultConfigBundle.terrain,
    server: defaultConfigBundle.server,
    ai: defaultConfigBundle.ai,
    royale,
    seed,
  });
}

function last<T extends ServerMessage['type']>(
  client: RoyaleClient,
  type: T,
): Extract<ServerMessage, { type: T }> | undefined {
  return client.received.findLast((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
}

describe("a battle royale's lobby", () => {
  it('seats people, and its host sets the table within the limits', () => {
    const room = royaleRoom();
    const host = new RoyaleClient('a');
    const guest = new RoyaleClient('b');
    expect(room.join(host, 'Ada')).toBe(0);
    expect(room.join(guest, 'Bo')).toBe(1);
    expect(last(guest, 'royaleRoom')).toMatchObject({
      players: 6,
      levels: { min: 4, max: 6 },
      hostId: 0,
      started: false,
    });

    room.handle(host, { type: 'royaleConfigure', players: 40, levels: { min: 2, max: 9 } });
    expect(last(guest, 'royaleRoom')).toMatchObject({ players: 40, levels: { min: 2, max: 9 } });
    // Above the limit, under the people seated, or a range upside down: ignored.
    room.handle(host, { type: 'royaleConfigure', players: 64, levels: { min: 7, max: 3 } });
    room.handle(host, { type: 'royaleConfigure', players: 1 });
    expect(last(guest, 'royaleRoom')).toMatchObject({ players: 64, levels: { min: 2, max: 9 } });
    room.handle(guest, { type: 'royaleConfigure', players: 10 });
    expect(last(guest, 'royaleRoom')?.players).toBe(64);

    // The host starts only once everyone else is ready.
    room.handle(host, { type: 'start' });
    expect(room.started).toBe(false);
    host.closedWith.length = 0;
    expect(host.refused).toEqual([]);
  });

  it('is a room of its own kind, listed in the games browser until it begins', () => {
    const manager = new RoomManager(defaultConfigBundle, 3);
    const room = manager.createRoyale();
    expect(room).toBeInstanceOf(RoyaleRoom);
    const ada = new RoyaleClient('a');
    room?.join(ada, 'Ada');
    expect(manager.get(room?.code ?? '')).toBe(room);
    expect(manager.listOpen()).toMatchObject([
      { host: 'Ada', people: 1, playerCount: 32, royale: { archnemesis: false } },
    ]);
    room?.handle(ada, { type: 'start' });
    expect(manager.listOpen()).toEqual([]);
    expect(manager.createRoyale(false)?.listing()).toBeNull();
  });

  it('seats an archnemesis a level above the range, the range kept below the last level', () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    room.join(ada, 'Ada');
    room.handle(ada, {
      type: 'royaleConfigure',
      archnemesis: 'Nemesis',
      levels: { min: 6, max: 10 },
    });
    expect(last(ada, 'royaleRoom')).toMatchObject({
      archnemesis: 'Nemesis',
      levels: { min: 6, max: 9 },
    });
    room.handle(ada, { type: 'start' });
    const game = last(ada, 'royale');
    expect(game?.nemesis).toBe(5);
    expect(game?.players[5]?.name).toBe('Nemesis');
    expect(game?.players.filter((p) => p.name === 'Nemesis')).toHaveLength(1);
  });
});

/** Runs the room a second at a time until its game is over. */
function playOut(room: RoyaleRoom, during?: (second: number) => void): void {
  for (let second = 0; second < 3600 && !room.finished; second++) {
    during?.(second);
    room.update(1000);
  }
}

describe('a battle royale outliving its host (the test, 2026-12-07)', () => {
  // The Steam build's manager, whose versus rooms end with their host: a battle royale's do not.
  const steamManager = (): RoomManager =>
    new RoomManager(defaultConfigBundle, 3, undefined, () => null, true);

  it('passes the lobby on as its host leaves it', () => {
    const room = steamManager().createRoyale();
    const ada = new RoyaleClient('a');
    const bo = new RoyaleClient('b');
    room?.join(ada, 'Ada');
    room?.join(bo, 'Bo');
    room?.leave(ada);
    expect(room?.ended).toBe(false);
    expect(bo.closedWith).toEqual([]);
    expect(last(bo, 'royaleRoom')?.hostId).toBe(1);
  });

  it('plays on as its host leaves the game, counted until it is over', () => {
    const manager = steamManager();
    const room = manager.createRoyale();
    const ada = new RoyaleClient('a');
    const bo = new RoyaleClient('b');
    room?.join(ada, 'Ada');
    room?.join(bo, 'Bo');
    expect(manager.playingRoyale()).toBe(0);
    room?.handle(bo, { type: 'ready', ready: true });
    room?.handle(ada, { type: 'start' });
    expect(manager.playingRoyale()).toBe(2);
    room?.leave(ada);
    expect(room?.ended).toBe(false);
    expect(bo.closedWith).toEqual([]);
    expect(manager.playingRoyale()).toBe(1);
  });
});

/** Two bots' workers in this thread, as the pool's real ones would answer (BR7). */
const twoWorkers = (): BotTransport[] =>
  [0, 1].map(() => {
    const worker = new RoyaleBotWorker();
    return inProcessTransport((m) => worker.handle(m));
  });

describe("a battle royale's bots' workers", () => {
  it('are ended with a room the server retires as abandoned', () => {
    let ended = 0;
    // Abandoned after three seconds, rather than half an hour.
    const { server } = defaultConfigBundle;
    const bundle = {
      ...defaultConfigBundle,
      server: { ...server, rooms: { ...server.rooms, abandonedMatchTtlMs: 3000 } },
    };
    const manager = new RoomManager(
      bundle,
      3,
      undefined,
      () => null,
      false,
      () =>
        twoWorkers().map((transport) => ({
          ...transport,
          terminate: () => {
            ended++;
            transport.terminate();
          },
        })),
    );
    const room = manager.createRoyale();
    const ada = new RoyaleClient('a');
    room?.join(ada, 'Ada');
    room?.handle(ada, { type: 'royaleConfigure', players: 6 });
    room?.handle(ada, { type: 'start' });
    manager.update(1000);
    expect(ended).toBe(0);
    room?.leave(ada);
    for (let second = 0; second < 6 && manager.size > 0; second++) manager.update(1000);
    expect(manager.size).toBe(0);
    expect(room?.finished).toBe(false);
    expect(ended).toBe(2);
  });
});

describe('a battle royale in a room', () => {
  it.each([
    ['on the room’s thread', undefined],
    ['with bots’ workers', twoWorkers],
  ])(
    "sends each page its own board and that board's commits, and plays to a winner, %s",
    (_, workers) => {
      const room = royaleRoom(SMALL, 5, workers);
      const ada = new RoyaleClient('a');
      const bo = new RoyaleClient('b');
      room.join(ada, 'Ada');
      room.join(bo, 'Bo');
      room.handle(bo, { type: 'ready', ready: true });
      room.handle(ada, { type: 'start' });
      expect(room.started).toBe(true);

      for (const client of [ada, bo]) {
        const game = last(client, 'royale');
        expect(game?.players.map((p) => p.isBot)).toEqual([false, false, true, true, true, true]);
        expect(game?.you).toBe(client.playerId);
        const board = last(client, 'board');
        expect(board).toMatchObject({ kind: 'home', members: [client.playerId] });
      }

      // Each drops at once and their bot plays for them after the grace; Bo comes back in round 2
      // and is caught up: the game, the standings, their board as it stands.
      room.leave(ada);
      room.leave(bo);
      let back: RoyaleClient | null = null;
      const boards = new Set<string>();
      playOut(room, () => {
        const game = room.royale;
        if (back === null && game !== null && game.round >= 2 && game.seatOf(1) !== null) {
          back = new RoyaleClient('b2');
          expect(room.join(back, 'Bo', bo.token)).toBe(1);
          expect(back.received.map((m) => m.type)).toEqual([
            'welcome',
            'royale',
            'standings',
            'board',
          ]);
        }
        // Whatever board the page is on is the server's, hash for hash.
        if (back !== null && back.state !== null && game !== null) {
          const where = game.seatOf(1);
          if (where !== null && where.board.id === back.board) {
            boards.add(`${where.board.kind}:${where.board.id}`);
            expect(hashMatchState(back.state)).toBe(hashMatchState(where.board.state));
          }
        }
      });

      expect(room.finished).toBe(true);
      const returned = back as RoyaleClient | null;
      expect(returned).not.toBeNull();
      if (returned === null) return;
      expect(returned.desyncs).toEqual([]);
      expect(returned.gaps).toEqual([]);
      expect(returned.refused).toEqual([]);
      // Moved between boards both ways while back, unless out at once.
      const end = last(returned, 'standings');
      expect(end?.winner).not.toBeNull();
      expect(end?.players.filter((p) => p.place === 1)).toHaveLength(1);
      expect(end?.players.map((p) => p.place).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);
      if (end?.players[1]?.out?.round !== 2) expect(boards.size).toBeGreaterThan(1);
      expect(room.botFailures).toEqual([]);
    },
    180_000,
  );

  it("takes a person's moves on the board they are on, as that board's player", () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    room.join(ada, 'Ada');
    room.handle(ada, { type: 'start' });
    // Ada's own island alone: the castles to choose from are hers, her number there 0.
    const state = ada.state as MatchState;
    while (state.phase !== 'castle_select') room.update(100);
    const castle = state.castles[0];
    expect(castle).toBeDefined();
    room.handle(ada, {
      type: 'action',
      action: { kind: 'select_castle', player: 5, castleId: castle?.id ?? 0 },
    });
    room.update(100);
    const commits = ada.received.filter(
      (m): m is Extract<ServerMessage, { type: 'commit' }> => m.type === 'commit',
    );
    const chose = commits.flatMap((c) => c.actions).find((a) => a.kind === 'select_castle');
    expect(chose).toEqual({ kind: 'select_castle', player: 0, castleId: castle?.id });
    expect(ada.desyncs).toEqual([]);
    expect(ada.gaps).toEqual([]);
  });

  it('is not paused', () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    room.join(ada, 'Ada');
    room.handle(ada, { type: 'start' });
    room.handle(ada, { type: 'pause', paused: true });
    room.update(1000);
    expect(ada.received.some((m) => m.type === 'paused')).toBe(false);
    // A second's ticks, give or take the clock's rounding.
    expect(room.royale?.tick).toBeGreaterThanOrEqual(29);
  });
});

describe("a battle royale's standings between build and cannon phase (protocol 64)", () => {
  it('refuses the coordinator’s release from a page, in any room', () => {
    const release = { kind: 'royale_release', player: 0, phaseEndTick: 900 };
    expect(decodeClientMessage(JSON.stringify({ type: 'action', action: release }))).toBeNull();
    // A commit carries it.
    const commit = { type: 'commit', tick: 10, actions: [release] };
    expect(decodeServerMessage(JSON.stringify(commit))).toEqual(commit);
  });

  it('holds every board, releases them in their commits, and lays out a page come back mid-hold', () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    room.join(ada, 'Ada');
    room.handle(ada, { type: 'start' });
    room.leave(ada);
    const game = room.royale;
    if (game === null) throw new Error('no game');
    // Back as the first round's standings are shown, every board held.
    while (game.release === null && !game.finished) room.update(1000 / 30);
    expect(game.finished).toBe(false);
    const release = game.release as number;
    const back = new RoyaleClient('a2');
    expect(room.join(back, 'Ada', ada.token)).toBe(0);
    expect(last(back, 'standings')).toMatchObject({ round: 1, release });
    const board = last(back, 'board');
    const where = game.seatOf(0);
    expect(board?.board).toBe(where?.board.id);
    expect(board?.snapshot.royaleHeld).toBe(true);
    expect(back.state?.royaleHeld).toBe(true);
    expect(hashMatchState(back.state as MatchState)).toBe(
      hashMatchState(where?.board.state as MatchState),
    );
    const stayed = game.players[0]?.out === null;

    // Through the release and into the next battle, the page's board the server's, hash for hash.
    const boardsSeen = new Set<number>();
    while (!game.finished && (game.round < 2 || game.release !== null)) {
      room.update(1000 / 30);
      const now = game.seatOf(0);
      if (now !== null && now.board.id === back.board) {
        boardsSeen.add(back.board);
        expect(hashMatchState(back.state as MatchState)).toBe(hashMatchState(now.board.state));
      }
    }
    const released = back.received.some(
      (m) => m.type === 'commit' && m.actions.some((a) => a.kind === 'royale_release'),
    );
    expect(released).toBe(stayed);
    if (stayed) {
      // Released, then on into the cannon phase and a battlefield after it.
      expect(boardsSeen.size).toBeGreaterThan(1);
      // Nothing is sent at the release: a page reads it by its board's clock (§9.3).
      expect(last(back, 'standings')?.release).toBe(release);
    }
    expect(back.desyncs).toEqual([]);
    expect(back.gaps).toEqual([]);
    expect(back.refused).toEqual([]);
  }, 120_000);
});

describe("a battle royale's battles, begun as every page is ready", () => {
  /** The tick the person's first battlefield came at, the page saying it is ready or not. */
  function firstBattle(sayReady: boolean): number {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    room.join(ada, 'Ada');
    room.handle(ada, { type: 'start' });
    if (sayReady) room.handle(ada, { type: 'royaleReady', round: 0 });
    for (let i = 0; i < 4000; i++) {
      room.update(1000 / 30);
      const board = ada.received.find(
        (m): m is Extract<ServerMessage, { type: 'board' }> =>
          m.type === 'board' && m.kind === 'battlefield',
      );
      if (board !== undefined) return board.snapshot.tick;
    }
    throw new Error('no battle');
  }

  it('waits for a page not ready up to the wait, and not at all for one that is', () => {
    const ready = firstBattle(true);
    const waited = firstBattle(false);
    const wait = Math.ceil(
      (SMALL.battle.readyWaitMs * defaultConfigBundle.ruleset.tickRateHz) / 1000,
    );
    expect(waited - ready).toBe(wait);
  });
});

describe("a battle royale's spectating (protocol 61)", () => {
  it('sends a person who is out the board of the player they follow, and nobody else anything', () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    const bo = new RoyaleClient('b');
    room.join(ada, 'Ada');
    room.join(bo, 'Bo');
    room.handle(bo, { type: 'ready', ready: true });
    room.handle(ada, { type: 'start' });
    // Still in: following is refused, nothing sent.
    const before = bo.received.length;
    room.handle(bo, { type: 'follow', player: 2 });
    expect(bo.received.length).toBe(before);
    // Ada plays on through her bot; Bo, idle at his page, goes out first.
    room.leave(ada);
    const game = room.royale;
    if (game === null) throw new Error('no game');
    while (game.players[1]?.out === null && !game.finished) room.update(1000 / 30);
    expect(game.finished).toBe(false);
    // Ada's bot, or failing her the leader: whoever is still in.
    const followed = game.players.find((p) => p.out === null && p.id !== 1)?.id ?? -1;
    const adaSent = ada.received.length;
    room.handle(bo, { type: 'follow', player: followed });
    const board = last(bo, 'board');
    expect(board?.members).toContain(followed);
    expect(bo.board).toBe(game.seatOf(followed)?.board.id);
    // Through the moves that follow, the followed player's every board, replayed exactly.
    const boards = new Set<number>([bo.board]);
    for (let i = 0; i < 3000 && game.players[followed]?.out === null && !game.finished; i++) {
      room.update(1000 / 30);
      boards.add(bo.board);
      const where = game.seatOf(followed);
      if (where !== null) expect(bo.board).toBe(where.board.id);
    }
    expect(boards.size).toBeGreaterThan(1);
    expect(bo.desyncs).toEqual([]);
    expect(bo.gaps).toEqual([]);
    expect(bo.refused).toEqual([]);
    // Nothing of it went to anyone else.
    expect(ada.received.length).toBe(adaSent);
    // A player out may not be followed.
    const gone = game.players.find((p) => p.out !== null && p.id !== 1);
    if (gone !== undefined) {
      const sent = bo.received.length;
      room.handle(bo, { type: 'follow', player: gone.id });
      expect(bo.received.slice(sent).some((m) => m.type === 'board')).toBe(false);
    }
  }, 180_000);

  it('counts only the people still in as playing, for the host quitting', () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    const bo = new RoyaleClient('b');
    room.join(ada, 'Ada');
    room.join(bo, 'Bo');
    room.handle(bo, { type: 'ready', ready: true });
    room.handle(ada, { type: 'start' });
    expect(room.playing).toBe(2);
    const game = room.royale;
    if (game === null) throw new Error('no game');
    while (game.players[0]?.out === null && game.players[1]?.out === null) room.update(1000 / 30);
    // Both idle, they may well go out at the same resolution.
    const still = [0, 1].filter((id) => game.players[id]?.out === null).length;
    expect(room.playing).toBe(game.finished ? 0 : still);
    expect(still).toBeLessThan(2);
  }, 180_000);

  it("tells its host's menu its round and the players still in, and when it is over (BRH1)", () => {
    const room = royaleRoom();
    const ada = new RoyaleClient('a');
    room.join(ada, 'Ada');
    expect(room.progress).toEqual({ running: false, round: 0, stillIn: 0 });
    room.handle(ada, { type: 'start' });
    const game = room.royale;
    if (game === null) throw new Error('no game');
    expect(room.progress).toEqual({ running: true, round: 0, stillIn: game.players.length });
    // Left by its host, it runs on, and says so.
    room.leave(ada);
    while (game.round < 2 && !game.finished) room.update(1000 / 30);
    const progress = room.progress;
    if (!game.finished) {
      expect(progress.running).toBe(true);
      expect(progress.round).toBe(game.round);
      expect(progress.stillIn).toBe(game.players.filter((p) => p.out === null).length);
    }
    room.end('server_closed');
    expect(room.progress.running).toBe(false);
  }, 180_000);
});

/** Duos small enough to end soon: battlefields of three teams, the cut from round 2. */
const DUOS: RoyaleConfig = {
  ...SMALL,
  battlefieldMax: 6,
  room: { ...SMALL.room, players: 8 },
};

function duosRoom(seed = 5): RoyaleRoom {
  return new RoyaleRoom({
    code: 'DUOS01',
    ruleset: defaultConfigBundle.ruleset,
    terrain: defaultConfigBundle.terrain,
    server: defaultConfigBundle.server,
    ai: defaultConfigBundle.ai,
    royale: DUOS,
    seed,
    duos: true,
  });
}

/** Each person's lobby team, by name. */
function teams(client: RoyaleClient): Record<string, number | undefined> {
  const room = last(client, 'royaleRoom');
  return Object.fromEntries((room?.seats ?? []).map((s) => [s.name, s.team]));
}

describe("a battle royale's duos lobby (protocol 62)", () => {
  it('seats each newcomer in a team of their own, and lets people pair up and part freely', () => {
    const room = duosRoom();
    const [ada, bo, cy, dee, eve] = ['a', 'b', 'c', 'd', 'e'].map((id) => new RoyaleClient(id));
    if (ada === undefined || bo === undefined || cy === undefined) throw new Error('clients');
    if (dee === undefined || eve === undefined) throw new Error('clients');
    room.join(ada, 'Ada');
    room.join(bo, 'Bo');
    room.join(cy, 'Cy');
    expect(last(ada, 'royaleRoom')).toMatchObject({ duos: true, players: 8 });
    expect(teams(ada)).toEqual({ Ada: 0, Bo: 1, Cy: 2 });
    // Bo joins Ada; Cy's team is numbered down behind them.
    room.handle(bo, { type: 'royaleTeam', team: 0 });
    expect(teams(ada)).toEqual({ Ada: 0, Bo: 0, Cy: 1 });
    // A full team refuses a third; one alone already stays.
    room.join(dee, 'Dee');
    room.handle(dee, { type: 'royaleTeam', team: 0 });
    room.handle(cy, { type: 'royaleTeam', team: null });
    expect(teams(ada)).toEqual({ Ada: 0, Bo: 0, Cy: 1, Dee: 2 });
    // Bo leaves Ada for a team of his own, then joins Dee.
    room.handle(bo, { type: 'royaleTeam', team: null });
    expect(teams(ada)).toEqual({ Ada: 0, Bo: 3, Cy: 1, Dee: 2 });
    room.handle(bo, { type: 'royaleTeam', team: 2 });
    expect(teams(ada)).toEqual({ Ada: 0, Bo: 2, Cy: 1, Dee: 2 });
    // Whole teams only, and room for every people's team.
    room.handle(ada, { type: 'royaleConfigure', players: 9 });
    room.handle(ada, { type: 'royaleConfigure', players: 4 });
    expect(last(ada, 'royaleRoom')?.players).toBe(8);
    room.handle(ada, { type: 'royaleConfigure', players: 6 });
    expect(last(ada, 'royaleRoom')?.players).toBe(6);
    expect(last(ada, 'royaleRoom')?.playerLimits.min).toBe(4);
    // A sixth person of six: beside the first alone.
    room.join(eve, 'Eve');
    expect(teams(ada)).toEqual({ Ada: 0, Bo: 2, Cy: 1, Dee: 2, Eve: 0 });
    // Leaving closes the gap.
    room.leave(ada);
    expect(teams(bo)).toEqual({ Bo: 2, Cy: 1, Dee: 2, Eve: 0 });
    expect(ada.refused).toEqual([]);
  });

  it('is listed as duos, and pairs each person alone with a bot, the archnemesis with one', () => {
    const manager = new RoomManager({ ...defaultConfigBundle, royale: DUOS }, 3);
    const room = manager.createRoyale(true, true) as RoyaleRoom;
    expect(room.duos).toBe(true);
    const [ada, bo, cy] = ['a', 'b', 'c'].map((id) => new RoyaleClient(id)) as RoyaleClient[];
    room.join(ada as RoyaleClient, 'Ada');
    room.join(bo as RoyaleClient, 'Bo');
    room.join(cy as RoyaleClient, 'Cy');
    room.handle(cy as RoyaleClient, { type: 'royaleTeam', team: 0 });
    expect(manager.listOpen()).toMatchObject([
      { host: 'Ada', people: 3, playerCount: 8, teamSize: 2, royale: { duos: true } },
    ]);
    // Bo, alone, names his bot partner and chooses its tower; the lobby shows it.
    room.handle(ada as RoyaleClient, { type: 'royaleConfigure', specials: true });
    const tower = offeredVariants(defaultConfigBundle.ruleset.specials)[0] as TowerVariant;
    room.handle(bo as RoyaleClient, { type: 'royalePartner', name: 'Sidekick', tower });
    expect(last(ada as RoyaleClient, 'royaleRoom')?.seats[1]?.partner).toEqual({
      name: 'Sidekick',
      tower,
    });
    room.handle(ada as RoyaleClient, { type: 'royaleConfigure', archnemesis: 'Nemesis' });
    room.handle(bo as RoyaleClient, { type: 'ready', ready: true });
    room.handle(cy as RoyaleClient, { type: 'ready', ready: true });
    room.handle(ada as RoyaleClient, { type: 'start' });
    const game = last(ada as RoyaleClient, 'royale');
    const team = (id: number): number | undefined => game?.players[id]?.team;
    // Ada and Cy a team; Bo alone, with the first bot; the bots left in pairs, the archnemesis last.
    expect(game?.players.map((p) => p.name).slice(0, 3)).toEqual(['Ada', 'Bo', 'Cy']);
    expect(team(0)).toBe(team(2));
    expect(team(1)).toBe(team(3));
    expect(game?.players[3]?.isBot).toBe(true);
    expect(game?.players[3]?.name).toBe('Sidekick');
    const partnerBoard = room.royale?.seatOf(3);
    expect(partnerBoard?.board.state.players[partnerBoard.seat]?.special).toBe(tower);
    expect(team(4)).toBe(team(5));
    expect(game?.nemesis).toBe(7);
    expect(team(6)).toBe(team(7));
    expect(new Set([0, 1, 4, 6].map(team)).size).toBe(4);
    // Each team on its own board, the pair on it.
    expect(last(ada as RoyaleClient, 'board')?.members).toEqual([0, 2]);
    expect(last(bo as RoyaleClient, 'board')?.members).toEqual([1, 3]);
  });

  it('keeps a partner who is out on the team’s boards, watching, until the team is out', () => {
    const room = duosRoom(7);
    const ada = new RoyaleClient('a');
    const bo = new RoyaleClient('b');
    room.join(ada, 'Ada');
    room.join(bo, 'Bo');
    room.handle(bo, { type: 'royaleTeam', team: 0 });
    room.handle(bo, { type: 'ready', ready: true });
    room.handle(ada, { type: 'start' });
    const game = room.royale;
    if (game === null) throw new Error('no game');
    // Ada's bot plays her seat; Bo stays at his page, idle, and goes out alone.
    room.leave(ada);
    while (game.players[1]?.out === null && !game.finished) room.update(1000 / 30);
    // Seed 7: Bo out in round 1, Ada's bot playing on.
    expect(game.finished || game.players[0]?.out !== null).toBe(false);
    expect(game.teams[game.players[1]?.team as number]?.out).toBeNull();
    // Out but with his partner in: no following anyone else.
    const sent = bo.received.length;
    room.handle(bo, { type: 'follow', player: 4 });
    expect(bo.received.slice(sent).some((m) => m.type === 'board')).toBe(false);
    // His page follows the team's boards, hash for hash, as long as Ada's bot is in.
    const boards = new Set<number>();
    for (let i = 0; i < 6000 && game.players[0]?.out === null && !game.finished; i++) {
      room.update(1000 / 30);
      const where = game.seatOf(1);
      if (where === null) break;
      expect(bo.board).toBe(where.board.id);
      boards.add(bo.board);
      if (bo.state !== null)
        expect(hashMatchState(bo.state)).toBe(hashMatchState(where.board.state));
    }
    expect(boards.size).toBeGreaterThan(1);
    expect(bo.desyncs).toEqual([]);
    expect(bo.gaps).toEqual([]);
    expect(bo.refused).toEqual([]);
  }, 180_000);
});
