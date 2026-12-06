import { defaultConfigBundle } from '@bollfort/config';
import type { BoardKind } from '@bollfort/royale';
import type { MatchState } from '@bollfort/sim';

import { islandBox, type TileBox } from '../islandZoom.js';
import type { Session } from '../session.js';
import { timeScale } from '../app.js';
import type { LocalRoyale } from './localRoyale.js';
import { seatColours } from './colours.js';
import { standingsFor, type Standings } from './standings.js';

/**
 * What the match screen asks of a battle royale beyond any match (docs/BATTLE_ROYALE.md §6): the
 * board shown and the one waiting to be swapped in, the colours of each board's players, the own
 * board's shape for the camera's moves, and the standings.
 */
export interface RoyaleSession {
  readonly kind: BoardKind;
  readonly pendingKind: BoardKind | null;
  /** The board waiting for the screen, for its looks to be made before it is swapped in. */
  readonly pendingState: MatchState | null;
  /**
   * The board after the one shown, as soon as it is known: its key (its players), laid out with
   * nothing on it, and its colours — for its looks to be made ahead, a little each frame.
   */
  next(): { key: string; state: MatchState; colours: number[] } | null;
  /** The key of the board waiting to be swapped in, as `next` names it; null for none. */
  readonly pendingKey: string | null;
  /** The waiting board swapped in, `Session.state` and `humanPlayer` its from now. */
  takeBoard(): boolean;
  /**
   * Each player's palette slot on the board shown, or on the waiting one: the person's always the
   * first, so their island looks the same on every board (the user's, 2026-12-06), the others the
   * next ones in seat order.
   */
  colours(pending?: boolean): number[];
  /** The person's own board as every one of them is: its size, and their island on it. */
  readonly home: { width: number; height: number; box: TileBox };
  standings(): Standings;
  /** Bumped as the standings change: every round resolved, and the end. */
  readonly version: number;
}

/** A battle royale on this computer as the match screen plays it. */
export function localRoyaleSession(local: LocalRoyale): Session {
  const first = local.state;
  const box = islandBox(first, first.players[local.humanPlayer]?.islandId ?? -1);
  if (box === null) throw new Error('royale: the person has no island');
  const home = { width: first.width, height: first.height, box };
  const royale: RoyaleSession = {
    get kind() {
      return local.kind;
    },
    get pendingKind() {
      return local.pendingKind;
    },
    get pendingState() {
      return local.pendingBoard?.state ?? null;
    },
    next: () => {
      const next = local.next;
      return next === null
        ? null
        : { key: next.key, state: next.state, colours: seatColours(next.members, local.you) };
    },
    get pendingKey() {
      return local.pendingBoard?.members.join(',') ?? null;
    },
    takeBoard: () => local.takeBoard(),
    colours: (pending = false) =>
      seatColours((pending ? local.pendingBoard?.members : null) ?? local.members, local.you),
    home,
    standings: () =>
      standingsFor(
        local.players,
        local.you,
        local.state.round,
        local.game.seed,
        local.config,
        local.game.finished,
      ),
    get version() {
      return local.version;
    },
  };
  // No pause in a battle royale (the user's): its menu opens over a game that goes on.
  return {
    get state() {
      return local.state;
    },
    get humanPlayer() {
      return local.humanPlayer;
    },
    get tickFraction() {
      return local.tickFraction;
    },
    get finished() {
      return local.finished;
    },
    advance: (ms) => local.advance(ms * timeScale),
    submit: (action) => local.submit(action),
    pausedBy: null,
    setPaused: () => {},
    canPause: () => false,
    status: () => '',
    network: () => null,
    leave: () => {},
    rematch: null,
    requestRematch: () => {},
    royale,
  };
}

/** The players' and levels' defaults of a battle royale started from the address. */
export const ROYALE_DEFAULTS = defaultConfigBundle.royale.room;
