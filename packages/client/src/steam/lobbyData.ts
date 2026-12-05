import { CampaignDifficultySchema } from '@bollfort/config';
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

export function lobbyDataOf(
  listing: Omit<RoomListing, 'code'>,
  running = false,
): Record<string, string> {
  return {
    [LOBBY_TAG]: String(PROTOCOL_VERSION),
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
  };
}

/**
 * The lobby data Steam's search must match for Find a game: ours, on this protocol, not under
 * way. Steam filters by it before its cap of 50 a search — on 480, shared by every developer's
 * tests, ours were otherwise almost never among them (2026-11-11).
 */
export function lobbyFilter(): Record<string, string> {
  return { [LOBBY_TAG]: String(PROTOCOL_VERSION), running: '0' };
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
  // Two at least for a single match; a campaign's room seats one to three.
  const playerCount = count(data.players, data.campaign ? 1 : 2, 8);
  const people = count(data.people, 1, 8);
  const teamSize = count(data.teamSize, 1, 4);
  const host = (data.host ?? '').slice(0, 24);
  if (code === null || playerCount === null || people === null || teamSize === null) return null;
  if (host === '' || (data.towers !== '0' && data.towers !== '1')) return null;
  const difficulty = CampaignDifficultySchema.safeParse(data.campaign);
  const level = count(data.level, 0, 15);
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
  };
}
