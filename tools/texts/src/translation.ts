// What a translator needs beside the texts (PLAN §11 item 19, L5; docs/TRANSLATING.md), kept in
// `config/translation/`: notes on keys, a glossary of the game's fixed terms, and for each
// language the English each of its texts was translated from, so a text whose English has
// changed since shows as outdated, with the English it was made from. The supporter styles'
// records are kept in their own repository (`supporter/translation/`), so no key of theirs is
// named here.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  LANGUAGES,
  LocaleSchema,
  type Language,
  type Locale,
  type LocaleText,
} from '@bollfort/config';

import { serialise, textsOf, type Collection, type Texts } from './files.js';

export const TRANSLATION_DIR = 'config/translation';
const SUPPORTER_TRANSLATION_DIR = 'supporter/translation';

/** A note on a key, by key: where it is shown, what its placeholders hold, its room. */
export type Notes = Record<string, string>;

/** A term, by its English: what it means in the game, and how each language says it. */
export type Glossary = Record<string, { note?: string } & Partial<Record<Language, string>>>;

/** For one language, by key: the English its text was translated from. */
export type Sources = Locale;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A file of notes, refused unless every note is a string. */
export function parseNotes(json: unknown): Notes {
  if (!isObject(json) || !Object.values(json).every((v) => typeof v === 'string')) {
    throw new Error('notes.json: every key must have a string');
  }
  return json as Notes;
}

/** The glossary, refused unless each term's fields are a note or a language's word. */
export function parseGlossary(json: unknown): Glossary {
  if (!isObject(json)) throw new Error('glossary.json: not an object');
  for (const [term, entry] of Object.entries(json)) {
    if (!isObject(entry)) throw new Error(`glossary.json: "${term}" is not an object`);
    for (const [field, value] of Object.entries(entry)) {
      if (field !== 'note' && !(LANGUAGES as readonly string[]).includes(field)) {
        throw new Error(`glossary.json: "${term}" names no language the game speaks: ${field}`);
      }
      if (typeof value !== 'string') throw new Error(`glossary.json: "${term}".${field}`);
    }
  }
  return json as Glossary;
}

function readJson(path: string): unknown {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : {};
}

function writeJson(path: string, json: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.saving`;
  writeFileSync(temporary, serialise(json), 'utf8');
  renameSync(temporary, path);
}

export function readNotes(root: string): Notes {
  return parseNotes(readJson(join(root, TRANSLATION_DIR, 'notes.json')));
}

export function readGlossary(root: string): Glossary {
  return parseGlossary(readJson(join(root, TRANSLATION_DIR, 'glossary.json')));
}

/** Where a collection's records of a language are: the supporter styles' in their repository. */
export function sourcesPath(group: Collection['group'], language: Language): string {
  const dir = group === 'supporter' ? SUPPORTER_TRANSLATION_DIR : TRANSLATION_DIR;
  return `${dir}/sources/${language}.json`;
}

export function readSources(root: string, path: string): Sources {
  return LocaleSchema.parse(readJson(join(root, path)));
}

/** Written with its keys sorted, so a record changes by the lines of the texts it records. */
export function writeSources(root: string, path: string, sources: Sources): void {
  const sorted = Object.fromEntries(
    Object.keys(sources)
      .sort()
      .map((key) => [key, sources[key]]),
  );
  writeJson(join(root, path), sorted);
}

const same = (a: LocaleText | undefined, b: LocaleText | undefined): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * A language's text against English: missing; outdated, when the English it was translated from
 * is not the English now (or was never recorded); or current.
 */
export function stateOf(
  english: LocaleText,
  text: LocaleText | undefined,
  source: LocaleText | undefined,
): 'missing' | 'outdated' | 'current' {
  if (text === undefined) return 'missing';
  return same(english, source) ? 'current' : 'outdated';
}

export interface LanguageStatus {
  language: Language;
  total: number;
  missing: number;
  outdated: number;
}

/** How far along each language other than English is, over the collections given. */
export function translationStatus(root: string, collections: Collection[]): LanguageStatus[] {
  const texts = collections.map((collection) => ({ collection, texts: textsOf(collection, root) }));
  return LANGUAGES.filter((language) => language !== 'en').map((language) => {
    const status: LanguageStatus = { language, total: 0, missing: 0, outdated: 0 };
    for (const { collection, texts: all } of texts) {
      const sources = readSources(root, sourcesPath(collection.group, language));
      for (const [key, english] of Object.entries(all.en)) {
        status.total++;
        const state = stateOf(english, all[language][key], sources[key]);
        if (state === 'missing') status.missing++;
        if (state === 'outdated') status.outdated++;
      }
    }
    return status;
  });
}

/**
 * Records `keys` of `language` — every text it has, when none are named — as translated from
 * the English now in the files: after a translation made outside the page, or one looked at and
 * found still right.
 */
export function markCurrent(
  root: string,
  collections: Collection[],
  language: Language,
  keys?: ReadonlySet<string>,
): number {
  let marked = 0;
  const byPath = new Map<string, { group: Collection['group']; texts: Texts[] }>();
  for (const collection of collections) {
    const path = sourcesPath(collection.group, language);
    const entry = byPath.get(path) ?? { group: collection.group, texts: [] };
    entry.texts.push(textsOf(collection, root));
    byPath.set(path, entry);
  }
  for (const [path, { texts }] of byPath) {
    const sources = readSources(root, path);
    let changed = false;
    for (const all of texts) {
      for (const [key, english] of Object.entries(all.en)) {
        if (keys !== undefined && !keys.has(key)) continue;
        if (all[language][key] === undefined || same(sources[key], english)) continue;
        sources[key] = english;
        marked++;
        changed = true;
      }
    }
    if (changed) writeSources(root, path, sources);
  }
  return marked;
}

/** The English of `keys` now, recorded into `sources` in place: the texts just saved. */
export function recordSources(sources: Sources, english: Locale, keys: Iterable<string>): void {
  for (const key of keys) {
    const text = english[key];
    if (text !== undefined) sources[key] = text;
  }
}
