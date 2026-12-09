import { RoyaleBoards, decodeServerMessage, encode, type ServerMessage } from '@bollfort/protocol';
import { applyAction, hashMatchState, step, type MatchState } from '@bollfort/sim';

import type { Connection } from './room.js';

/**
 * A page of a battle royale with no socket: it lays out each board it is moved onto from the
 * `royale` and `board` messages, and replays that board's commits, as the browser will.
 */
export class RoyaleClient implements Connection {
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
  /** A hand-over's parts as they come (protocol 65), and the save once whole, until taken. */
  private parts: string[] = [];
  handover: string | null = null;
  /** The largest part of a hand-over as it went over the wire, in bytes. */
  largestPart = 0;
  /** Where the room went, as `royaleMoved` said, until the page has moved. */
  movedTo: { code: string; host: string } | null = null;

  constructor(
    readonly id: string,
    readonly name = id,
    readonly steamId?: string,
  ) {}

  send(sent: ServerMessage): void {
    // As it comes over the wire: everything the room sends must pass the schema a page reads it
    // by, and nothing of it may be the server's own (a snapshot's guns share their shots' lists).
    const raw = encode(sent);
    const message = decodeServerMessage(raw);
    if (sent.type === 'royaleHandover') {
      this.largestPart = Math.max(this.largestPart, new TextEncoder().encode(raw).length);
    }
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
      case 'royaleHandover':
        if (message.part === 0) this.parts = [];
        this.parts.push(message.data);
        if (this.parts.length === message.parts) this.handover = this.parts.join('');
        return;
      case 'royaleMoved':
        this.movedTo = { code: message.code, host: message.host };
        return;
      default:
        return;
    }
  }

  close(reason: string): void {
    this.closedWith.push(reason);
  }
}

export function last<T extends ServerMessage['type']>(
  client: RoyaleClient,
  type: T,
): Extract<ServerMessage, { type: T }> | undefined {
  return client.received.findLast((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
}
