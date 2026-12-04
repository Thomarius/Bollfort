import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { isCloudKey, readCloud, removeCloud, writeCloud } from './cloudSaves.js';

const dirs: string[] = [];
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bollfort-cloud-'));
  dirs.push(dir);
  return join(dir, 'cloud');
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("Steam Cloud's folder of saves", () => {
  it('writes, reads and deletes a save by its storage key', () => {
    const dir = folder();
    expect(readCloud(dir)).toEqual({});
    expect(writeCloud(dir, 'bollfort.campaign.c-1', '{"a":1}')).toBe(true);
    expect(writeCloud(dir, 'bollfort.tournament.t-demo', '{}')).toBe(true);
    expect(readCloud(dir)).toEqual({
      'bollfort.campaign.c-1': '{"a":1}',
      'bollfort.tournament.t-demo': '{}',
    });
    // Written through a file renamed over it: none left behind.
    expect(readdirSync(dir).some((name) => name.endsWith('.tmp'))).toBe(false);
    expect(removeCloud(dir, 'bollfort.campaign.c-1')).toBe(true);
    expect(removeCloud(dir, 'bollfort.campaign.c-1')).toBe(true);
    expect(Object.keys(readCloud(dir))).toEqual(['bollfort.tournament.t-demo']);
  });

  it('names a file by no key but a save’s, so nothing reaches outside the folder', () => {
    for (const key of [
      'bollfort.name',
      'bollfort.campaign.../../evil',
      'bollfort.campaign.a/b',
      'bollfort.campaign.',
      42,
    ]) {
      expect(isCloudKey(key)).toBe(false);
    }
    const dir = folder();
    expect(writeCloud(dir, 'bollfort.campaign.../x', '{}')).toBe(false);
    expect(writeCloud(dir, 'bollfort.campaign.c-1', 7)).toBe(false);
  });

  it('ignores files in the folder that are not saves', () => {
    const dir = folder();
    writeCloud(dir, 'bollfort.campaign.c-1', '{}');
    writeFileSync(join(dir, 'notes.txt'), 'x');
    writeFileSync(join(dir, 'other.json'), '{}');
    expect(Object.keys(readCloud(dir))).toEqual(['bollfort.campaign.c-1']);
  });
});
