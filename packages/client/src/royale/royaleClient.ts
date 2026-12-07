import type { BoardKind } from '@bollfort/royale';
import { RoyaleBoards, type ServerMessage } from '@bollfort/protocol';
import {
  applyAction,
  drainEvents,
  hashMatchState,
  step,
  type Action,
  type MatchEvent,
  type MatchState,
} from '@bollfort/sim';

import { CATCH_UP_MARGIN_TICKS } from '../net/networkMatch.js';
import type { ServerConnection } from '../net/connection.js';

type Standings = Extract<ServerMessage, { type: 'standings' }>;
type Game = Extract<ServerMessage, { type: 'royale' }>;

/** A board this page plays or is about to: its state and the commits not yet played. */
interface Played {
  id: number;
  kind: BoardKind;
  members: number[];
  state: MatchState;
  confirmed: number;
  buffered: Map<number, Action[]>;
  hash: { tick: number; hash: string } | null;
  /** A waiting board's events, kept for when it is shown. */
  events: MatchEvent[];
}

/**
 * A battle royale as a page plays it (docs/BATTLE_ROYALE.md §4, BR6), against a room on a server
 * or in this computer's rooms' worker alike: the person's board, from the snapshot each `board`
 * message brings and the commits after it, played as a versus match's are — never ahead of what
 * the room has confirmed, a backlog caught up at once. A board the person is moved onto waits
 * (`pending`), played ahead as its commits come, until the screen takes it (`takeBoard`), so the
 * screen finishes its move in on the island before the board under it changes (§6.2).
 */
export class RoyaleClient {
  game: Game | null = null;
  boards: RoyaleBoards | null = null;
  standings: Standings | null = null;
  /** Bumped at every word of the standings, for whoever draws them. */
  version = 0;
  /** Out of step with the room more often than a rejoin mends. */
  desynced = false;
  private shown: Played | null = null;
  private pending: Played | null = null;
  private events: MatchEvent[] = [];
  private accumulatorMs = 0;
  private resyncing = false;
  private resyncs = 0;

  constructor(
    private readonly connection: ServerConnection,
    private readonly resyncLimit = 3,
  ) {}

  get you(): number {
    return this.game?.you ?? -1;
  }

  get ready(): boolean {
    return this.game !== null && this.shown !== null;
  }

  get state(): MatchState {
    if (this.shown === null) throw new Error('royale: no board yet');
    return this.shown.state;
  }

  get kind(): BoardKind {
    return this.shown?.kind ?? 'home';
  }

  get members(): readonly number[] {
    return this.shown?.members ?? [];
  }

  get humanPlayer(): number {
    return Math.max(0, this.members.indexOf(this.you));
  }

  get pendingBoard(): Played | null {
    return this.pending;
  }

  /** Out, or the game over: nothing more for the person to play. */
  get finished(): boolean {
    const s = this.standings;
    if (s === null) return false;
    return s.winner !== null || (s.players[this.you]?.out ?? null) !== null;
  }

  get tickFraction(): number {
    const tickMs = this.tickMs();
    return Math.min(1, this.accumulatorMs / tickMs);
  }

  private tickMs(): number {
    return 1000 / (this.shown?.state.ruleset.tickRateHz ?? 30);
  }

  receive(message: ServerMessage): void {
    switch (message.type) {
      case 'royale':
        if (this.game?.seed !== message.seed) this.boards = new RoyaleBoards(message);
        this.game = message;
        return;
      case 'board': {
        if (this.boards === null) return;
        const played: Played = {
          id: message.board,
          kind: message.kind,
          members: [...message.members],
          state: this.boards.board(message),
          confirmed: message.snapshot.tick - 1,
          buffered: new Map(),
          hash: null,
          events: [],
        };
        // The board shown sent again, or whichever board a rejoin brings: it replaces the one
        // shown. Any other is the next one.
        if (this.shown === null || this.resyncing || this.shown.id === played.id) {
          this.shown = played;
          this.resyncing = false;
          this.accumulatorMs = 0;
        } else this.pending = played;
        return;
      }
      case 'commit': {
        const board = this.pending ?? this.shown;
        if (board === null) return;
        board.buffered.set(message.tick, message.actions);
        board.confirmed = Math.max(board.confirmed, message.tick);
        if (message.hash !== undefined) board.hash = { tick: message.tick, hash: message.hash };
        return;
      }
      case 'standings':
        this.standings = message;
        this.version++;
        return;
      default:
        return;
    }
  }

  /** The page ready for its next battlefield in this round, its looks made (protocol 60). */
  sayReady(round: number): void {
    this.connection.send({ type: 'royaleReady', round });
  }

  /** The person's move, on the board they are on; none while being moved. */
  submit(action: Action): void {
    if (this.pending !== null || this.finished) return;
    this.connection.send({ type: 'action', action });
  }

  /** The waiting board made the shown one; its events so far come with the next `advance`. */
  takeBoard(): boolean {
    const pending = this.pending;
    if (pending === null) return false;
    this.pending = null;
    this.shown = pending;
    this.events.push(...pending.events);
    pending.events = [];
    this.accumulatorMs = 0;
    return true;
  }

  advance(elapsedMs: number): MatchEvent[] {
    const shown = this.shown;
    if (shown !== null && !this.resyncing) {
      this.accumulatorMs += Math.min(elapsedMs, 250);
      const tickMs = this.tickMs();
      const behind = Math.max(0, shown.confirmed + 1 - shown.state.tick);
      let budget = Math.max(
        Math.floor(this.accumulatorMs / tickMs),
        behind - CATCH_UP_MARGIN_TICKS,
      );
      while (budget > 0 && shown.state.tick <= shown.confirmed) {
        if (!this.play(shown, this.events)) break;
        this.accumulatorMs = Math.max(0, this.accumulatorMs - tickMs);
        budget--;
      }
    }
    // A waiting board is played as far as confirmed: nothing of it is shown yet.
    const pending = this.pending;
    if (pending !== null && !this.resyncing) {
      while (pending.state.tick <= pending.confirmed) {
        if (!this.play(pending, pending.events)) break;
      }
    }
    const events = this.events;
    this.events = [];
    return events;
  }

  /** One confirmed tick of a board; false where its hash disagreed and a rejoin is asked. */
  private play(board: Played, into: MatchEvent[]): boolean {
    const state = board.state;
    const actions = board.buffered.get(state.tick);
    if (actions !== undefined) {
      for (const action of actions) applyAction(state, action);
      board.buffered.delete(state.tick);
    }
    const tick = state.tick;
    step(state);
    into.push(...drainEvents(state));
    if (board.hash !== null && board.hash.tick === tick) {
      const wrong = hashMatchState(state) !== board.hash.hash;
      board.hash = null;
      if (wrong) {
        this.resync();
        return false;
      }
    }
    return true;
  }

  /** Out of step with the room: rejoined for its board while the limit allows. */
  private resync(): void {
    if (this.resyncs >= this.resyncLimit) {
      this.desynced = true;
      return;
    }
    this.resyncs++;
    this.resyncing = true;
    this.pending = null;
    this.connection.rejoin();
  }
}
