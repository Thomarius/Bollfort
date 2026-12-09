import { Bot, PlanningSlots, takeBotTurns } from '@bollfort/ai';
import type { AiConfig, BotSetup, RoyaleConfig } from '@bollfort/config';
import { HASH_EVERY_TICKS, captureSnapshot, type ServerMessage } from '@bollfort/protocol';
import { BoardAssignment, type Board, type Royale, type RoyaleStep } from '@bollfort/royale';
import { applyAction, hashMatchState, streamFor, type Action, type Rng } from '@bollfort/sim';

import {
  ROYALE_BOTS_VERSION,
  type FromBotWorker,
  type ToBotWorker,
  type TurnsMessage,
} from './protocol.js';

export type { FromBotWorker, ToBotWorker } from './protocol.js';

/**
 * Who thinks for a battle royale's bots (docs/BATTLE_ROYALE.md BR7): the room's own thread, or a
 * pool of workers each with a budget of its own. Either way a tick goes: the bots' actions taken
 * and applied to their boards (`take`), the people's applied after them by the room, every board
 * stepped, and then `stepped` told what changed and whom the bots play on the next tick — fixed
 * there for the next tick, so a worker may think on it before it comes.
 */
export interface RoyaleBots {
  /** Whether the bots' actions for the coming tick are in: the room waits until they are. */
  ready(): boolean;
  /** The bots' actions on this tick, by board, each already applied to its board. */
  take(game: Royale): Map<number, Action[]>;
  /**
   * The tick played: what the room applied after the bots on each board (the people's), the
   * step's boards taken down and added, and the players bots play on the next tick.
   */
  stepped(
    game: Royale,
    after: ReadonlyMap<number, readonly Action[]>,
    result: RoyaleStep,
    botPlayed: ReadonlySet<number>,
  ): void;
  /** What went wrong with the workers, for the room's log; none on the room's thread. */
  readonly failures: readonly string[];
  dispose(): void;
}

/** What every driver of a game's bots is made with. */
export interface BotsGame {
  seed: number;
  ai: AiConfig;
  /** Each player's bot, the people's too, for a drop. */
  setups: readonly BotSetup[];
}

interface Table {
  bots: Bot[];
  rng: Rng;
}

/**
 * The bots on the room's own thread, as before the workers: every board's bots on one budget
 * (`royale.planning`), or with `groups` above one the boards dealt among that many budgets as a
 * pool of as many workers deals them — the harness's `--slots workers:K`, and what a pool's
 * play is checked against. Holds only the boards it is given, so it can take over a failed
 * worker's.
 */
export class LocalBots implements RoyaleBots {
  private readonly tables = new Map<number, Table>();
  private readonly slots: PlanningSlots[];
  private readonly assignment: BoardAssignment;
  private botPlayed: ReadonlySet<number>;
  readonly failures: readonly string[] = [];

  constructor(
    private readonly game: BotsGame,
    budget: { plansPerTick: number; stepsPerTick: number },
    botPlayed: ReadonlySet<number>,
    groups = 1,
    /** The bots' stream's name for a board: another for boards taken over mid-life. */
    private readonly stream = (board: number) => `royale-bots:${board}`,
  ) {
    this.slots = Array.from(
      { length: groups },
      () => new PlanningSlots(budget.plansPerTick, budget.stepsPerTick),
    );
    this.assignment = new BoardAssignment(groups);
    this.botPlayed = botPlayed;
  }

  /** A board's bots made, from this tick on. */
  hold(board: Board): void {
    const slots = this.slots[this.assignment.assign(board.id)] as PlanningSlots;
    this.tables.set(board.id, {
      rng: streamFor(this.game.seed, this.stream(board.id)),
      bots: board.members.map(
        (id, seat) => new Bot(seat, this.game.setups[id] as BotSetup, this.game.ai, slots),
      ),
    });
  }

  holds(board: number): boolean {
    return this.tables.has(board);
  }

  ready(): boolean {
    return true;
  }

  take(game: Royale): Map<number, Action[]> {
    const taken = new Map<number, Action[]>();
    for (const board of game.boards) {
      const table = this.tables.get(board.id);
      if (table === undefined) continue;
      const actions: Action[] = [];
      for (const { action, rejection } of takeBotTurns(board.state, table.rng, (seat) =>
        this.botPlayed.has(board.members[seat] as number) ? table.bots[seat] : null,
      )) {
        if (rejection === null) actions.push(action);
      }
      taken.set(board.id, actions);
    }
    return taken;
  }

  stepped(
    _game: Royale,
    _after: ReadonlyMap<number, readonly Action[]>,
    result: RoyaleStep,
    botPlayed: ReadonlySet<number>,
  ): void {
    this.forget(result.removed);
    for (const board of result.added) this.hold(board);
    this.botPlayed = botPlayed;
  }

  /** Boards taken down, or never this driver's. */
  forget(boards: readonly number[]): void {
    for (const id of boards) {
      if (!this.tables.delete(id)) continue;
      this.assignment.release(id);
    }
  }

  dispose(): void {
    this.tables.clear();
  }
}

/** One end of a channel to a bots' worker: a Node worker thread, a Web Worker, or in-process. */
export interface BotTransport {
  post(message: ToBotWorker): void;
  /** Every answer, and an error for a worker that dies or cannot be reached. */
  listen(onMessage: (message: FromBotWorker) => void, onError: (error: string) => void): void;
  terminate(): void;
}

interface PoolWorker {
  index: number;
  transport: BotTransport;
  /** Its answer for the coming tick, once in. */
  answer: TurnsMessage | null;
  /** Each held board's hash at the last hashed tick, for its answer to be checked against. */
  expected: Map<number, string> | null;
  failed: string | null;
  /** When it was last sent a turn, by the pool's clock. */
  sentAt: number;
  /** Whether it has answered once: until then, it may still be loading the game's code. */
  started: boolean;
}

/** What a pool is made with. */
export interface PooledBotsOptions {
  /** The message every page lays its boards out by, which the workers lay theirs out by too. */
  gameMessage: Extract<ServerMessage, { type: 'royale' }>;
  botsGame: BotsGame;
  /** Each worker's own, and the room's thread's for the boards of a worker that failed. */
  budget: {
    worker: { plansPerTick: number; stepsPerTick: number };
    room: { plansPerTick: number; stepsPerTick: number };
  };
  transports: readonly BotTransport[];
  botPlayed: ReadonlySet<number>;
  /** How long a tick waits for a worker, and its first answer (`royale.workers`). */
  waits: { waitMs: number; startWaitMs: number };
  /** Milliseconds, any origin: `performance.now` unless a test sets the time. */
  clock?: () => number;
  /** Each worker's failure as it happens, for the server's log. */
  log?: (line: string) => void;
}

/**
 * How many bots' workers a battle royale of this many players is given (BR7, `royale.workers`):
 * one per `playersPerWorker`, rounded up, at most `max` and at most the cores to spare.
 */
export function botWorkerCount(
  players: number,
  workers: { playersPerWorker: number; max: number },
  spareCores: number,
): number {
  const wanted = Math.ceil(players / workers.playersPerWorker);
  return Math.max(0, Math.min(wanted, workers.max, Math.floor(spareCores)));
}

/**
 * The most players a battle royale hosted on a player's own machine may have (2026-12-09, the
 * user's; BATTLE_ROYALE §6.3): as many as its bots' workers carry at Level 8's strength — a worker
 * per `playersPerWorker` (16), Level 8 whole at one per sixteen players (§7, W1) — counted from the
 * cores to spare as the workers are (`botWorkerCount`): the cores less two, the room's thread and
 * the host's page beside it, or offline the page and the rooms' worker. So 16, 32, 48 or 64: 32 on
 * four cores, 64 from six; never fewer than one worker's share, which one thread carries on its
 * one budget as before the workers (§5), nor more than the room's `maxPlayers`. On a Steam Deck,
 * measured nowhere, `steamDeckMaxPlayers` at most (32), however many threads it reports.
 *
 * A dedicated server (`npm start`, the image) is not asked: its rooms take the config's
 * `maxPlayers`.
 */
export function hostPlayerLimit(royale: RoyaleConfig, cores: number, steamDeck: boolean): number {
  const { playersPerWorker, max } = royale.workers;
  const spare = Math.max(0, Math.min(max, Math.floor(cores) - 2));
  const carried = Math.max(1, spare) * playersPerWorker;
  const limit = Math.min(royale.room.maxPlayers, carried);
  const capped = steamDeck ? Math.min(limit, royale.room.steamDeckMaxPlayers) : limit;
  return Math.max(royale.room.minPlayers, capped);
}

/**
 * The bots in a pool of workers (docs/BATTLE_ROYALE.md BR7, W2): the boards dealt among them as
 * they come (`BoardAssignment`), each worker sent its new boards' snapshots and what the room
 * applied on its boards after the bots, and answering with the bots' actions for the next tick.
 * A worker that fails, or whose boards' hashes disagree with the room's, has its boards taken
 * back onto the room's thread from then on, by new bots on the room's budget.
 */
export class PooledBots implements RoyaleBots {
  private readonly workers: PoolWorker[];
  private readonly assignment: BoardAssignment;
  /** The boards of failed workers, on the room's thread. */
  private readonly fallback: LocalBots;
  private tick: number;
  /** Notes of what went wrong, for the room's log. */
  readonly failures: string[] = [];
  private readonly clock: () => number;

  constructor(
    game: Royale,
    private readonly options: PooledBotsOptions,
  ) {
    const { gameMessage, botsGame, budget, transports, botPlayed } = options;
    this.clock = options.clock ?? (() => performance.now());
    this.assignment = new BoardAssignment(transports.length);
    this.fallback = new LocalBots(
      botsGame,
      budget.room,
      botPlayed,
      1,
      (board) => `royale-bots:${board}:room`,
    );
    this.workers = transports.map((transport, index) => ({
      index,
      transport,
      answer: null,
      expected: null,
      failed: null,
      sentAt: 0,
      started: false,
    }));
    this.tick = game.tick;
    for (const worker of this.workers) {
      worker.transport.listen(
        (message) => this.answered(worker, message),
        (error) => this.fail(worker, error),
      );
      this.post(worker, {
        type: 'init',
        version: ROYALE_BOTS_VERSION,
        game: gameMessage,
        ai: botsGame.ai,
        budget: budget.worker,
        setups: [...botsGame.setups],
      });
    }
    this.send(game, new Map(), [], game.boards, botPlayed, false);
  }

  /** Every worker's answer in, or the late ones failed past their wait. */
  ready(): boolean {
    const now = this.clock();
    const { waitMs, startWaitMs } = this.options.waits;
    let ready = true;
    for (const worker of this.workers) {
      if (worker.failed !== null || worker.answer?.tick === this.tick) continue;
      const wait = worker.started ? waitMs : startWaitMs;
      if (now - worker.sentAt > wait)
        this.fail(worker, `no answer for tick ${this.tick} in ${wait} ms`);
      else ready = false;
    }
    return ready;
  }

  take(game: Royale): Map<number, Action[]> {
    this.adopt(game);
    const taken = this.fallback.take(game);
    const boards = new Map(game.boards.map((b) => [b.id, b]));
    for (const worker of this.workers) {
      const answer = worker.answer;
      worker.answer = null;
      if (worker.failed !== null || answer === null) continue;
      for (const { board: id, actions } of answer.boards) {
        const board = boards.get(id);
        if (board === undefined) {
          this.fail(worker, `answered for board ${id}, which is not in the game`);
          break;
        }
        const applied: Action[] = [];
        for (const action of actions) {
          const rejection = applyAction(board.state, action);
          if (rejection !== null) {
            this.fail(worker, `board ${id} refused its bot's action: ${rejection}`);
            break;
          }
          applied.push(action);
        }
        taken.set(id, applied);
        if (worker.failed !== null) break;
      }
      // Taken back as it failed, its boards' bots think from the next tick on.
    }
    return taken;
  }

  stepped(
    game: Royale,
    after: ReadonlyMap<number, readonly Action[]>,
    result: RoyaleStep,
    botPlayed: ReadonlySet<number>,
  ): void {
    this.tick = game.tick;
    this.fallback.stepped(game, after, { ...result, added: [] }, botPlayed);
    for (const id of result.removed) this.assignment.release(id);
    this.send(game, after, result.removed, result.added, botPlayed, true);
  }

  private send(
    game: Royale,
    after: ReadonlyMap<number, readonly Action[]>,
    removed: readonly number[],
    added: readonly Board[],
    botPlayed: ReadonlySet<number>,
    stepped: boolean,
  ): void {
    const dealt = new Map<number, Board[]>();
    for (const board of added) {
      const index = this.assignment.assign(board.id);
      const worker = this.workers[index] as PoolWorker;
      if (worker.failed !== null) this.fallback.hold(board);
      else dealt.set(index, [...(dealt.get(index) ?? []), board]);
    }
    const hashed = stepped && (game.tick - 1) % HASH_EVERY_TICKS === 0;
    const players = [...botPlayed];
    for (const worker of this.workers) {
      if (worker.failed !== null) continue;
      const held = game.boards.filter((b) => this.assignment.workerOf(b.id) === worker.index);
      if (hashed) {
        // Its boards as stepped, before this step's new ones are dealt.
        const fresh = new Set(added.map((b) => b.id));
        worker.expected = new Map(
          held.filter((b) => !fresh.has(b.id)).map((b) => [b.id, hashMatchState(b.state)]),
        );
      }
      worker.sentAt = this.clock();
      this.post(worker, {
        type: 'turn',
        version: ROYALE_BOTS_VERSION,
        tick: game.tick,
        stepped,
        after: held
          .filter((b) => after.has(b.id))
          .map((b) => ({ board: b.id, actions: [...(after.get(b.id) ?? [])] })),
        // Every board taken down, the worker letting go of those it holds.
        removed: [...removed],
        added: (dealt.get(worker.index) ?? []).map((b) => ({
          id: b.id,
          kind: b.kind,
          members: [...b.members],
          snapshot: captureSnapshot(b.state),
        })),
        botPlayed: players,
      });
    }
  }

  private post(worker: PoolWorker, message: ToBotWorker): void {
    try {
      worker.transport.post(message);
    } catch (error) {
      this.fail(worker, `could not be sent to: ${String(error)}`);
    }
  }

  private answered(worker: PoolWorker, message: FromBotWorker): void {
    if (worker.failed !== null) return;
    if (message.version !== ROYALE_BOTS_VERSION) {
      this.fail(worker, `protocol ${message.version} is not ${ROYALE_BOTS_VERSION}`);
      return;
    }
    if (message.type === 'failed') {
      this.fail(worker, `failed on tick ${message.tick}: ${message.message}`);
      return;
    }
    if (message.tick !== this.tick) {
      this.fail(worker, `answered for tick ${message.tick}, not ${this.tick}`);
      return;
    }
    if (message.hashes !== undefined) {
      const expected = worker.expected ?? new Map<number, string>();
      for (const { board, hash } of message.hashes) {
        if (expected.get(board) !== hash) {
          this.fail(worker, `board ${board} out of step with the room on tick ${message.tick}`);
          return;
        }
      }
      if (message.hashes.length !== expected.size) {
        this.fail(worker, `hashed ${message.hashes.length} boards, not ${expected.size}`);
        return;
      }
    }
    worker.answer = message;
    worker.started = true;
  }

  /** A worker out of the pool: its boards' bots on the room's thread from the next tick. */
  private fail(worker: PoolWorker, why: string): void {
    if (worker.failed !== null) return;
    worker.failed = why;
    worker.answer = null;
    const line = `bots' worker ${worker.index}: ${why}`;
    this.failures.push(line);
    this.options.log?.(line);
    worker.transport.terminate();
    this.takeBack.push(worker.index);
  }

  /** Workers failed since the last tick, whose boards the room's thread is yet to take. */
  private readonly takeBack: number[] = [];

  /** The boards of failed workers taken onto the room's thread, before a tick is taken. */
  private adopt(game: Royale): void {
    if (this.takeBack.length === 0) return;
    const failed = new Set(this.takeBack.splice(0));
    for (const board of game.boards) {
      const index = this.assignment.workerOf(board.id);
      if (index !== null && failed.has(index) && !this.fallback.holds(board.id)) {
        this.fallback.hold(board);
      }
    }
  }

  dispose(): void {
    for (const worker of this.workers) {
      if (worker.failed === null) worker.transport.terminate();
    }
    this.fallback.dispose();
  }
}

/**
 * A worker in this thread, for tests and for checking a pool's play: every message copied as
 * structured clone copies it, so nothing is shared that a real worker could not share, and
 * answered at once.
 */
export function inProcessTransport(
  handle: (message: ToBotWorker) => FromBotWorker | null,
): BotTransport {
  let onMessage: ((message: FromBotWorker) => void) | null = null;
  let closed = false;
  return {
    post(message) {
      if (closed) return;
      const answer = handle(structuredClone(message));
      if (answer !== null) onMessage?.(structuredClone(answer));
    },
    listen(message) {
      onMessage = message;
    },
    terminate() {
      closed = true;
    },
  };
}
