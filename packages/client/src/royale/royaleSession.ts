import { defaultConfigBundle } from '@bollfort/config';
import type { BoardKind } from '@bollfort/royale';
import type { MatchState } from '@bollfort/sim';

import { islandBox, type TileBox } from '../islandZoom.js';
import type { Session } from '../session.js';
import type { NetworkReading } from '../network.js';
import type { ServerConnection } from '../net/connection.js';
import type { RoyaleClient } from './royaleClient.js';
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
  /** The person's number in the game. */
  readonly you: number;
  /** The game's player in each seat of the board shown. */
  readonly members: readonly number[];
  /** The page ready for its next battlefield, its looks made, in this round (BR7). */
  ready(round: number): void;
  standings(): Standings;
  /** Bumped as the standings change: every round resolved, and the end. */
  readonly version: number;
}

/**
 * A battle royale as the match screen plays it (BR6): against a room on a server, or in this
 * computer's rooms' worker, through a `RoyaleClient` either way. `network` is the connection's
 * reading for the badge, online; none on this computer.
 */
export function royaleSession(
  client: RoyaleClient,
  connection: ServerConnection,
  network: () => NetworkReading | null = () => null,
  onLeave: () => void = () => {},
): Session {
  const first = client.state;
  const box = islandBox(first, first.players[client.humanPlayer]?.islandId ?? -1);
  if (box === null) throw new Error('royale: the person has no island');
  const home = { width: first.width, height: first.height, box };
  let preview: { key: string; state: MatchState } | null = null;
  const royale: RoyaleSession = {
    get kind() {
      return client.kind;
    },
    get pendingKind() {
      return client.pendingBoard?.kind ?? null;
    },
    get pendingState() {
      return client.pendingBoard?.state ?? null;
    },
    get pendingKey() {
      return client.pendingBoard?.members.join(',') ?? null;
    },
    next: () => {
      if (client.finished || client.boards === null) return null;
      const members =
        client.kind === 'battlefield'
          ? [client.you]
          : (client.standings?.next?.find((g) => g.includes(client.you)) ?? null);
      if (members === null) return null;
      const key = members.join(',');
      if (preview?.key !== key) {
        const state = client.boards.preview(members);
        if (state === null) return null;
        preview = { key, state };
      }
      return { key, state: preview.state, colours: seatColours(members, client.you) };
    },
    takeBoard: () => client.takeBoard(),
    colours: (pending = false) =>
      seatColours((pending ? client.pendingBoard?.members : null) ?? client.members, client.you),
    home,
    get you() {
      return client.you;
    },
    get members() {
      return client.members;
    },
    ready: (round) => client.sayReady(round),
    standings: () => {
      const game = client.game;
      const said = client.standings;
      const players = (game?.players ?? []).map((p, id) => {
        const s = said?.players[id];
        return {
          id,
          name: p.name,
          score: s?.score ?? 0,
          lastPoints: s?.lastPoints ?? 0,
          out: s?.out ?? null,
          place: s?.place ?? null,
        };
      });
      return standingsFor(
        players,
        client.you,
        client.state.round,
        game?.seed ?? 0,
        game?.royale ?? defaultConfigBundle.royale,
        said?.winner !== null && said?.winner !== undefined,
        game?.nemesis ?? null,
      );
    },
    get version() {
      return client.version;
    },
  };
  // No pause in a battle royale (the user's): its menu opens over a game that goes on.
  return {
    get state() {
      return client.state;
    },
    get humanPlayer() {
      return client.humanPlayer;
    },
    get tickFraction() {
      return client.tickFraction;
    },
    get finished() {
      return client.finished;
    },
    advance: (ms) => client.advance(ms),
    submit: (action) => client.submit(action),
    pausedBy: null,
    setPaused: () => {},
    canPause: () => false,
    status: () => '',
    network,
    leave: () => {
      connection.close();
      onLeave();
    },
    rematch: null,
    requestRematch: () => {},
    royale,
  };
}

/** The players' and levels' defaults of a battle royale started from the address. */
export const ROYALE_DEFAULTS = defaultConfigBundle.royale.room;
