import type { RoomListing, ServerMessage } from '@bollfort/protocol';

import type { LobbyKind } from '../host.js';
import { forgetMatch, keepMatch } from './backToMatch.js';
import { lobbyDataOf } from './lobbyData.js';
import { Presence, type Whereabouts } from './presence.js';
import { steamCodeOf } from './steamCode.js';
import type { SteamPlay } from './steamPlay.js';

type RoyaleRoomMessage = Extract<ServerMessage, { type: 'royaleRoom' }>;

/**
 * A battle royale's Steam side (docs/BATTLE_ROYALE.md §11.8, BRS): what a versus room's `SteamRoom`
 * does, for the mode's own lobby and game — the host's Steam lobby beside the room, so a guest's
 * app asking where the game is finds it, Find a game lists it and Steam's friends can be invited;
 * a guest's game kept for Back to the match; the presence of both.
 */
export interface RoyaleSteam {
  /** The code the lobby shows, the host's Steam code. */
  readonly code: string;
  /** Steam's friend picker, for the lobby's Invite button; absent for a guest. */
  readonly invite?: () => void;
  /** Each message the room's connection hears, with where the game stands as the page has it. */
  heard(message: ServerMessage, game: RoyaleGameState): void;
  /**
   * The page leaving the room, whichever way. A host leaving a game that runs on keeps its lobby,
   * for guests coming back to find it (§11.6), until `hostedOver`.
   */
  left(game: RoyaleGameState): void;
  /**
   * The game moved to a new host (§11.5): the old host's lobby left and nothing answered for it;
   * a guest's kept game forgotten, to be kept again under the new host by the side that follows.
   */
  moved(): void;
}

/** The game as the page has it, for the lobby's openness and the presence. */
export interface RoyaleGameState {
  /** The game begun: the page has had its `royale`. */
  started: boolean;
  /** The game decided. */
  over: boolean;
  round: number;
}

/**
 * Who the host's Steam lobby lets in (§11.8): newcomers while the table is being set and has a
 * free seat, as a versus room's; and while the game runs, those seated in it coming back — the
 * room refuses anyone else by Steam ID. Find a game and rich presence's Join follow `newcomers`.
 */
export function royaleOpenness(
  room: RoyaleRoomMessage | null,
  game: RoyaleGameState,
): { joinable: boolean; newcomers: boolean } {
  const newcomers =
    room !== null && !game.started && !room.started && room.seats.length < room.players;
  return { joinable: newcomers || (game.started && !game.over), newcomers };
}

/** The room as Find a game lists it, the host named as Steam names them. */
export function royaleListingOf(
  room: RoyaleRoomMessage,
  hostName: string,
): Omit<RoomListing, 'code'> {
  return {
    host: hostName,
    people: room.seats.length,
    playerCount: room.players,
    teamSize: room.duos ? 2 : 1,
    towers: room.specials,
    tournament: null,
    royale: { levels: { ...room.levels }, archnemesis: room.archnemesis !== null, duos: room.duos },
  };
}

/** Where a player of a battle royale is, for the presence: its lobby, or its game at a round. */
function whereabouts(
  game: RoyaleGameState,
  group: string,
  size: number,
  connect: string | null,
): Whereabouts {
  const inGame = game.started && !game.over;
  return {
    place: inGame ? 'match' : 'lobby',
    tournament: false,
    round: game.round,
    rounds: null,
    group,
    size,
    connect: inGame ? null : connect,
  };
}

/**
 * The host's side: the lobby made with the room, of the kind chosen under Play, its data the
 * room's listing, `running` once the game begins; joinable as `royaleOpenness` says. `kind` null
 * takes up the lobby kept for a game the host left and comes back to (`hostSteamRoyale`'s `left`).
 */
export async function hostSteamRoyale(
  p: SteamPlay,
  room: string,
  kind: LobbyKind | null,
): Promise<RoyaleSteam> {
  const { host } = p;
  const lobby = kind === null ? null : await host.lobbyCreate(kind);
  host.lobbyRoom(room);
  const presence = new Presence((keys) => host.presence(keys));
  // Join in the friends list, for Friends and Public only, and only while the table takes people.
  const join = lobby !== null && kind !== 'invite' ? `+connect_lobby ${lobby}` : null;
  let last: RoyaleRoomMessage | null = null;
  let joinable: boolean | null = null;
  let data = '';
  return {
    code: steamCodeOf(p.steamId) ?? room,
    invite: () => host.lobbyInvite(),
    heard(message, game) {
      if (message.type === 'royaleRoom') last = message;
      const open = royaleOpenness(last, game);
      if (open.joinable !== joinable) {
        joinable = open.joinable;
        host.lobbyJoinable(open.joinable);
      }
      const size = last?.seats.length ?? 1;
      presence.set(whereabouts(game, p.steamId, size, open.newcomers ? join : null));
      if (last === null) return;
      const running = game.started || last.started;
      const next = JSON.stringify(lobbyDataOf(royaleListingOf(last, p.name), running));
      if (next !== data) {
        data = next;
        host.lobbyData(JSON.parse(next) as Record<string, string>);
      }
    },
    left(game) {
      presence.set(null);
      // The game runs on in this app without its host's page: the lobby kept, for the guests'
      // apps to find it, until the menu learns it is over (`hostedRoyaleOver`).
      if (game.started && !game.over) return;
      hostedRoyaleOver(p);
    },
    moved() {
      hostedRoyaleOver(p);
    },
  };
}

/** The host's game over, or gone to another app (§11.5): its lobby left, nothing answered. */
export function hostedRoyaleOver(p: SteamPlay): void {
  p.host.lobbyRoom(null);
  p.host.lobbyLeave();
}

/**
 * A guest's side: the game kept for Back to the match while it runs and they are in it, forgotten
 * as it ends or they leave it; the presence.
 */
export function guestSteamRoyale(p: SteamPlay, hostSteamId: string, room: string): RoyaleSteam {
  const presence = new Presence((keys) => p.host.presence(keys));
  let kept = false;
  let size = 1;
  return {
    code: steamCodeOf(hostSteamId) ?? room,
    heard(message, game) {
      if (message.type === 'royaleRoom') size = message.seats.length;
      presence.set(whereabouts(game, hostSteamId, size, null));
      const holding = game.started && !game.over;
      if (holding && !kept) {
        kept = true;
        keepMatch(hostSteamId, room);
      } else if (kept && !holding) {
        kept = false;
        forgetMatch();
      }
    },
    left() {
      if (kept) forgetMatch();
      kept = false;
      p.host.lobbyLeave();
      presence.set(null);
    },
    moved() {
      if (kept) forgetMatch();
      kept = false;
    },
  };
}
