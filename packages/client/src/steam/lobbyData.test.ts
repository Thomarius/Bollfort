import { PROTOCOL_VERSION } from '@bollfort/protocol';
import { describe, expect, it } from 'vitest';

import { LOBBY_TAG, listingOfLobby, lobbyDataOf, lobbyFilter } from './lobbyData.js';
import { steamCodeOf } from './steamCode.js';

const HOST = '76561198005395758';

describe('a Steam lobby’s data', () => {
  it('is the room’s listing, read back as a row under its host’s code', () => {
    const listing = {
      host: 'Arnoldex',
      people: 2,
      playerCount: 6,
      teamSize: 2,
      towers: true,
      tournament: 'The Ravens',
    };
    expect(listingOfLobby(HOST, lobbyDataOf(listing))).toEqual({
      ...listing,
      code: steamCodeOf(HOST),
    });
    expect(listingOfLobby(HOST, lobbyDataOf({ ...listing, tournament: null }))?.tournament).toBe(
      null,
    );
  });

  it('carries a campaign’s room, its difficulty and level, for Find a game to mark', () => {
    const listing = {
      host: 'Arnoldex',
      people: 1,
      playerCount: 2,
      teamSize: 2,
      towers: false,
      tournament: null,
    };
    const campaign = { difficulty: 'veteran' as const, level: 3 };
    expect(listingOfLobby(HOST, lobbyDataOf({ ...listing, campaign }))?.campaign).toEqual(campaign);
    const unset = { ...campaign, level: null };
    expect(listingOfLobby(HOST, lobbyDataOf({ ...listing, campaign: unset }))?.campaign).toEqual(
      unset,
    );
    expect(listingOfLobby(HOST, lobbyDataOf(listing))?.campaign).toBeUndefined();
  });

  it('carries a battle royale’s room, up to its most players, and asks Steam for it alone', () => {
    const listing = {
      host: 'Arnoldex',
      people: 3,
      playerCount: 48,
      teamSize: 2,
      towers: true,
      tournament: null,
      royale: { levels: { min: 3, max: 9 }, archnemesis: true, duos: true },
    };
    const data = lobbyDataOf(listing);
    expect(listingOfLobby(HOST, data)).toEqual({ ...listing, code: steamCodeOf(HOST) });
    expect(data.game).toBe('royale');
    expect(lobbyDataOf({ ...listing, royale: undefined }).game).toBe('match');
    // A versus room still seats eight at most; a garbled range is no row.
    expect(listingOfLobby(HOST, { ...data, game: 'match' })).toBeNull();
    expect(listingOfLobby(HOST, { ...data, levels: '9-3' })).toBeNull();
    expect(listingOfLobby(HOST, { ...data, levels: '' })).toBeNull();
    const matches = (filter: Record<string, string>): boolean =>
      Object.entries(filter).every(([key, value]) => data[key] === value);
    expect(matches(lobbyFilter('royale'))).toBe(true);
    expect(matches(lobbyFilter('match'))).toBe(false);
    expect(matches(lobbyFilter())).toBe(true);
  });

  it('is no row of ours on another protocol, untagged, or garbled', () => {
    const good = lobbyDataOf({
      host: 'Bo',
      people: 1,
      playerCount: 4,
      teamSize: 1,
      towers: false,
      tournament: null,
    });
    expect(listingOfLobby(HOST, { ...good, [LOBBY_TAG]: String(PROTOCOL_VERSION - 1) })).toBeNull();
    expect(listingOfLobby(HOST, { name: 'Spacewar lobby' })).toBeNull();
    expect(listingOfLobby(HOST, { ...good, players: '99' })).toBeNull();
    expect(listingOfLobby(HOST, { ...good, host: '' })).toBeNull();
    expect(listingOfLobby('109775240000000000', good)).toBeNull();
    // A match under way, its lobby joinable for a player away (S3.6): never listed.
    expect(listingOfLobby(HOST, { ...good, running: '1' })).toBeNull();
    const running = lobbyDataOf(
      { host: 'Bo', people: 1, playerCount: 4, teamSize: 1, towers: false, tournament: null },
      true,
    );
    expect(listingOfLobby(HOST, running)).toBeNull();
  });

  it('is matched by Steam’s search filter while open, and not once its match runs', () => {
    const listing = { host: 'Bo', people: 1, playerCount: 4, teamSize: 1, towers: false };
    const matches = (data: Record<string, string>): boolean =>
      Object.entries(lobbyFilter()).every(([key, value]) => data[key] === value);
    expect(matches(lobbyDataOf({ ...listing, tournament: null }))).toBe(true);
    expect(matches(lobbyDataOf({ ...listing, tournament: null }, true))).toBe(false);
    expect(lobbyFilter()[LOBBY_TAG]).toBe(String(PROTOCOL_VERSION));
  });
});
