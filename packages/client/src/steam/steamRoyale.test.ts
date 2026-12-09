import type { ServerMessage } from '@bollfort/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameHost } from '../host.js';
import { keptMatch } from './backToMatch.js';
import { steamCodeOf } from './steamCode.js';
import type { SteamPlay } from './steamPlay.js';
import {
  guestSteamRoyale,
  hostSteamRoyale,
  royaleListingOf,
  royaleOpenness,
  type RoyaleGameState,
} from './steamRoyale.js';

const ME = '76561198005395758';
const HOST = '76561198000000001';
const LOBBY = '109775240000000001';

type RoyaleRoom = Extract<ServerMessage, { type: 'royaleRoom' }>;

/** A battle royale's lobby with these people seated, the rest of its players bots. */
function room(people: number, players = 16, started = false): RoyaleRoom {
  return {
    type: 'royaleRoom',
    code: 'ROYAL1',
    duos: false,
    seats: Array.from({ length: people }, (_, i) => ({
      playerId: i,
      name: `P${i}`,
      isBot: false,
      connected: true,
      ready: true,
      special: null,
      steamId: null,
    })),
    players,
    levels: { min: 3, max: 6 },
    specials: false,
    archnemesis: null,
    playerLimits: { min: 2, max: 64 },
    hostId: 0,
    started,
  };
}

const LOBBY_STATE: RoyaleGameState = { started: false, over: false, round: 0 };
const PLAYING: RoyaleGameState = { started: true, over: false, round: 3 };
const OVER: RoyaleGameState = { started: true, over: true, round: 7 };

/** The app's side, recording what the page asked of it. */
function fakePlay() {
  const asked: string[] = [];
  const host = {
    lobbyCreate: (kind: string) => {
      asked.push(`create ${kind}`);
      return Promise.resolve(LOBBY);
    },
    lobbyRoom: (r: string | null) => asked.push(`room ${r}`),
    lobbyData: (data: Record<string, string>) =>
      asked.push(`data ${data.game} people=${data.people} running=${data.running}`),
    lobbyJoinable: (on: boolean) => asked.push(`joinable ${on}`),
    lobbyLeave: () => asked.push('leave'),
    lobbyInvite: () => asked.push('invite'),
    presence: (values: Record<string, string | null>) =>
      asked.push(`presence ${values.steam_display} ${values.round} ${values.connect}`),
  } as unknown as GameHost;
  const play: SteamPlay = { host, steamId: ME, name: 'Arnoldex', dial: () => ({}) as never };
  return { play, asked };
}

describe("a battle royale's Steam lobby (BATTLE_ROYALE §11.8)", () => {
  it('takes newcomers while a seat is free, and those seated back while the game runs', () => {
    expect(royaleOpenness(room(2), LOBBY_STATE)).toEqual({ joinable: true, newcomers: true });
    expect(royaleOpenness(room(16), LOBBY_STATE)).toEqual({ joinable: false, newcomers: false });
    expect(royaleOpenness(room(2), PLAYING)).toEqual({ joinable: true, newcomers: false });
    expect(royaleOpenness(room(2), OVER)).toEqual({ joinable: false, newcomers: false });
    expect(royaleOpenness(null, PLAYING)).toEqual({ joinable: true, newcomers: false });
  });

  it('lists the room as Find a game shows a battle royale', () => {
    expect(royaleListingOf({ ...room(3, 32), duos: true, archnemesis: 'Nemo' }, 'Ada')).toEqual({
      host: 'Ada',
      people: 3,
      playerCount: 32,
      teamSize: 2,
      towers: false,
      tournament: null,
      royale: { levels: { min: 3, max: 6 }, archnemesis: true, duos: true },
    });
  });

  it('is made with the room, listed until the game begins, and Join offered with it', async () => {
    const { play, asked } = fakePlay();
    const steam = await hostSteamRoyale(play, 'ROYAL1', 'friends');
    expect(steam.code).toBe(steamCodeOf(ME));
    steam.heard(room(1), LOBBY_STATE);
    steam.heard(room(2), LOBBY_STATE);
    steam.invite?.();
    steam.heard({ ...room(2), started: true }, PLAYING);
    expect(asked).toEqual([
      'create friends',
      'room ROYAL1',
      'joinable true',
      `presence #Lobby null +connect_lobby ${LOBBY}`,
      'data royale people=1 running=0',
      // Again for the table's size, the friends list's group.
      `presence #Lobby null +connect_lobby ${LOBBY}`,
      'data royale people=2 running=0',
      'invite',
      'presence #MatchRound 3 null',
      'data royale people=2 running=1',
    ]);
  });

  it('keeps its lobby while the game runs on without the host, and leaves it once over', async () => {
    const { play, asked } = fakePlay();
    const steam = await hostSteamRoyale(play, 'ROYAL1', 'friends');
    steam.heard(room(2), PLAYING);
    asked.length = 0;
    steam.left(PLAYING);
    expect(asked).toEqual(['presence null null null']);
    asked.length = 0;
    const done = await hostSteamRoyale(play, 'ROYAL1', null);
    // Taken up again, not made anew.
    expect(asked).toEqual(['room ROYAL1']);
    done.left(OVER);
    expect(asked.slice(-2)).toEqual(['room null', 'leave']);
  });
});

describe("a battle royale's guest under Steam", () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the game for Back to the match while it runs, forgetting it at its end or on leaving', () => {
    const { play, asked } = fakePlay();
    const steam = guestSteamRoyale(play, HOST, 'ROYAL1');
    expect(steam.code).toBe(steamCodeOf(HOST));
    expect(steam.invite).toBeUndefined();
    steam.heard(room(2), LOBBY_STATE);
    expect(keptMatch()).toBeNull();
    steam.heard(room(2), PLAYING);
    expect(keptMatch()).toMatchObject({ host: HOST, room: 'ROYAL1' });
    steam.heard(room(2), OVER);
    expect(keptMatch()).toBeNull();
    steam.heard(room(2), PLAYING);
    steam.left(PLAYING);
    expect(keptMatch()).toBeNull();
    expect(asked).toContain('leave');
  });
});
