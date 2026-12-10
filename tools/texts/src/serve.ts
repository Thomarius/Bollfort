// `npm run texts -- [--port 8090] [--suggestions FILE]`: the game's texts, English beside the
// languages chosen, edited in a page and saved back into their files. `--status` prints how far
// each translation is and stops; `--mark LANGUAGE [--keys a,b]` records its texts as translated
// from the English now (after a translation made outside the page) and stops
// (docs/TRANSLATING.md). A tool for the repository only: no
// build or release carries it. It listens on this machine alone and answers only requests
// addressed to it by that name, so no web page elsewhere can write through it.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  INTL_LOCALES,
  LANGUAGES,
  LANGUAGE_NAMES,
  PAGE_LANGS,
  isDraft,
  isLanguage,
} from '@bollfort/config';

import {
  collectionVersion,
  committedTexts,
  findCollections,
  save,
  textsOf,
  type Edit,
  type Mark,
} from './files.js';
import { SECTION_TITLES } from './sections.js';
import { loadSuggestions } from './suggestions.js';
import {
  markCurrent,
  readGlossary,
  readNotes,
  readSources,
  sourcesPath,
  translationStatus,
} from './translation.js';
import { findUsage } from './usage.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const argument = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const port = Number(argument('--port') ?? 8090);
// Relative to where it was typed: npm runs a script from the repository's root, and says
// where it was called from in INIT_CWD.
const suggestionsArg = argument('--suggestions');
const suggestionsPath =
  suggestionsArg === undefined
    ? undefined
    : resolve(process.env.INIT_CWD ?? process.cwd(), suggestionsArg);

/** The plural forms a language's rules ask for, cardinal and ordinal (`Intl.PluralRules`). */
function pluralForms(language: (typeof LANGUAGES)[number]): {
  cardinal: string[];
  ordinal: string[];
} {
  const forms = (type: Intl.PluralRuleType): string[] =>
    new Intl.PluralRules(INTL_LOCALES[language], { type }).resolvedOptions().pluralCategories;
  return { cardinal: forms('cardinal'), ordinal: forms('ordinal') };
}

/** Everything the page shows, read afresh: the files may have changed since the last look. */
function payload(): unknown {
  const collections = findCollections(root);
  const committedAll = committedTexts(collections, root);
  const all = collections.map((collection) => ({
    collection,
    texts: textsOf(collection, root),
    committed: committedAll.get(collection.id)!,
    version: collectionVersion(collection, root),
  }));
  const keys = new Set(all.flatMap(({ texts }) => Object.keys(texts.en)));
  const usage = findUsage(root, keys);
  // Read afresh with the texts, so a suggestion saved since shows as applied, not offered again.
  const suggestions =
    suggestionsPath === undefined
      ? { suggestions: [], unknown: [] }
      : loadSuggestions(root, collections, suggestionsPath);
  return {
    suggestionsFile: suggestionsPath ?? null,
    suggestions: suggestions.suggestions,
    unknownSuggestions: suggestions.unknown,
    // For the uses' links into the editor, `vscode://file/<root>/<file>:<line>`.
    root: root.replace(/\\/g, '/'),
    languages: LANGUAGES.map((code) => ({
      code,
      name: LANGUAGE_NAMES[code],
      page: PAGE_LANGS[code],
      draft: isDraft(code),
      ...pluralForms(code),
    })),
    sectionTitles: SECTION_TITLES,
    notes: readNotes(root),
    glossary: readGlossary(root),
    collections: all.map(({ collection, texts, committed, version }) => {
      const sources = Object.fromEntries(
        LANGUAGES.filter((l) => l !== 'en').map((l) => [
          l,
          readSources(root, sourcesPath(collection.group, l)),
        ]),
      );
      return {
        ...collection,
        version,
        keys: Object.keys(texts.en).map((key) => ({
          key,
          texts: Object.fromEntries(LANGUAGES.map((l) => [l, texts[l][key] ?? null])),
          committed: Object.fromEntries(LANGUAGES.map((l) => [l, committed[l][key] ?? null])),
          // The English each language's text was translated from, where recorded.
          sources: Object.fromEntries(
            Object.entries(sources).map(([l, recorded]) => [l, recorded[key] ?? null]),
          ),
          usage: usage.get(key),
        })),
      };
    }),
  };
}

function send(response: ServerResponse, status: number, type: string, body: string): void {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  response.end(body);
}

function json(response: ServerResponse, status: number, value: unknown): void {
  send(response, status, 'application/json; charset=utf-8', JSON.stringify(value));
}

async function body(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

interface SaveRequest {
  versions: Record<string, string>;
  edits: Edit[];
  marks?: Mark[];
}

const server = createServer((request, response) => {
  void (async () => {
    // Only this machine, by the name the page was opened at: a page elsewhere reaching
    // localhost through a name of its own (DNS rebinding) is turned away.
    const host = request.headers.host ?? '';
    if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) {
      send(response, 403, 'text/plain', 'Forbidden');
      return;
    }
    const url = new URL(request.url ?? '/', `http://${host}`);
    if (request.method === 'GET' && url.pathname === '/') {
      send(
        response,
        200,
        'text/html; charset=utf-8',
        readFileSync(join(here, 'page.html'), 'utf8'),
      );
    } else if (request.method === 'GET' && url.pathname === '/api/texts') {
      json(response, 200, payload());
    } else if (request.method === 'POST' && url.pathname === '/api/save') {
      // A JSON body is what a cross-site form cannot send without the browser asking first,
      // and this server never answers that asking.
      if (!(request.headers['content-type'] ?? '').startsWith('application/json')) {
        send(response, 415, 'text/plain', 'JSON only');
        return;
      }
      const { versions, edits, marks } = JSON.parse(await body(request)) as SaveRequest;
      const result = save(root, findCollections(root), versions, edits, marks ?? []);
      for (const path of result.written) console.log(`wrote ${path}`);
      const status = result.conflicts.length > 0 ? 409 : result.problems.length > 0 ? 422 : 200;
      json(response, status, result);
    } else {
      send(response, 404, 'text/plain', 'Not found');
    }
  })().catch((error: unknown) => {
    console.error(error);
    send(response, 500, 'text/plain', String(error));
  });
});

// The commands that print or record and stop, without the page. The supporter styles' texts
// only when asked (`--supporter`): their records are kept in their own repository.
const cliCollections = (): ReturnType<typeof findCollections> =>
  findCollections(root).filter(
    (c) => c.group !== 'supporter' || process.argv.includes('--supporter'),
  );
if (process.argv.includes('--status')) {
  for (const { language, total, missing, outdated } of translationStatus(root, cliCollections())) {
    const done = total - missing;
    const draft = isDraft(language) ? ' (draft)' : '';
    console.log(
      `${language}${draft}: ${done} of ${total} texts, ${missing} missing, ${outdated} outdated`,
    );
  }
  process.exit(0);
}
const markArg = argument('--mark');
if (markArg !== undefined) {
  if (!isLanguage(markArg) || markArg === 'en') {
    console.error(`--mark needs a language other than English: ${LANGUAGES.join(', ')}`);
    process.exit(1);
  }
  const keysArg = argument('--keys');
  const keys = keysArg === undefined ? undefined : new Set(keysArg.split(','));
  const marked = markCurrent(root, cliCollections(), markArg, keys);
  console.log(`${markArg}: ${marked} texts recorded as translated from the English now`);
  process.exit(0);
}

// A suggestions file that does not read fails here, at once, rather than in the page.
if (suggestionsPath !== undefined) {
  const { suggestions, unknown } = loadSuggestions(root, findCollections(root), suggestionsPath);
  const count = (status: string): number => suggestions.filter((s) => s.status === status).length;
  console.log(
    `${suggestions.length} suggestions from ${suggestionsPath}: ${count('open')} open, ` +
      `${count('applied')} already in the files, ${count('outdated')} outdated (the text changed since)`,
  );
  for (const where of unknown) console.warn(`no such text, suggestion skipped: ${where}`);
}

server.listen(port, '127.0.0.1', () => {
  console.log(`The texts, at http://localhost:${port}/ (Ctrl+C to stop)`);
});
