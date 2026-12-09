import { defaultConfigBundle, type ConfigBundle, type RoyaleConfig } from '@bollfort/config';
import { RoyaleRoomSaveSchema } from '@bollfort/protocol';
import { hashMatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { RoomManager } from './rooms.js';
import { RoyaleBotWorker } from './royaleBots/botWorker.js';
import { inProcessTransport, type BotTransport } from './royaleBots/driver.js';
import { RoyaleRoom } from './royaleRoom.js';
import { RoyaleClient, last } from './royaleRoom.testing.js';

/**
 * The room handed over as its host goes out (docs/BATTLE_ROYALE.md §11.5, BRH3): apps as room
 * managers, one per Steam ID, and pages that follow the game from one to the next as a page will
 * over Steam's links.
 */

/** A small game: battlefields of three, the cut from round 2; the save in several parts. */
const ROYALE: RoyaleConfig = {
  ...defaultConfigBundle.royale,
  battlefieldMax: 3,
  graceRounds: 1,
  handover: { answerMs: 3000, resumeWaitMs: 5000, chunkBytes: 32_768 },
  room: { ...defaultConfigBundle.royale.room, players: 8, levels: { min: 4, max: 6 } },
};

const { server } = defaultConfigBundle;
/** A bot takes a dropped seat at once: a person here connects only for the resolutions. */
const BUNDLE: ConfigBundle = {
  ...defaultConfigBundle,
  royale: ROYALE,
  server: { ...server, reconnect: { ...server.reconnect, botTakeoverDelayMs: 100 } },
};

const FRAME_MS = 1000 / 30;

/** What a hand-over looked like as it was offered. */
interface Offer {
  successor: number;
  host: number;
  round: number;
  /** The players still in, best first, at the offer. */
  ranking: number[];
  /** The people connected to the room at the offer. */
  connected: number[];
  tick: number;
}

/**
 * A table of people over Steam: the first the host. Each person's page is connected while it is
 * the room's host or out — idle, so soon out — and otherwise only while its board is held for the
 * standings, its bot playing it between: so it is connected, and in, at every resolution.
 */
class Table {
  readonly apps = new Map<string, RoomManager>();
  readonly rooms: RoyaleRoom[] = [];
  room: RoyaleRoom;
  readonly offers: Offer[] = [];
  /** How the successor's app answers each offer in turn; `ok` once they run out. */
  answers: ('ok' | 'refuse' | 'silent')[] = [];
  /** Called as each offer is made, before it is answered. */
  onOffer: (offer: Offer) => void = () => {};
  /** Pages that stay connected throughout, idle. */
  readonly stays = new Set<RoyaleClient>();
  /** Pages that do not come back after a move, nor at all while here. */
  readonly gone = new Set<RoyaleClient>();
  /** A board's hash a page held differing from its server's. */
  readonly mismatches: string[] = [];
  private connected = new Set<RoyaleClient>();
  private frames = 0;

  constructor(
    readonly people: RoyaleClient[],
    readonly handsOver = true,
    seed = 5,
    royale: RoyaleConfig = ROYALE,
    /** The bots' workers of every app but the first host's (BR7). */
    private readonly workers?: (players: number) => BotTransport[],
  ) {
    const host = people[0] as RoyaleClient;
    const room = this.app(host.steamId as string, royale, seed, false).createRoyale(false);
    if (room === null) throw new Error('no room');
    this.room = room;
    this.rooms.push(room);
    for (const page of people) {
      room.join(page, page.name, undefined, undefined, page.steamId);
      this.connected.add(page);
    }
    for (const page of people.slice(1)) room.handle(page, { type: 'ready', ready: true });
    room.handle(host, { type: 'start' });
  }

  app(steamId: string, royale: RoyaleConfig = ROYALE, seed = 1, workers = true): RoomManager {
    let app = this.apps.get(steamId);
    if (app === undefined) {
      app = new RoomManager(
        { ...BUNDLE, royale },
        seed,
        undefined,
        () => null,
        true,
        workers ? this.workers : undefined,
        this.handsOver,
      );
      this.apps.set(steamId, app);
    }
    return app;
  }

  get game() {
    const game = this.room.royale;
    if (game === null) throw new Error('no game');
    return game;
  }

  get finished(): boolean {
    return this.room.finished;
  }

  /** Whether this page should be connected to the room now. */
  wants(page: RoyaleClient): boolean {
    if (this.gone.has(page)) return false;
    const game = this.game;
    const id = page.playerId;
    if (this.stays.has(page) || id === this.room.host || game.players[id]?.out !== null)
      return true;
    return game.seatOf(id)?.board.state.royaleHeld === true;
  }

  /** One frame: the connections set, every app updated, a hand-over carried out, pages checked. */
  step(): void {
    const room = this.room;
    if (!room.moved && !room.offering && !room.awaitingPeople) {
      for (const page of this.people) {
        const wants = this.wants(page);
        if (wants && !this.connected.has(page)) {
          room.join(page, page.name, page.token, undefined, page.steamId);
          this.connected.add(page);
        } else if (!wants && this.connected.has(page)) {
          room.leave(page);
          this.connected.delete(page);
        }
      }
    }
    for (const app of this.apps.values()) app.update(FRAME_MS);
    this.carryOut();
    if (++this.frames % 10 === 0) this.check();
  }

  /** The offer answered as told, and every page moved as it is told to. */
  private carryOut(): void {
    const room = this.room;
    for (const page of this.people) {
      const text = page.handover;
      if (text === null) continue;
      page.handover = null;
      const game = this.game;
      const offer: Offer = {
        successor: page.playerId,
        host: room.host,
        round: game.round,
        ranking: game.ranking(game.round),
        connected: this.people.filter((p) => this.connected.has(p)).map((p) => p.playerId),
        tick: game.tick,
      };
      this.offers.push(offer);
      this.onOffer(offer);
      const answer = this.answers.shift() ?? 'ok';
      if (answer === 'silent') continue;
      if (answer === 'refuse') {
        room.handle(page, { type: 'handoverReady', ok: false });
        continue;
      }
      const adopted = this.app(page.steamId as string).adoptRoyale(text);
      if ('error' in adopted) throw new Error(adopted.error);
      room.handle(page, { type: 'handoverReady', ok: true });
    }
    let next: RoyaleRoom | null = null;
    for (const page of this.people) {
      const to = page.movedTo;
      if (to === null) continue;
      page.movedTo = null;
      const target = this.app(to.host).get(to.code);
      if (!(target instanceof RoyaleRoom)) throw new Error('moved to no room');
      next = target;
      this.connected.delete(page);
      if (this.gone.has(page)) continue;
      target.join(page, page.name, page.token, undefined, page.steamId);
      this.connected.add(page);
    }
    if (next !== null && next !== room) {
      // Whoever was not connected at the move comes back to the new room as they rejoin.
      this.connected = new Set([...this.connected].filter((p) => !this.gone.has(p)));
      this.room = next;
      this.rooms.push(next);
    }
  }

  /** Every connected page's board against its server's, where the page is on one. */
  check(): void {
    const game = this.room.royale;
    if (game === null) return;
    for (const page of this.connected) {
      const board = game.boards.find((b) => b.id === page.board);
      if (board === undefined || page.state === null) continue;
      if (hashMatchState(page.state) !== hashMatchState(board.state)) {
        this.mismatches.push(`${page.name}@${game.tick}`);
      }
    }
  }

  /** Plays until the condition holds or the game is over; false if it never held. */
  until(done: () => boolean, frames = 60 * 30 * 30): boolean {
    for (let i = 0; i < frames && !this.finished; i++) {
      this.step();
      if (done()) return true;
    }
    return done();
  }
}

function people(...names: string[]): RoyaleClient[] {
  return names.map((name, i) => new RoyaleClient(name.toLowerCase(), name, String(11 * (i + 1))));
}

function exact(pages: readonly RoyaleClient[]): void {
  for (const page of pages) {
    expect(page.desyncs, page.name).toEqual([]);
    expect(page.gaps, page.name).toEqual([]);
    expect(page.refused, page.name).toEqual([]);
  }
}

/** The successor stood highest among the people still in and connected, other than the host. */
function chosenRightly(offer: Offer): void {
  expect(offer.ranking).toContain(offer.successor);
  expect(offer.successor).not.toBe(offer.host);
  for (const id of offer.ranking) {
    if (id === offer.successor) break;
    if (id === offer.host) continue;
    // Anyone ranked above was not a connected person: a bot, or a person away.
    expect(offer.connected).not.toContain(id);
  }
}

describe('a battle royale handed over as its host goes out (protocol 65)', () => {
  it('carries every page over, the old host watching, exactly, and hands over again', () => {
    const pages = people('Ada', 'Bo', 'Cy', 'Dee');
    const [ada, , cy, dee] = pages as [RoyaleClient, RoyaleClient, RoyaleClient, RoyaleClient];
    const table = new Table(pages);
    const first = table.room;
    // Dee stays at her page, idle: out early, then watching a bot still in.
    table.stays.add(dee);
    let followed = false;
    let adaAtMove = -1;
    table.until(() => {
      const game = table.game;
      if (!followed && game.players[dee.playerId]?.out !== null) {
        const bot = game.alive.find((p) => p.isBot);
        if (bot !== undefined) {
          table.room.handle(dee, { type: 'follow', player: bot.id });
          followed = true;
        }
      }
      if (adaAtMove < 0 && first.moved) adaAtMove = ada.received.length;
      return false;
    });
    expect(table.finished).toBe(true);
    expect(last(ada, 'standings')?.winner).not.toBeNull();

    // Handed over at least twice, each time to the right person, still in.
    expect(table.offers.length).toBeGreaterThanOrEqual(2);
    expect(table.rooms.length).toBe(table.offers.length + 1);
    for (const offer of table.offers) chosenRightly(offer);
    const [one, two] = table.offers as [Offer, Offer];
    expect(one.host).toBe(ada.playerId);
    expect(two.host).toBe(one.successor);
    expect(table.rooms[1]?.host).toBe(one.successor);

    // The old room runs nothing, counts nobody, and points a latecomer to the new host.
    expect(first.moved).toBe(true);
    expect(first.playing).toBe(0);
    expect(first.progress.running).toBe(false);
    const late = new RoyaleClient('late', 'Cy', cy.steamId);
    expect(first.join(late, 'Cy', undefined, undefined, cy.steamId)).toBe(cy.playerId);
    expect(late.received).toEqual([
      { type: 'royaleMoved', code: first.code, host: String(11 * (one.successor + 1)) },
    ]);
    expect(first.join(new RoyaleClient('x'), 'Stranger')).toBeNull();

    // Ada, out, came back to the new room watching the successor's board.
    const afterMove = ada.received.slice(adaAtMove);
    const board = afterMove.find((m) => m.type === 'board');
    expect(board?.type === 'board' && board.members).toContain(one.successor);

    // Every page replayed every board exactly, through every move, to the end.
    exact(pages);
    expect(table.mismatches).toEqual([]);
    // The save went in parts, each within the wire's limit.
    const successor = pages[one.successor] as RoyaleClient;
    expect(successor.largestPart).toBeGreaterThan(0);
    for (const page of pages) expect(page.largestPart).toBeLessThanOrEqual(32_768);
  }, 300_000);

  it('waits for a person dropped during the move, then plays them by their bot until they are back', () => {
    const pages = people('Ada', 'Bo', 'Cy');
    const [, bo, cy] = pages as [RoyaleClient, RoyaleClient, RoyaleClient];
    const table = new Table(pages);
    const first = table.room;
    // Moved, the successor comes; the other person does not.
    let dropped: RoyaleClient | null = null;
    table.onOffer = (offer) => {
      dropped ??= offer.successor === bo.playerId ? cy : bo;
      table.gone.add(dropped);
    };
    table.until(() => first.moved);
    expect(first.moved).toBe(true);
    if (dropped === null) throw new Error('no offer');
    const next = table.room;
    expect(next).not.toBe(first);
    expect(next.awaitingPeople).toBe(true);
    const frozen = next.royale?.tick ?? -1;

    // Waited for, up to the wait, the clock still.
    const waitFrames = Math.ceil(ROYALE.handover.resumeWaitMs / FRAME_MS);
    for (let i = 0; i < waitFrames - 2; i++) table.step();
    expect(next.awaitingPeople).toBe(true);
    expect(next.royale?.tick).toBe(frozen);
    for (let i = 0; i < 4; i++) table.step();
    expect(next.awaitingPeople).toBe(false);
    expect(next.royale?.tick).toBeGreaterThan(frozen);

    // Their bot plays them once the grace is over; back, they are caught up exactly.
    table.until(() => (next.royale?.round ?? 0) > first.royale!.round, 60 * 30 * 10);
    table.gone.delete(dropped as RoyaleClient);
    table.until(() => table.finished || (next.royale?.round ?? 0) > first.royale!.round + 1);
    table.check();
    exact(pages);
    expect(table.mismatches).toEqual([]);
  }, 300_000);

  it('resumes the old room when the successor does not answer or refuses, and tries again later', () => {
    const pages = people('Ada', 'Bo', 'Cy');
    const table = new Table(pages);
    const first = table.room;
    table.answers = ['silent', 'refuse'];
    // Silent: frozen for the answer's wait, then on as before.
    table.until(() => first.offering);
    const frozen = first.royale?.tick ?? -1;
    const answerFrames = Math.ceil(ROYALE.handover.answerMs / FRAME_MS);
    for (let i = 0; i < answerFrames - 2; i++) table.step();
    expect(first.offering).toBe(true);
    expect(first.royale?.tick).toBe(frozen);
    for (let i = 0; i < 4; i++) table.step();
    expect(first.offering).toBe(false);
    expect(first.moved).toBe(false);
    expect(first.royale?.tick).toBeGreaterThan(frozen);
    // No second try at that hold; the next hold's, refused, resumes at once; the third moves.
    table.until(() => table.offers.length === 2);
    expect(table.offers[1]?.round).toBeGreaterThan(table.offers[0]?.round as number);
    table.step();
    expect(first.offering).toBe(false);
    expect(first.moved).toBe(false);
    table.until(() => table.offers.length === 3);
    table.until(() => first.moved, 10);
    expect(first.moved).toBe(true);
    for (const offer of table.offers) chosenRightly(offer);
    table.until(() => false);
    expect(table.finished).toBe(true);
    exact(pages);
    expect(table.mismatches).toEqual([]);
  }, 300_000);

  it('is not made without the switch, with nobody else connected, or at the deciding resolution', () => {
    const noSwitch = new Table(people('Ada', 'Bo'), false);
    noSwitch.until(() => false);
    expect(noSwitch.finished).toBe(true);
    expect(noSwitch.offers).toEqual([]);

    const alone = new Table(people('Ada', 'Bo'));
    alone.gone.add(alone.people[1] as RoyaleClient);
    alone.until(() => false);
    expect(alone.finished).toBe(true);
    expect(alone.offers).toEqual([]);

    // Two people and no bots: the host out leaves one, who has won.
    const two: RoyaleConfig = { ...ROYALE, room: { ...ROYALE.room, players: 2 } };
    const decided = new Table(people('Ada', 'Bo'), true, 5, two);
    decided.until(() => false);
    expect(decided.finished).toBe(true);
    expect(decided.offers).toEqual([]);
  }, 300_000);
});

/** Two bots' workers in this thread, as the pool's real ones would answer (BR7). */
const twoWorkers = (): BotTransport[] =>
  [0, 1].map(() => {
    const worker = new RoyaleBotWorker();
    return inProcessTransport((m) => worker.handle(m));
  });

describe("a battle royale's save, taken in by a successor's app", () => {
  it("runs its bots on the successor's workers, every page exact to the end", () => {
    const pages = people('Ada', 'Bo', 'Cy');
    const table = new Table(pages, true, 5, ROYALE, twoWorkers);
    table.until(() => false);
    expect(table.finished).toBe(true);
    expect(table.offers.length).toBeGreaterThanOrEqual(1);
    for (const room of table.rooms) expect(room.botFailures).toEqual([]);
    exact(pages);
    expect(table.mismatches).toEqual([]);
  }, 300_000);

  it('refuses what is no save, and a code a live room here has; replaces one handed away', () => {
    const pages = people('Ada', 'Bo', 'Cy');
    const table = new Table(pages);
    table.answers = ['silent'];
    table.until(() => table.room.offering);
    const parts = pages.flatMap((p) => p.received).filter((m) => m.type === 'royaleHandover');
    expect(parts.length).toBeGreaterThan(1);
    const text = parts.map((m) => (m.type === 'royaleHandover' ? m.data : '')).join('');
    const save = RoyaleRoomSaveSchema.parse(JSON.parse(text));
    expect(save.code).toBe(table.room.code);
    expect(save.hostId).toBe(table.offers[0]?.successor);

    const app = new RoomManager(BUNDLE, 9, undefined, () => null, true, undefined, true);
    expect(app.adoptRoyale('{')).toEqual({ error: 'the save is not JSON' });
    expect(app.adoptRoyale('{"version":1}')).toEqual({ error: 'not a battle royale save' });
    const adopted = app.adoptRoyale(text);
    expect('room' in adopted).toBe(true);
    expect(app.adoptRoyale(text)).toEqual({ error: 'a room with that code runs here' });
    // The host's own app refuses it while the game runs there; once it has handed the game away,
    // a game handed back to it replaces the room left pointing to the new host.
    const host = table.apps.get(pages[0]?.steamId as string) as RoomManager;
    expect(host.adoptRoyale(text)).toEqual({ error: 'a room with that code runs here' });
    const first = table.room;
    table.until(() => first.moved);
    expect(first.moved).toBe(true);
    const back = host.adoptRoyale(text);
    expect('room' in back && back.room !== first).toBe(true);
    expect(host.get(first.code)).not.toBe(first);
  }, 300_000);
});
