import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The saves Steam Cloud carries between machines (STEAM.md §9.4): the campaigns and tournaments,
 * which the page keeps in its local storage, each mirrored here as a file of its own, named by
 * its storage key — `bollfort.campaign.c-….json`. Steam's Auto-Cloud syncs the folder before the
 * game starts and after it quits, so the game itself calls no Steam API for it; the page reads the
 * folder as it starts (`client/src/cloudSaves.ts`) and writes through it with every save.
 *
 * Only these keys, whose ids the page makes from letters, digits and dashes, ever name a file:
 * nothing the page sends can reach outside the folder.
 */
const KEY = /^bollfort\.(campaign|tournament)\.[A-Za-z0-9_-]{1,80}$/;
const SUFFIX = '.json';

export function isCloudKey(key: unknown): key is string {
  return typeof key === 'string' && KEY.test(key);
}

/** Every save in the folder, by its key; an empty record for no folder. */
export function readCloud(dir: string): Record<string, string> {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return {};
  }
  const out: Record<string, string> = {};
  for (const name of names) {
    if (!name.endsWith(SUFFIX)) continue;
    const key = name.slice(0, -SUFFIX.length);
    if (!isCloudKey(key)) continue;
    try {
      out[key] = readFileSync(join(dir, name), 'utf8');
    } catch {
      // Unreadable: left out, and the page keeps what it has.
    }
  }
  return out;
}

/**
 * Writes a save whole, through a file beside it renamed over it, so Steam never uploads half of
 * one. False when it could not be written, or the key is not a save's.
 */
export function writeCloud(dir: string, key: unknown, text: unknown): boolean {
  if (!isCloudKey(key) || typeof text !== 'string') return false;
  const file = join(dir, key + SUFFIX);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file + '.tmp', text, 'utf8');
    renameSync(file + '.tmp', file);
    return true;
  } catch {
    return false;
  }
}

/** Deletes a save's file; true when it is gone, or never was. */
export function removeCloud(dir: string, key: unknown): boolean {
  if (!isCloudKey(key)) return false;
  try {
    rmSync(join(dir, key + SUFFIX), { force: true });
    return true;
  } catch {
    return false;
  }
}
