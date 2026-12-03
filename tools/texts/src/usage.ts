// Where each text is used: every place in the source that names its key whole, and every place
// that builds keys like it at runtime (`award.${id}`, `${style}.call.${phase}`, 'tower.' + kind),
// whose keys a search for the whole key cannot find. Tests are left out: they name keys to check
// them, not to show them.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface Use {
  /** Repository-relative, forward slashes. */
  file: string;
  line: number;
}

export interface Usage {
  /** Where the key is named whole. */
  exact: Use[];
  /** Where a key of its shape is put together at runtime. */
  built: Use[];
}

const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-supporter', 'release', 'coverage']);

function sourceFiles(root: string, dir: string, found: string[] = []): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return found;
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) sourceFiles(root, path, found);
    // Pages too: the desktop app's panel names its texts as `data-t="…"`.
    else if (/\.(ts|js|html)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

/** The folders searched: the game's packages, the tools but this one, the supporter's, the config. */
function searched(root: string): string[] {
  const files: string[] = [];
  for (const top of ['packages', 'tools']) {
    const full = join(root, top);
    if (!existsSync(full)) continue;
    for (const entry of readdirSync(full, { withFileTypes: true })) {
      if (!entry.isDirectory() || (top === 'tools' && entry.name === 'texts')) continue;
      sourceFiles(root, `${top}/${entry.name}`, files);
    }
  }
  sourceFiles(root, 'supporter/src', files);
  if (existsSync(join(root, 'config'))) {
    for (const entry of readdirSync(join(root, 'config'), { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.json')) files.push(`config/${entry.name}`);
    }
  }
  return files;
}

/** The line a character offset falls on, counting from 1. */
function lineAt(starts: number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (starts[mid]! <= offset) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

/** A key built at runtime: the shape of the keys it can make, and where. */
interface Pattern {
  shape: RegExp;
  use: Use;
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The shape of the keys a template literal's text can make, its inserts standing for anything;
 * undefined if it does not look like a key — characters no key has, or too little of its own
 * to say which keys (`${group}.${name}` would match every one).
 */
export function templateShape(template: string): RegExp | undefined {
  const pieces = template.split(/\$\{[^}]*\}/);
  if (pieces.length < 2 || pieces.some((piece) => !/^[\w.-]*$/.test(piece))) return undefined;
  if (!pieces.join('').includes('.') || pieces.join('').replace(/\./g, '').length < 3) {
    return undefined;
  }
  return new RegExp(`^${pieces.map(escape).join('.+')}$`);
}

/**
 * Finds each key's uses under `root`. A quoted string equal to a key is a use of it; a template
 * literal shaped like a key with inserts in it, or a quoted `name.` joined with `+`, is a
 * pattern, and every key of its shape is "built" there.
 */
export function findUsage(root: string, keys: Iterable<string>): Map<string, Usage> {
  const usage = new Map<string, Usage>();
  for (const key of keys) usage.set(key, { exact: [], built: [] });
  const patterns: Pattern[] = [];

  for (const file of searched(root)) {
    if (file.startsWith('config/locale')) continue;
    const content = readFileSync(join(root, file), 'utf8');
    const starts = [0];
    for (let i = 0; i < content.length; i++) if (content[i] === '\n') starts.push(i + 1);
    const at = (offset: number): Use => ({ file, line: lineAt(starts, offset) });

    // A key may have no dot at all (`ordinal`); only the keys' own names count.
    for (const match of content.matchAll(/['"`]([a-zA-Z][\w-]*(?:\.[\w-]+)*)['"`]/g)) {
      usage.get(match[1]!)?.exact.push(at(match.index));
    }
    // Inserts holding no backtick or brace of their own, which is what a key's are.
    for (const match of content.matchAll(/`((?:[\w.-]|\$\{[^`{}]*\})+)`/g)) {
      const shape = templateShape(match[1]!);
      if (shape !== undefined) patterns.push({ shape, use: at(match.index) });
    }
    for (const match of content.matchAll(/['"]([a-zA-Z][\w-]*(?:\.[\w-]+)*\.)['"]\s*\+/g)) {
      patterns.push({ shape: new RegExp(`^${escape(match[1]!)}.+$`), use: at(match.index) });
    }
  }

  for (const [key, uses] of usage) {
    for (const pattern of patterns) if (pattern.shape.test(key)) uses.built.push(pattern.use);
  }
  return usage;
}
