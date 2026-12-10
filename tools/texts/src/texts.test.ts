import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGES } from '@bollfort/config';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  collectionVersion,
  findCollections,
  save,
  serialise,
  textsOf,
  type Collection,
} from './files.js';
import { loadSuggestions } from './suggestions.js';
import {
  markCurrent,
  readGlossary,
  readNotes,
  readSources,
  sourcesPath,
  stateOf,
  translationStatus,
} from './translation.js';
import { findUsage } from './usage.js';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

describe('the texts files', () => {
  // Saving an edit rewrites a whole file: anything the serialiser lays out otherwise than the
  // file already is would turn up in the diff as changes nobody made.
  it('reads and writes every file back byte for byte', () => {
    const collections = findCollections(repo);
    expect(collections.map((c) => c.id)).toContain('game');
    expect(collections.map((c) => c.id)).toContain('style:wildwest');
    for (const collection of collections) {
      for (const path of collection.files) {
        const content = readFileSync(join(repo, path), 'utf8');
        expect(serialise(JSON.parse(content)), path).toBe(content);
      }
    }
  });
});

describe('saving', () => {
  let root: string;
  let collections: Collection[];
  const versions = (): Record<string, string> =>
    Object.fromEntries(collections.map((c) => [c.id, collectionVersion(c, root)]));

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'bollfort-texts-'));
    cpSync(join(repo, 'config/locale'), join(root, 'config/locale'), { recursive: true });
    const style = 'packages/client/src/styles/wildwest';
    mkdirSync(join(root, style), { recursive: true });
    cpSync(join(repo, style, 'texts.json'), join(root, style, 'texts.json'));
    collections = findCollections(root);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const read = (path: string): string => readFileSync(join(root, path), 'utf8');

  it('changes only the edited value, in the edited file', () => {
    const before = { en: read('config/locale/en.json'), de: read('config/locale/de.json') };
    const result = save(root, collections, versions(), [
      { collection: 'game', language: 'de', key: 'credits.title', value: 'Mitwirkende' },
    ]);
    expect(result).toEqual({ written: ['config/locale/de.json'], problems: [], conflicts: [] });
    expect(read('config/locale/en.json')).toBe(before.en);
    const changed = read('config/locale/de.json').split('\n');
    const original = before.de.split('\n');
    const differing = changed.filter((line, i) => line !== original[i]);
    expect(differing).toEqual(['  "credits.title": "Mitwirkende",']);
  });

  it('writes a plural form, and a style’s texts in their one file', () => {
    const plural = Object.entries(textsOf(collections[0]!, root).en).find(
      ([, text]) => typeof text !== 'string',
    )!;
    const [key, text] = plural;
    const form = Object.keys(text).find((f) => f === 'one')!;
    const result = save(root, collections, versions(), [
      { collection: 'game', language: 'en', key, form, value: `${(text as { one: string }).one}!` },
      {
        collection: 'style:wildwest',
        language: 'hes',
        key: 'wildwest.call.combat',
        value: 'Ziehe!',
      },
    ]);
    expect(result.problems).toEqual([]);
    expect(result.written.sort()).toEqual([
      'config/locale/en.json',
      'packages/client/src/styles/wildwest/texts.json',
    ]);
    const game = textsOf(collections[0]!, root);
    expect((game.en[key] as { one: string }).one).toBe(`${(text as { one: string }).one}!`);
    const style = collections.find((c) => c.id === 'style:wildwest')!;
    expect(textsOf(style, root).hes['wildwest.call.combat']).toBe('Ziehe!');
  });

  it('refuses the whole save when one edit drops a placeholder, writing nothing', () => {
    const before = read('config/locale/de.json');
    const result = save(root, collections, versions(), [
      { collection: 'game', language: 'de', key: 'credits.title', value: 'Mitwirkende' },
      { collection: 'game', language: 'de', key: 'credits.byline', value: 'Ein Spiel' },
    ]);
    expect(result.written).toEqual([]);
    expect(result.problems).toEqual(['game: de: placeholders of credits.byline: {}, not {name}']);
    expect(read('config/locale/de.json')).toBe(before);
  });

  it('refuses empty texts, unknown keys and a disclaimer without its names', () => {
    const result = save(root, collections, versions(), [
      { collection: 'game', language: 'de', key: 'credits.title', value: '  ' },
      { collection: 'game', language: 'de', key: 'no.such.key', value: 'x' },
      { collection: 'game', language: 'en', key: 'credits.disclaimer', value: 'A fan game.' },
    ]);
    expect(result.problems).toEqual([
      'game: empty: credits.title (de)',
      'game: no such text: no.such.key (de)',
      'game: en: credits.disclaimer must name Bollfort',
      'game: en: credits.disclaimer must name the original',
    ]);
  });

  it('adds a text a language lacks where English has it, and records its English', () => {
    const path = 'config/locale/de.json';
    const full = JSON.parse(read(path)) as Record<string, unknown>;
    const lines = read(path).split('\n');
    delete full['credits.title'];
    writeFileSync(join(root, path), serialise(full));
    const result = save(root, collections, versions(), [
      { collection: 'game', language: 'de', key: 'credits.title', value: 'Mitwirkende' },
    ]);
    expect(result.problems).toEqual([]);
    // Back where English has it: the file as it was, but for the one line.
    const differing = read(path)
      .split('\n')
      .filter((line, i) => line !== lines[i]);
    expect(differing).toEqual(['  "credits.title": "Mitwirkende",']);
    const sources = readSources(root, sourcesPath('game', 'de'));
    expect(sources['credits.title']).toBe(textsOf(collections[0]!, root).en['credits.title']);
  });

  it('adds a plural form its rules ask for, and refuses a form that is none', () => {
    const game = textsOf(collections[0]!, root);
    const [key] = Object.entries(game.de).find(([, t]) => typeof t !== 'string' && 'one' in t)!;
    const full = JSON.parse(read('config/locale/de.json')) as Record<string, { one?: string }>;
    delete full[key]!.one;
    writeFileSync(join(root, 'config/locale/de.json'), serialise(full));
    expect(
      save(root, collections, versions(), [
        { collection: 'game', language: 'de', key, form: 'lots', value: 'x' },
      ]).problems,
    ).toEqual([`game: no such form: ${key} (de, lots)`]);
    const result = save(root, collections, versions(), [
      { collection: 'game', language: 'de', key, form: 'one', value: 'ein {n}' },
    ]);
    expect(result.problems.filter((p) => !p.includes('placeholders'))).toEqual([]);
  });

  it('records a text marked still right, changing no text', () => {
    const before = read('config/locale/hes.json');
    const result = save(
      root,
      collections,
      versions(),
      [],
      [{ collection: 'style:wildwest', language: 'hes', key: 'wildwest.call.combat' }],
    );
    expect(result).toEqual({ written: [], problems: [], conflicts: [] });
    expect(read('config/locale/hes.json')).toBe(before);
    const style = collections.find((c) => c.id === 'style:wildwest')!;
    expect(readSources(root, sourcesPath('style', 'hes'))['wildwest.call.combat']).toBe(
      textsOf(style, root).en['wildwest.call.combat'],
    );
  });

  it('refuses a collection whose files changed since the page read them', () => {
    const seen = versions();
    writeFileSync(join(root, 'config/locale/hes.json'), read('config/locale/hes.json') + '\n');
    const result = save(root, collections, seen, [
      { collection: 'game', language: 'de', key: 'credits.title', value: 'Mitwirkende' },
    ]);
    expect(result).toEqual({ written: [], problems: [], conflicts: ['game'] });
  });
});

describe('the translators’ files', () => {
  const collections = findCollections(repo).filter((c) => c.group !== 'supporter');
  const english = new Set(collections.flatMap((c) => Object.keys(textsOf(c, repo).en)));

  it('note only texts there are, and give terms only in languages the game speaks', () => {
    for (const key of Object.keys(readNotes(repo))) expect(english, key).toContain(key);
    expect(Object.keys(readGlossary(repo))).toContain('castle');
  });

  it('record only texts there are', () => {
    for (const language of LANGUAGES) {
      if (language === 'en') continue;
      for (const key of Object.keys(readSources(repo, sourcesPath('game', language)))) {
        expect(english, `${key} (${language})`).toContain(key);
      }
    }
  });

  it('tell a text missing, outdated, or made from the English now', () => {
    expect(stateOf('Fire!', undefined, undefined)).toBe('missing');
    expect(stateOf('Fire!', 'Feuer!', 'Fire')).toBe('outdated');
    expect(stateOf('Fire!', 'Feuer!', undefined)).toBe('outdated');
    expect(stateOf({ one: 'a', other: 'b' }, 'x', { one: 'a', other: 'b' })).toBe('current');
  });

  it('mark a language’s texts made from the English now, so none is outdated', () => {
    const root = mkdtempSync(join(tmpdir(), 'bollfort-mark-'));
    try {
      cpSync(join(repo, 'config/locale'), join(root, 'config/locale'), { recursive: true });
      const game = findCollections(root);
      const status = (): number =>
        translationStatus(root, game).find((s) => s.language === 'de')!.outdated;
      expect(status()).toBeGreaterThan(1000);
      expect(markCurrent(root, game, 'de', new Set(['credits.title']))).toBe(1);
      expect(markCurrent(root, game, 'de')).toBeGreaterThan(1000);
      expect(status()).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('suggestions', () => {
  it('offers those made against the text as it is, and no others', () => {
    const root = mkdtempSync(join(tmpdir(), 'bollfort-suggest-'));
    try {
      cpSync(join(repo, 'config/locale'), join(root, 'config/locale'), { recursive: true });
      const collections = findCollections(root);
      const texts = textsOf(collections[0]!, root);
      const title = texts.de['credits.title'] as string;
      const byline = texts.de['credits.byline'] as string;
      const [plural, forms] = Object.entries(texts.en).find(([, t]) => typeof t !== 'string')!;
      const one = (forms as { one: string }).one;
      writeFileSync(
        join(root, 'suggestions.json'),
        JSON.stringify({
          suggestions: [
            {
              key: 'credits.title',
              language: 'de',
              current: title,
              suggested: 'Mitwirkende',
              reason: 'why',
            },
            { key: 'credits.byline', language: 'de', current: 'older', suggested: 'x {name}' },
            {
              key: 'credits.byline',
              language: 'hes',
              current: 'older',
              suggested: texts.hes['credits.byline'],
            },
            { key: plural, language: 'en', form: 'one', current: one, suggested: `${one}!` },
            { key: 'no.such', language: 'de', current: 'a', suggested: 'b' },
            { key: plural, language: 'en', current: one, suggested: 'a plural needs its form' },
          ],
        }),
      );
      const { suggestions, unknown } = loadSuggestions(
        root,
        collections,
        join(root, 'suggestions.json'),
      );
      expect(suggestions.map((s) => [s.key, s.language, s.collection, s.status])).toEqual([
        ['credits.title', 'de', 'game', 'open'],
        ['credits.byline', 'de', 'game', 'outdated'],
        ['credits.byline', 'hes', 'game', 'applied'],
        [plural, 'en', 'game', 'open'],
      ]);
      expect(suggestions[0]!.reason).toBe('why');
      expect(byline).not.toBe('older');
      expect(unknown).toEqual(['no.such (de)', `${plural} (en)`]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('where a text is used', () => {
  it('finds keys named whole, and keys built at runtime', () => {
    const root = mkdtempSync(join(tmpdir(), 'bollfort-usage-'));
    try {
      mkdirSync(join(root, 'packages/client/src'), { recursive: true });
      mkdirSync(join(root, 'config'));
      writeFileSync(
        join(root, 'packages/client/src/a.ts'),
        "t('menu.play');\nconst x = t(`award.${id}.detail`);\nt('tower.' + kind);\n" +
          't(`${style}.call.${phase}`);\nt(`${group}.${name}`);\n',
      );
      writeFileSync(join(root, 'packages/client/src/a.test.ts'), "t('menu.quit');\n");
      const usage = findUsage(root, [
        'menu.play',
        'menu.quit',
        'award.wrecker.detail',
        'award.wrecker',
        'tower.bertha',
        'sports.call.combat',
      ]);
      const a = 'packages/client/src/a.ts';
      expect(usage.get('menu.play')).toEqual({ exact: [{ file: a, line: 1 }], built: [] });
      expect(usage.get('menu.quit')).toEqual({ exact: [], built: [] });
      expect(usage.get('award.wrecker.detail')!.built).toEqual([{ file: a, line: 2 }]);
      expect(usage.get('award.wrecker')!.built).toEqual([]);
      expect(usage.get('tower.bertha')!.built).toEqual([{ file: a, line: 3 }]);
      // `${group}.${name}` says nothing of which keys, so it is no use of any.
      expect(usage.get('sports.call.combat')!.built).toEqual([{ file: a, line: 4 }]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
