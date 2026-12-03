import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

  it('refuses a collection whose files changed since the page read them', () => {
    const seen = versions();
    writeFileSync(join(root, 'config/locale/hes.json'), read('config/locale/hes.json') + '\n');
    const result = save(root, collections, seen, [
      { collection: 'game', language: 'de', key: 'credits.title', value: 'Mitwirkende' },
    ]);
    expect(result).toEqual({ written: [], problems: [], conflicts: ['game'] });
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
