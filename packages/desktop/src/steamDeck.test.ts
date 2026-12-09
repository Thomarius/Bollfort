import { describe, expect, it } from 'vitest';

import { isSteamDeck } from './steamDeck.js';

describe('the Steam Deck', () => {
  const machine =
    (vendor: string, board: string) =>
    (path: string): string | null =>
      path.endsWith('sys_vendor')
        ? `${vendor}\n`
        : path.endsWith('board_name')
          ? `${board}\n`
          : null;

  it('is told by Steam', () => {
    expect(isSteamDeck({ SteamDeck: '1' }, () => null, 'linux')).toBe(true);
  });

  it('is known by its board, an LCD Deck or an OLED', () => {
    expect(isSteamDeck({}, machine('Valve', 'Jupiter'), 'linux')).toBe(true);
    expect(isSteamDeck({}, machine('Valve', 'Galileo'), 'linux')).toBe(true);
  });

  it('is nothing else', () => {
    expect(isSteamDeck({}, machine('LENOVO', '20XW'), 'linux')).toBe(false);
    expect(isSteamDeck({}, () => null, 'linux')).toBe(false);
    expect(isSteamDeck({ SteamDeck: '0' }, machine('Valve', 'Jupiter'), 'win32')).toBe(false);
  });
});
