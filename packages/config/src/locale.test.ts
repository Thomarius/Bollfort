import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { locales } from './locales.js';
import {
  INTL_LOCALES,
  LANGUAGES,
  LANGUAGE_NAMES,
  OFFERED_LANGUAGES,
  STEAM_LANGUAGES,
  choosePlurals,
  inlinePluralProblems,
  isDraft,
  languageOfSteam,
  localeProblems,
  placeholders,
} from './locale.js';

describe('the locales', () => {
  it('has a file and a name for every language', () => {
    for (const language of LANGUAGES) {
      expect(locales[language]).toBeDefined();
      expect(LANGUAGE_NAMES[language].length).toBeGreaterThan(0);
    }
  });

  // A file added without its row in `LANGUAGE_TABLE` would never be shown, nor checked.
  it('reads every file in config/locale/, and no language without one', () => {
    const files = readdirSync(new URL('../../../config/locale/', import.meta.url))
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length))
      .sort();
    expect(files).toEqual([...LANGUAGES].sort());
  });

  // As the credits' test fails on a sound without a credit: a text added to the game cannot
  // be forgotten in a language, nor a placeholder dropped from a translation.
  it('gives every language exactly English’s texts, with the same placeholders', () => {
    for (const language of LANGUAGES) {
      const draft = isDraft(language);
      expect(localeProblems(locales.en, locales[language], { draft }), language).toEqual([]);
    }
  });

  // English's `one` is 1 alone, so its form may write "1 point"; French's and Portuguese's take 0
  // too, Russian's 21, so a translation copying that "1" said "1 point" for none (2026-12-12).
  it('writes the count, not a 1, where a language’s `one` takes other numbers', () => {
    for (const language of LANGUAGES) {
      const rules = new Intl.PluralRules(INTL_LOCALES[language]);
      if ([0, 21].every((n) => rules.select(n) !== 'one')) continue;
      for (const [key, text] of Object.entries(locales[language])) {
        if (typeof text === 'string' || key === 'ordinal' || text.one === undefined) continue;
        expect(/(^|[^\d{])1(?!\d)/.test(text.one), `${key} (${language})`).toBe(false);
      }
    }
  });

  // Polish and Russian need `few` and `many` beside `one` and `other`; a text without them would
  // fall back to `other` and read wrong. `ordinal` takes the ordinal rules ("1st", "2nd").
  it('gives every plural each form its language’s rules ask for', () => {
    for (const language of LANGUAGES) {
      for (const [key, text] of Object.entries(locales[language])) {
        if (typeof text === 'string') continue;
        const type = key === 'ordinal' ? 'ordinal' : 'cardinal';
        const rules = new Intl.PluralRules(INTL_LOCALES[language], { type });
        const lacking = rules.resolvedOptions().pluralCategories.filter((form) => !(form in text));
        expect(lacking, `${key} (${language})`).toEqual([]);
      }
    }
  });

  // A count inside a sentence (PLAN L9) is held to the same rules: Russian's "{r, plural, …}"
  // needs `one`, `few`, `many` and `other`, English's `one` and `other`.
  it('gives every inline plural each form its language’s rules ask for', () => {
    for (const language of LANGUAGES) {
      const categories = new Intl.PluralRules(INTL_LOCALES[language]).resolvedOptions()
        .pluralCategories;
      for (const [key, text] of Object.entries(locales[language])) {
        expect(inlinePluralProblems(text, categories), `${key} (${language})`).toEqual([]);
      }
    }
  });

  it('counts a plural’s placeholders across all its forms', () => {
    expect([...placeholders('{name} — {n} lives left')].sort()).toEqual(['n', 'name']);
    expect([...placeholders({ one: 'a life', other: '{n} lives' })]).toEqual(['n']);
    expect(
      [...placeholders('{n, plural, one {a {kind} block} other {# blocks}} by {name}')].sort(),
    ).toEqual(['kind', 'n', 'name']);
  });

  it('chooses each count’s own form in a sentence', () => {
    const text =
      'jumps {n, plural, one {once} other {# times}} within {r, plural, one {# block} other {# blocks}}';
    const english = (n: number): string => (n === 1 ? 'one' : 'other');
    expect(choosePlurals(text, { n: 1, r: 4 }, english)).toBe('jumps once within {r} blocks');
    expect(choosePlurals(text, { n: 3, r: 1 }, english)).toBe('jumps {n} times within {r} block');
    expect(choosePlurals('{n} points', { n: 1 }, english)).toBe('{n} points');
  });

  it('reports an inline plural lacking a form, or written wrongly', () => {
    expect(
      inlinePluralProblems('{r, plural, one {# блок} other {# блока}}', ['one', 'few']),
    ).toEqual(['{r} lacks few']);
    expect(inlinePluralProblems('{r, plural, one {# block} lots {# blocks}}', ['one'])).toEqual([
      '{r} lacks other',
      '{r} has no form lots',
    ]);
    expect(inlinePluralProblems('{r, plural, one {# block', ['one'])).toHaveLength(1);
  });

  it('lets a draft lack texts, but not add or garble one', () => {
    const reference = { a: 'Hello {name}', b: 'Bye' };
    expect(localeProblems(reference, { a: 'Hallo' }, { draft: true })).toEqual([
      'placeholders of a: {}, not {name}',
    ]);
    expect(localeProblems(reference, { b: 'Tschüss', c: 'extra' }, { draft: true })).toEqual([
      'unknown: c',
    ]);
  });

  it('reports what a translation lacks, adds, or garbles', () => {
    const reference = { a: 'Hello {name}', b: 'Bye', c: { one: '{n} life', other: '{n} lives' } };
    expect(
      localeProblems(reference, { a: 'Hallo', c: { other: '{n} Leben' }, d: 'extra' }),
    ).toEqual(['placeholders of a: {}, not {name}', 'missing: b', 'unknown: d']);
  });

  it('keeps the names the disclaimer must carry, in every language', () => {
    // credits.ts marks them in the text by pattern. A draft without it shows English's.
    for (const language of LANGUAGES) {
      const text = locales[language]['credits.disclaimer'];
      if (text === undefined && isDraft(language)) continue;
      expect(text).toMatch(/Bollfort/);
      expect(text).toMatch(/Rampart/);
    }
  });
});

describe('the languages', () => {
  it('takes Steam’s language on the first start where the game speaks it, else English', () => {
    expect(languageOfSteam('german')).toBe('de');
    expect(languageOfSteam('english')).toBe('en');
    expect(languageOfSteam('klingon')).toBe('en');
    expect(languageOfSteam(null)).toBe('en');
  });

  it('offers no draft, to players or to Steam', () => {
    for (const language of OFFERED_LANGUAGES) expect(isDraft(language)).toBe(false);
    for (const language of Object.keys(STEAM_LANGUAGES)) {
      expect(OFFERED_LANGUAGES).toContain(language);
    }
  });

  it('gives Steam no word for Hessian, and no two languages the same', () => {
    expect(STEAM_LANGUAGES.hes).toBeUndefined();
    const words = Object.values(STEAM_LANGUAGES);
    expect(new Set(words).size).toBe(words.length);
  });
});
