import { CampaignDifficultySchema, MAX_LEVEL, ROYALE_MAX_PLAYERS } from '@bollfort/config';
import { PROTOCOL_VERSION, type RoomListing } from '@bollfort/protocol';

import { steamCodeOf } from './steamCode.js';

/**
 * The Steam lobby's data (STEAM.md §4, §7.3): the games browser's row, as the host's room
 * lists itself, in the strings Steam keeps. One shape whatever the source, so Find a game and
 * its filters do not know whether a row came from a server or from Steam.
 *
 * `bollfort` tags our lobbies, since every developer shares App ID 480 until ours is bought;
 * it carries the protocol, and a lobby on another is hidden (§7.2).
 */
export const LOBBY_TAG = 'bollfort';

/** The kind of game a lobby is for, which Find a game's Game filter asks Steam's search for. */
export type LobbyGame = 'match' | 'campaign' | 'royale';

function gameOf(listing: Omit<RoomListing, 'code'>): LobbyGame {
  if (listing.campaign !== undefined) return 'campaign';
  return listing.royale !== undefined ? 'royale' : 'match';
}

export function lobbyDataOf(
  listing: Omit<RoomListing, 'code'>,
  running = false,
): Record<string, string> {
  return {
    [LOBBY_TAG]: String(PROTOCOL_VERSION),
    game: gameOf(listing),
    host: listing.host,
    people: String(listing.people),
    players: String(listing.playerCount),
    teamSize: String(listing.teamSize),
    towers: listing.towers ? '1' : '0',
    tournament: listing.tournament ?? '',
    // A campaign's room by its difficulty, and its level once the host has sent one; both empty
    // for a single match's (co-op session, 2026-12-05).
    campaign: listing.campaign?.difficulty ?? '',
    level:
      listing.campaign?.level === null || listing.campaign === undefined
        ? ''
        : String(listing.campaign.level),
    // A match under way keeps its lobby joinable while a player is away, for them to come
    // back by (S3.6); Find a game must not list it.
    running: running ? '1' : '0',
    // A battle royale's room (docs/BATTLE_ROYALE.md §11.8): its teams of two, its bots' levels'
    // range and its archnemesis; all empty for any other room.
    duos: listing.royale === undefined ? '' : listing.royale.duos === true ? '1' : '0',
    levels:
      listing.royale === undefined
        ? ''
        : `${listing.royale.levels.min}-${listing.royale.levels.max}`,
    arch: listing.royale === undefined ? '' : listing.royale.archnemesis ? '1' : '0',
  };
}

/**
 * The lobby data Steam's search must match for Find a game: ours, on this protocol, not under
 * way. Steam filters by it before its cap of 50 a search — on 480, shared by every developer's
 * tests, ours were otherwise almost never among them (2026-11-11).
 */
export function lobbyFilter(game: LobbyGame | null = null): Record<string, string> {
  // One kind of game asked for by its own key, so that a kind few host — a battle royale's — is
  // not crowded out of the 50 by the rest (§11.8).
  return {
    [LOBBY_TAG]: String(PROTOCOL_VERSION),
    running: '0',
    ...(game === null ? {} : { game }),
  };
}

const count = (text: string | undefined, min: number, max: number): number | null => {
  if (text === undefined || !/^\d{1,2}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
};

/**
 * A listed lobby as Find a game's row, its code its owner's; null for one not ours, on
 * another protocol, or garbled — anyone may write a lobby's data on 480.
 */
export function listingOfLobby(owner: string, data: Record<string, string>): RoomListing | null {
  if (data[LOBBY_TAG] !== String(PROTOCOL_VERSION) || data.running === '1') return null;
  const code = steamCodeOf(owner);
  const royale = data.game === 'royale';
  // Two at least for a single match; a campaign's room seats one to three; a battle royale's up
  // to its most.
  const most = royale ? ROYALE_MAX_PLAYERS : 8;
  const playerCount = count(data.players, data.campaign ? 1 : 2, most);
  const people = count(data.people, 1, most);
  const teamSize = count(data.teamSize, 1, 4);
  const host = (data.host ?? '').slice(0, 24);
  if (code === null || playerCount === null || people === null || teamSize === null) return null;
  if (host === '' || (data.towers !== '0' && data.towers !== '1')) return null;
  const difficulty = CampaignDifficultySchema.safeParse(data.campaign);
  const level = count(data.level, 0, 15);
  const levels = /^(\d{1,2})-(\d{1,2})$/.exec(data.levels ?? '');
  const [min, max] = [Number(levels?.[1]), Number(levels?.[2])];
  if (royale && (levels === null || min < 1 || min > max || max > MAX_LEVEL)) return null;
  return {
    code,
    host,
    people,
    playerCount,
    teamSize,
    towers: data.towers === '1',
    tournament:
      data.tournament === undefined || data.tournament === '' ? null : data.tournament.slice(0, 32),
    ...(difficulty.success ? { campaign: { difficulty: difficulty.data, level } } : {}),
    ...(royale
      ? {
          royale: { levels: { min, max }, archnemesis: data.arch === '1', duos: data.duos === '1' },
        }
      : {}),
  };
}
