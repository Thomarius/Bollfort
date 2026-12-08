import type { AiConfig, BotSetup } from '@bollfort/config';
import type { ServerMessage, Snapshot } from '@bollfort/protocol';
import type { BoardKind } from '@bollfort/royale';
import type { Action } from '@bollfort/sim';

/**
 * What a battle royale's room and its bots' workers say to each other (docs/BATTLE_ROYALE.md BR7):
 * plain data, as structured clone carries it to a Node worker thread or a Web Worker alike.
 *
 * A worker follows only the boards dealt to it, as a page follows its one: each board's snapshot
 * as it is dealt, then what the room applied on it that the worker did not — so the coordinator,
 * the regrouping and the standings stay on the room alone. Its answer for a tick is sent as soon
 * as the tick before is stepped, so it thinks while the room waits for its next tick.
 */

/** Raised whenever a message changes shape: a room and a worker from different builds. */
export const ROYALE_BOTS_VERSION = 1;

/** The game the worker's boards belong to, and how its bots are to think. */
export interface InitMessage {
  type: 'init';
  version: number;
  /** The message every page lays its boards out by: the seed, the players, the config. */
  game: Extract<ServerMessage, { type: 'royale' }>;
  ai: AiConfig;
  /** The worker's own planning budget, its bots' between them (`PlanningSlots`). */
  budget: { plansPerTick: number; stepsPerTick: number };
  /** Each player's bot, the people's too, for a drop. */
  setups: BotSetup[];
}

/** A board dealt to the worker: its snapshot, the state as its first tick to think on begins. */
export interface DealtBoard {
  id: number;
  kind: BoardKind;
  members: number[];
  snapshot: Snapshot;
}

/**
 * The bots' turns on `tick`. When `stepped`, the tick before was played: for each board the
 * worker holds, the actions the room applied on it after its bots' (the coordinator's and the
 * people's), applied in order, then every board stepped. Then the boards taken down are let go,
 * the new ones dealt, and the bots of `botPlayed` think on every board held, in the order they
 * were dealt.
 */
export interface TurnMessage {
  type: 'turn';
  version: number;
  tick: number;
  stepped: boolean;
  after: { board: number; actions: Action[] }[];
  removed: number[];
  added: DealtBoard[];
  /** The players bots play on this tick: everyone but the people at their pages. */
  botPlayed: number[];
}

export type ToBotWorker = InitMessage | TurnMessage;

/**
 * The bots' accepted actions on `tick`, by board, in the order they were taken; and, where the
 * tick before was one whose commits carry a hash (`HASH_EVERY_TICKS`), each board's hash once
 * stepped, before anyone thought on it.
 */
export interface TurnsMessage {
  type: 'turns';
  version: number;
  tick: number;
  boards: { board: number; actions: Action[] }[];
  hashes?: { board: number; hash: string }[];
}

/** The worker could not follow: a refused action, a message out of turn, something thrown. */
export interface FailedMessage {
  type: 'failed';
  version: number;
  tick: number;
  message: string;
}

export type FromBotWorker = TurnsMessage | FailedMessage;
