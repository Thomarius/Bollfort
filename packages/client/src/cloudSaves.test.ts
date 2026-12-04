import { describe, expect, it } from 'vitest';

import { cloudPlan, syncCloudSaves, type CloudHost } from './cloudSaves.js';

function memoryStorage(
  entries: Record<string, string> = {},
): Storage & { items: Map<string, string> } {
  const items = new Map(Object.entries(entries));
  return {
    items,
    get length() {
      return items.size;
    },
    key: (i: number) => [...items.keys()][i] ?? null,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
    clear: () => items.clear(),
  };
}

/** A folder of saves, as the Steam build's bridge shows it; `failing` keys never written. */
function folder(
  files: Record<string, string> = {},
  failing: string[] = [],
): CloudHost & { files: Record<string, string> } {
  return {
    files,
    cloudRead: () => ({ ...files }),
    cloudWrite: (key, text) => {
      if (failing.includes(key)) return false;
      files[key] = text;
      return true;
    },
    cloudRemove: (key) => {
      delete files[key];
      return true;
    },
  };
}

const save = (day: number): string => JSON.stringify({ playedAt: `2026-12-0${day}T12:00:00Z` });
const A = 'bollfort.campaign.c-a';
const B = 'bollfort.tournament.t-b';
const SYNCED = 'bollfort.cloudSynced';

describe('the saves Steam Cloud carries', () => {
  it('follows the folder once this machine has synced: new saves taken, deleted ones dropped', () => {
    const plan = cloudPlan({ [A]: save(1), [B]: save(2) }, { [A]: save(3) }, false);
    expect(plan).toEqual({ set: { [A]: save(3) }, remove: [B], upload: {} });
  });

  it('merges on a first sync: saves only here sent up, of two the later played kept', () => {
    const plan = cloudPlan({ [A]: save(5), [B]: save(2) }, { [A]: save(3) }, true);
    expect(plan).toEqual({ set: {}, remove: [], upload: { [A]: save(5), [B]: save(2) } });
    expect(cloudPlan({ [A]: save(1) }, { [A]: save(3) }, true).set).toEqual({ [A]: save(3) });
  });

  it('brings storage and the folder into step, and remembers it has', () => {
    const area = memoryStorage({ [B]: save(2), 'bollfort.name': 'Ada' });
    const host = folder({ [A]: save(1) });
    syncCloudSaves(host, area);
    expect(area.items.get(A)).toBe(save(1));
    expect(host.files[B]).toBe(save(2));
    expect(area.items.get(SYNCED)).toBe('1');
    // Not a save: never sent up.
    expect(host.files['bollfort.name']).toBeUndefined();

    // Deleted on another machine: gone here at the next start.
    delete host.files[B];
    syncCloudSaves(host, area);
    expect(area.items.has(B)).toBe(false);
    expect(area.items.get(A)).toBe(save(1));
  });

  it('merges again after a file failed, rather than deleting the save it missed', () => {
    const area = memoryStorage({ [B]: save(2) });
    syncCloudSaves(folder({}, [B]), area);
    expect(area.items.has(SYNCED)).toBe(false);
    const host = folder();
    syncCloudSaves(host, area);
    expect(area.items.get(B)).toBe(save(2));
    expect(host.files[B]).toBe(save(2));
  });

  it('does nothing outside the Steam build', () => {
    const area = memoryStorage({ [B]: save(2) });
    syncCloudSaves(null, area);
    expect([...area.items.keys()]).toEqual([B]);
  });
});
