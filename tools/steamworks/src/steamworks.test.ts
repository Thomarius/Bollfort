import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ACHIEVEMENT_IDS,
  STEAM_LANGUAGES,
  achievementProgress,
  defaultAchievements,
} from '@bollfort/config';

import {
  ICON_DIR,
  SHEET,
  achievementLocalisation,
  achievementText,
  entrySheet,
} from './achievementFiles.js';
import { appBuildVdf } from './appBuild.js';
import { PRESENCE_DIR, REPO, presenceFiles, steamText } from './presenceFiles.js';
import { quote, vdf } from './vdf.js';

describe('rich presence’s localisation files', () => {
  it('are written for each language Steam lists, from the game’s texts', () => {
    const files = presenceFiles();
    expect(files.map((f) => f.name)).toEqual(
      Object.values(STEAM_LANGUAGES).map((word) => `rich_presence_${word}.vdf`),
    );
    expect(files.map((f) => f.name).slice(0, 2)).toEqual([
      'rich_presence_english.vdf',
      'rich_presence_german.vdf',
    ]);
    const english = files[0]!.text;
    expect(english).toContain('"Language"\t"english"');
    expect(english).toContain('"#Match"\t"In a match, round %round% of %rounds%"');
    expect(files[1]!.text).toContain('"#Lobby"\t"In der Lobby"');
  });

  it('are as in assets/steam/ (npx tsx tools/steamworks/src/write.ts presence)', () => {
    for (const file of presenceFiles())
      expect(readFileSync(path.join(PRESENCE_DIR, file.name), 'utf8')).toBe(file.text);
  });

  it('write placeholders as Steam’s', () => {
    expect(steamText('round {round} of {rounds}')).toBe('round %round% of %rounds%');
  });
});

describe('the app build script', () => {
  const build = {
    appId: '1234560',
    depots: [
      { id: '1234561', folder: 'steam-windows-latest' },
      { id: '1234562', folder: 'steam-ubuntu-latest' },
    ],
    branch: 'beta',
    desc: 'Bollfort v1.0.0',
    contentRoot: '/work/steam',
    buildOutput: '/work/out',
  };

  it('maps each system’s folder whole to its depot, live on the beta branch', () => {
    expect(appBuildVdf(build)).toBe(
      [
        '"AppBuild"',
        '{',
        '\t"AppID"\t"1234560"',
        '\t"Desc"\t"Bollfort v1.0.0"',
        '\t"ContentRoot"\t"/work/steam"',
        '\t"BuildOutput"\t"/work/out"',
        '\t"SetLive"\t"beta"',
        '\t"Depots"',
        '\t{',
        '\t\t"1234561"',
        '\t\t{',
        '\t\t\t"FileMapping"',
        '\t\t\t{',
        '\t\t\t\t"LocalPath"\t"steam-windows-latest/*"',
        '\t\t\t\t"DepotPath"\t"."',
        '\t\t\t\t"recursive"\t"1"',
        '\t\t\t}',
        '\t\t}',
        '\t\t"1234562"',
        '\t\t{',
        '\t\t\t"FileMapping"',
        '\t\t\t{',
        '\t\t\t\t"LocalPath"\t"steam-ubuntu-latest/*"',
        '\t\t\t\t"DepotPath"\t"."',
        '\t\t\t\t"recursive"\t"1"',
        '\t\t\t}',
        '\t\t}',
        '\t}',
        '}',
        '',
      ].join('\n'),
    );
    expect(appBuildVdf({ ...build, preview: true })).toContain('\t"Preview"\t"1"');
  });

  it('refuses the default branch, which Steam never sets live from a script, and bad IDs', () => {
    expect(() => appBuildVdf({ ...build, branch: 'default' })).toThrow(/default branch/);
    expect(() => appBuildVdf({ ...build, appId: '12a' })).toThrow(/App ID/);
    expect(() => appBuildVdf({ ...build, depots: [{ id: '', folder: 'x' }] })).toThrow(/depot/);
  });
});

describe('VDF', () => {
  it('escapes quotes and backslashes, and keeps a repeated key', () => {
    expect(quote('a "b" \\c')).toBe('"a \\"b\\" \\\\c"');
    expect(
      vdf('k', [
        ['x', '1'],
        ['x', '2'],
      ]),
    ).toBe('"k"\n{\n\t"x"\t"1"\n\t"x"\t"2"\n}');
  });
});

describe('the achievements for Steamworks (STEAM_ACHIEVEMENTS.md AC5)', () => {
  it('are as in assets/steam/achievements.md (npx tsx tools/steamworks/src/write.ts achievements)', () => {
    expect(readFileSync(SHEET, 'utf8')).toBe(entrySheet());
  });

  it('have both icons each', () => {
    for (const id of ACHIEVEMENT_IDS) {
      for (const file of [`${id}.png`, `${id}_locked.png`]) {
        expect(existsSync(path.join(REPO, ICON_DIR, file)), file).toBe(true);
      }
    }
  });

  it('fill in their numbers, as the language writes them', () => {
    expect(achievementText('DEMOLITION_CREW', 'en').desc).toBe('Destroy 2,500 walls, in all.');
    expect(achievementText('DEMOLITION_CREW', 'de').desc).toContain('2.500');
    for (const id of ACHIEVEMENT_IDS) expect(achievementText(id, 'en').desc).not.toMatch(/[{}]/);
  });

  it('name each by an English name of its own, which the localisation recognises it by', () => {
    const names = ACHIEVEMENT_IDS.map((id) => achievementText(id, 'en').name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('give every stat’s achievement its progress bar', () => {
    expect(achievementProgress(defaultAchievements).map((p) => p.id)).toEqual([
      'SEAL_OF_APPROVAL',
      'DEMOLITION_CREW',
      'ALL_TOWERS',
      'DAVY_JONES',
      'FULLY_RIGGED',
      'ROYALE_OUTLASTED',
    ]);
    expect(entrySheet()).toContain('`ships_sunk` | 0 | 300 |');
    expect(entrySheet()).toContain('`players_outlasted` | 0 | 150 |');
  });

  it('write the localisation under Steamworks’ own tokens, matched by English name', () => {
    // An export as Steamworks might write it: its tokens, a comment, the English entered.
    const exported = vdf('lang', [
      [
        'english',
        [
          [
            'Tokens',
            ACHIEVEMENT_IDS.flatMap((id, k): [string, string][] => [
              [`NEW_ACHIEVEMENT_${k + 1}_0_NAME`, achievementText(id, 'en').name],
              [`NEW_ACHIEVEMENT_${k + 1}_0_DESC`, 'whatever was typed'],
            ]),
          ],
        ],
      ],
    ]);
    const file = achievementLocalisation(`// exported\n${exported}`);
    expect(file).toContain('"german"');
    const legend = ACHIEVEMENT_IDS.indexOf('CAMPAIGN_LEGEND') + 1;
    expect(file).toContain(`"NEW_ACHIEVEMENT_${legend}_0_NAME"\t"Legendär"`);
    expect(file).toContain(`"NEW_ACHIEVEMENT_${legend}_0_DESC"\t"Win a campaign on Legend."`);
    // One left out of the export is refused, never written short.
    const short = exported.replace(/\t\t\t"NEW_ACHIEVEMENT_1_0_NAME".*\n/, '');
    expect(() => achievementLocalisation(short)).toThrow(/FIRST_MATCH/);
  });
});
