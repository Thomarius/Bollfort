import { gameHost } from './host.js';

/**
 * Steam Cloud for the saves (STEAM.md §9.4): the campaigns and tournaments, kept in the page's
 * local storage as before, and in the Steam build each mirrored as a file that Steam's Auto-Cloud
 * carries between machines (`desktop/src/cloudSaves.ts`). Steam syncs the folder before the game
 * starts, so as the page starts the folder is the truth (`syncCloudSaves`), and every save written
 * or deleted after goes to it too (`mirrorSave`, `mirrorRemove`). In a browser, the dev server and
 * the GitHub build there is no folder, and nothing here does anything.
 *
 * The first start on a machine — or the first after a file failed to be written — merges rather
 * than follows: a save only here is sent up, and of a save in both the one played later is kept,
 * so saves made before the cloud, or on a machine that went without it, are never lost to it.
 * After that a save missing from the folder was deleted on another machine, and goes here too.
 */

const PREFIXES = ['bollfort.campaign.', 'bollfort.tournament.'];
/** Set once this machine's storage and the folder agree; cleared by any file not written. */
const SYNCED = 'bollfort.cloudSynced';

/** The part of the Steam build's bridge this needs. */
export interface CloudHost {
  cloudRead(): Record<string, string>;
  cloudWrite(key: string, text: string): boolean;
  cloudRemove(key: string): boolean;
}

export function isSaveKey(key: string): boolean {
  return PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** What a sync changes: storage set and deleted here, files written to the folder. */
export interface CloudPlan {
  set: Record<string, string>;
  remove: string[];
  upload: Record<string, string>;
}

/**
 * The sync's changes, from the saves in storage and in the folder. `merge` for a machine not yet
 * synced: nothing deleted, the later played kept of two.
 */
export function cloudPlan(
  local: Record<string, string>,
  cloud: Record<string, string>,
  merge: boolean,
): CloudPlan {
  const plan: CloudPlan = { set: {}, remove: [], upload: {} };
  for (const [key, text] of Object.entries(cloud)) {
    const here = local[key];
    if (here === text) continue;
    if (merge && here !== undefined && playedAt(here) > playedAt(text)) plan.upload[key] = here;
    else plan.set[key] = text;
  }
  for (const [key, text] of Object.entries(local)) {
    if (key in cloud) continue;
    if (merge) plan.upload[key] = text;
    else plan.remove.push(key);
  }
  return plan;
}

/** When a save was last played, as it says; empty for none or not readable. */
function playedAt(text: string): string {
  try {
    const at = (JSON.parse(text) as { playedAt?: unknown } | null)?.playedAt;
    return typeof at === 'string' ? at : '';
  } catch {
    return '';
  }
}

/** Brings storage and the folder into step, as the page starts. */
export function syncCloudSaves(
  host: CloudHost | null = cloudHost(),
  area: Storage | null = storage(),
): void {
  if (host === null || area === null) return;
  let cloud: Record<string, string>;
  try {
    cloud = host.cloudRead();
  } catch {
    return;
  }
  const local: Record<string, string> = {};
  for (let i = 0; i < area.length; i++) {
    const key = area.key(i);
    if (key === null || !isSaveKey(key)) continue;
    const text = area.getItem(key);
    if (text !== null) local[key] = text;
  }
  const plan = cloudPlan(local, cloud, area.getItem(SYNCED) !== '1');
  try {
    for (const [key, text] of Object.entries(plan.set)) area.setItem(key, text);
    for (const key of plan.remove) area.removeItem(key);
  } catch {
    // Storage refused: the saves here stay as they were, and the next start tries again.
    return;
  }
  let uploaded = true;
  for (const [key, text] of Object.entries(plan.upload)) {
    uploaded = host.cloudWrite(key, text) && uploaded;
  }
  remember(area, uploaded);
}

/** A save just written to storage, written to its file too. */
export function mirrorSave(key: string, text: string, area: Storage | null): void {
  const host = cloudHost();
  if (host === null || area === null || area !== storage()) return;
  if (!host.cloudWrite(key, text)) remember(area, false);
}

/** A save just deleted from storage, deleted from the folder too. */
export function mirrorRemove(key: string, area: Storage | null): void {
  const host = cloudHost();
  if (host === null || area === null || area !== storage()) return;
  if (!host.cloudRemove(key)) remember(area, false);
}

/**
 * Whether the folder holds what storage does. Not: the next start merges, so a save whose file
 * failed is sent up then rather than deleted as if another machine had.
 */
function remember(area: Storage, synced: boolean): void {
  try {
    if (synced) area.setItem(SYNCED, '1');
    else area.removeItem(SYNCED);
  } catch {
    // Refused: storage holds nothing to keep in step anyway.
  }
}

function cloudHost(): CloudHost | null {
  if (typeof window === 'undefined') return null;
  const host = gameHost();
  return host !== null && typeof host.cloudRead === 'function' ? host : null;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
