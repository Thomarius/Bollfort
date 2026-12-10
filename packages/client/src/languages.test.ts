import {
  LANGUAGES,
  LANGUAGE_NAMES,
  defaultAudioManifest,
  placeholders,
  type Language,
  type TextKey,
} from '@bollfort/config';
import { locales } from '@bollfort/config/locales';
import type { Seat } from '@bollfort/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { filtersMarkup, gamesMarkup } from './browser.js';
import { creditsHtml } from './credits.js';
import { setLanguage, t } from './i18n.js';
import { lobbyMarkup, type LobbyView } from './lobby.js';
import { escape } from './html.js';
import { galleryMarkup } from './looks.js';

/*
 * The main screens in every language but English (PLAN 11.20, §11 item 19 L6): a key or a
 * `{placeholder}` showing through would mean a text the mechanism missed, which the English
 * tests cannot see. What each screen must say is read from the language's own file, so a
 * language added is tested without a line here; a draft's missing texts show in English.
 * Hessian keeps the disclaimer in German (the user's choice, 2026-11-01).
 */
const OTHERS = LANGUAGES.filter((language) => language !== 'en').map((language) => ({
  language,
  name: LANGUAGE_NAMES[language],
}));

/** A text as the language in use shows it: its own, or English's where a draft lacks it. */
const shown = (key: TextKey): string => escape(t(key));

function seat(playerId: number, name: string): Seat {
  return { playerId, name, isBot: false, connected: true, ready: false, special: null };
}

function view(over: Partial<LobbyView> = {}): LobbyView {
  return {
    code: 'ABC123',
    playerCount: 4,
    hostId: 0,
    humanPlayer: 0,
    seats: [seat(0, 'Ada'), seat(1, 'Bo')],
    bots: [5, 5, 5, 5],
    settings: { maxRounds: 10, teamSize: 2, continues: 2, specials: false },
    settingBounds: {
      maxRounds: { min: 5, max: 20 },
      teamSize: { min: 1, max: 4 },
      continues: { min: 0, max: 4 },
    },
    teams: [0, 0, 1, 1],
    playerLimits: { min: 2, max: 8 },
    seed: 42,
    hostBot: null,
    ...over,
  };
}

/** A key of the locale, written as one ("menu.play", "award.wrecker.detail"). */
const KEY = new RegExp(
  `\\b(${Object.keys(locales.en)
    .map((k) => k.replace(/\./g, '\\.'))
    .join('|')})\\b`,
);

function clean(html: string): void {
  expect(html).not.toMatch(/\{\w+\}/);
  expect(html).not.toMatch(KEY);
}

describe.each(OTHERS)('in $name', ({ language }: { language: Language }) => {
  beforeAll(() => setLanguage(language));
  afterAll(() => setLanguage('en'));

  it('writes the lobby, for the host and for a guest', () => {
    const host = lobbyMarkup(view());
    clean(host);
    expect(host).toContain(shown('lobby.start'));
    expect(host).toContain(escape(t('team.name', { letter: 'A' })));
    clean(
      lobbyMarkup(
        view({
          humanPlayer: 1,
          settings: { maxRounds: 10, teamSize: 1, continues: 2, specials: false },
        }),
      ),
    );
  });

  it('writes the open games, the gallery and the credits', () => {
    clean(
      gamesMarkup([
        {
          code: 'ABC123',
          host: 'Ada',
          people: 1,
          playerCount: 4,
          teamSize: 2,
          towers: true,
          tournament: null,
        },
      ]),
    );
    clean(gamesMarkup([]));
    clean(filtersMarkup({ game: 'campaign', mode: 'teams', towers: 'on' }));
    const gallery = galleryMarkup({ build: 'pixel', combat: 'random' }, 'build');
    clean(gallery);
    expect(gallery).toContain(shown('style.pixel'));
    const credits = creditsHtml(defaultAudioManifest);
    clean(credits);
    // The disclaimer's longest stretch between the names credits.ts marks in it.
    const stretch = t('credits.disclaimer')
      .split(/Bollfort|Rampart/)
      .reduce((a, b) => (b.length > a.length ? b : a), '');
    expect(credits).toContain(escape(stretch.trim()));
  });

  it('fills every text, given its placeholders', () => {
    for (const key of Object.keys(locales.en) as TextKey[]) {
      const params = Object.fromEntries(
        [...placeholders(locales.en[key]!)].map((name) => [name, name === 'n' ? 2 : 'X']),
      );
      expect(t(key, params), key).not.toMatch(/\{\w+\}/);
    }
  });
});
