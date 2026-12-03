// The game's texts as files: where they are, what they say, and writing edits back so that
// nothing but the edited values changes. Three kinds of file hold them: the shared locale, a
// file a language (`config/locale/`); each style's own `texts.json`, all three languages in
// one (`packages/client/src/styles/*/`); and the supporter styles' the same, in the private
// package where it is checked out (`supporter/src/*/`).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  LANGUAGES,
  LocaleSchema,
  localeProblems,
  type Language,
  type Locale,
  type LocaleText,
} from '@bollfort/config';

/** A set of texts kept together: the shared locale, or one style's. */
export interface Collection {
  /** `game`, or `style:wildwest`, `supporter:chess`. */
  id: string;
  group: 'game' | 'style' | 'supporter';
  /** Repository-relative paths, forward slashes, of the files it is read from. */
  files: string[];
  /** For a style, the folder's name; the game's is empty. */
  style: string;
}

/** An edit from the page: one language's text of one key, or one form of a plural. */
export interface Edit {
  collection: string;
  language: Language;
  key: string;
  /** The plural form, for a plural; absent for a sentence. */
  form?: string;
  value: string;
}

export type Texts = Record<Language, Locale>;

const LOCALE_DIR = 'config/locale';
const STYLES_DIR = 'packages/client/src/styles';
const SUPPORTER_DIR = 'supporter/src';

function styleFolders(root: string, dir: string): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(full, entry.name, 'texts.json')))
    .map((entry) => entry.name)
    .sort();
}

/** Every collection under `root`, the supporter styles' only where the package is there. */
export function findCollections(root: string): Collection[] {
  const game: Collection = {
    id: 'game',
    group: 'game',
    files: LANGUAGES.map((language) => `${LOCALE_DIR}/${language}.json`),
    style: '',
  };
  const styles = styleFolders(root, STYLES_DIR).map((style): Collection => ({
    id: `style:${style}`,
    group: 'style',
    files: [`${STYLES_DIR}/${style}/texts.json`],
    style,
  }));
  const supporter = styleFolders(root, SUPPORTER_DIR).map((style): Collection => ({
    id: `supporter:${style}`,
    group: 'supporter',
    files: [`${SUPPORTER_DIR}/${style}/texts.json`],
    style,
  }));
  return [game, ...styles, ...supporter];
}

/** A file's contents as read, and the parsed JSON: edits are made on that, in its own order. */
interface Raw {
  path: string;
  content: string;
  json: Record<string, unknown>;
}

function readRaw(root: string, path: string): Raw {
  const content = readFileSync(join(root, path), 'utf8');
  return { path, content, json: JSON.parse(content) as Record<string, unknown> };
}

/** The texts of one language held in a file: the file itself, or its language's member. */
function localeIn(collection: Collection, raws: Raw[], language: Language): Locale {
  if (collection.group === 'game') {
    return raws[LANGUAGES.indexOf(language)]!.json as Locale;
  }
  return (raws[0]!.json[language] ?? {}) as Locale;
}

/** A collection's texts by language, as on disk. */
export function textsOf(collection: Collection, root: string): Texts {
  const raws = collection.files.map((path) => readRaw(root, path));
  return Object.fromEntries(
    LANGUAGES.map((language) => [language, localeIn(collection, raws, language)]),
  ) as Texts;
}

/** How a file is written: as prettier leaves JSON, two spaces, LF, a final newline. */
export function serialise(json: unknown): string {
  return `${JSON.stringify(json, null, 2)}\n`;
}

export function versionOf(content: string): string {
  return createHash('sha1').update(content).digest('hex');
}

/** The version of each of a collection's files as now on disk, joined, to detect changes. */
export function collectionVersion(collection: Collection, root: string): string {
  return collection.files
    .map((path) => versionOf(readFileSync(join(root, path), 'utf8')))
    .join(',');
}

/** The private supporter package is a repository of its own, inside this one's folder. */
const SUPPORTER_REPO = 'supporter';

/**
 * Each file's contents as of the last commit, by path; absent for a file git does not know.
 * One `git cat-file --batch` a repository: a `git show` a file took 1.4 s for the fourteen.
 */
function committedContents(root: string, paths: string[]): Map<string, string> {
  const found = new Map<string, string>();
  const byRepo = new Map<string, string[]>();
  for (const path of paths) {
    const repo = path.startsWith(`${SUPPORTER_REPO}/`) ? SUPPORTER_REPO : '';
    byRepo.set(repo, [...(byRepo.get(repo) ?? []), path]);
  }
  for (const [repo, inRepo] of byRepo) {
    const relativeTo = (path: string): string => (repo === '' ? path : path.slice(repo.length + 1));
    let output: Buffer;
    try {
      output = execFileSync('git', ['cat-file', '--batch'], {
        cwd: join(root, repo),
        input: inRepo.map((path) => `HEAD:${relativeTo(path)}\n`).join(''),
        stdio: ['pipe', 'pipe', 'ignore'],
      });
    } catch {
      continue;
    }
    // Each answer is `<sha> blob <size>\n<content>\n`, or `<name> missing\n`.
    let at = 0;
    for (const path of inRepo) {
      const end = output.indexOf(0x0a, at);
      const header = output.subarray(at, end).toString('utf8');
      at = end + 1;
      const size = /^\w+ blob (\d+)$/.exec(header)?.[1];
      if (size === undefined) continue;
      found.set(path, output.subarray(at, at + Number(size)).toString('utf8'));
      at += Number(size) + 1;
    }
  }
  return found;
}

/**
 * The texts of every collection as of the last commit, for "changed since the last commit"; an
 * empty locale for a file git does not know.
 */
export function committedTexts(collections: Collection[], root: string): Map<string, Texts> {
  const contents = committedContents(
    root,
    collections.flatMap((collection) => collection.files),
  );
  return new Map(
    collections.map((collection) => {
      const raws = collection.files.map((path): Raw => {
        const content = contents.get(path) ?? '{}';
        return { path, content, json: JSON.parse(content) as Record<string, unknown> };
      });
      const texts = Object.fromEntries(
        LANGUAGES.map((language) => [language, localeIn(collection, raws, language)]),
      ) as Texts;
      return [collection.id, texts];
    }),
  );
}

/** Applies one edit to a locale in place; a problem if the key or form is not there. */
function applyEdit(locale: Locale, edit: Edit): string | undefined {
  const where = `${edit.key} (${edit.language}${edit.form === undefined ? '' : `, ${edit.form}`})`;
  const text = locale[edit.key];
  if (text === undefined) return `no such text: ${where}`;
  if (edit.value.trim() === '') return `empty: ${where}`;
  if (edit.form === undefined) {
    if (typeof text !== 'string') return `a plural needs its form: ${where}`;
    locale[edit.key] = edit.value;
    return undefined;
  }
  if (typeof text === 'string' || !(edit.form in text)) return `no such form: ${where}`;
  locale[edit.key] = { ...text, [edit.form]: edit.value } as LocaleText;
  return undefined;
}

/** What `npm run check` would say of a collection's texts: the locale test's rules. */
export function textProblems(collection: Collection, texts: Texts): string[] {
  const problems: string[] = [];
  for (const language of LANGUAGES) {
    const parsed = LocaleSchema.safeParse(texts[language]);
    if (!parsed.success) problems.push(`${language}: not a locale: ${parsed.error.message}`);
    if (language !== 'en') {
      for (const problem of localeProblems(texts.en, texts[language])) {
        problems.push(`${language}: ${problem}`);
      }
    }
  }
  if (collection.group === 'game') {
    // The lawyer's disclaimer must name both, in every language (CLAUDE.md, locale.test.ts).
    for (const language of LANGUAGES) {
      const disclaimer = texts[language]['credits.disclaimer'];
      if (typeof disclaimer !== 'string' || !/Bollfort/.test(disclaimer)) {
        problems.push(`${language}: credits.disclaimer must name Bollfort`);
      }
      if (typeof disclaimer !== 'string' || !/Rampart/.test(disclaimer)) {
        problems.push(`${language}: credits.disclaimer must name the original`);
      }
    }
  }
  return problems;
}

export interface SaveResult {
  /** Paths written, repository-relative. */
  written: string[];
  /** Why nothing was written; empty when the save went through. */
  problems: string[];
  /** Collections whose files changed on disk since the page read them. */
  conflicts: string[];
}

/**
 * Writes `edits` back, all or nothing: refused whole if any collection changed on disk since
 * `versions` were read, or if any edit or the texts it leaves would fail the locale test. Only
 * files with an edit are written, each through a temporary file and a rename.
 */
export function save(
  root: string,
  collections: Collection[],
  versions: Record<string, string>,
  edits: Edit[],
): SaveResult {
  const byId = new Map(collections.map((collection) => [collection.id, collection]));
  const touched = [...new Set(edits.map((edit) => edit.collection))];
  const problems: string[] = [];
  const conflicts: string[] = [];
  const pending: { path: string; content: string }[] = [];

  for (const id of touched) {
    const collection = byId.get(id);
    if (collection === undefined) {
      problems.push(`no such collection: ${id}`);
      continue;
    }
    if (versions[id] !== collectionVersion(collection, root)) {
      conflicts.push(id);
      continue;
    }
    const raws = collection.files.map((path) => readRaw(root, path));
    const texts = Object.fromEntries(
      LANGUAGES.map((language) => [language, localeIn(collection, raws, language)]),
    ) as Texts;
    for (const edit of edits.filter((e) => e.collection === id)) {
      if (!LANGUAGES.includes(edit.language)) {
        problems.push(`no such language: ${String(edit.language)}`);
        continue;
      }
      const problem = applyEdit(texts[edit.language], edit);
      if (problem !== undefined) problems.push(`${id}: ${problem}`);
    }
    for (const problem of textProblems(collection, texts)) problems.push(`${id}: ${problem}`);
    for (const raw of raws) {
      const content = serialise(raw.json);
      if (content !== raw.content) pending.push({ path: raw.path, content });
    }
  }

  if (problems.length > 0 || conflicts.length > 0) return { written: [], problems, conflicts };
  for (const { path, content } of pending) {
    const full = join(root, path);
    const temporary = `${full}.saving`;
    writeFileSync(temporary, content, 'utf8');
    renameSync(temporary, full);
  }
  return { written: pending.map((p) => p.path), problems: [], conflicts: [] };
}
