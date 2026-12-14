import path from 'node:path';

import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_STATS,
  INTL_LOCALES,
  STEAM_LANGUAGES,
  achievementProgress,
  choosePlurals,
  defaultAchievements,
  type AchievementId,
  type AchievementStat,
  type Language,
  type TextKey,
} from '@bollfort/config';
import { locales } from '@bollfort/config/locales';

import { REPO } from './presenceFiles.js';
import { vdf, type Vdf } from './vdf.js';

/**
 * The achievements as Steamworks takes them (docs/STEAM_ACHIEVEMENTS.md AC5), ready before the App
 * ID is ours: an entry sheet of every stat and achievement in Steam's order, typed into
 * Steamworks → Stats & Achievements, and the localisation file for the languages Steam lists,
 * made from the file Steamworks exports once the achievements are entered. Steam shows a
 * description as it is, so its numbers are the config's, filled in here.
 */

export const SHEET = path.join(REPO, 'assets', 'steam', 'achievements.md');
export const ICON_DIR = 'assets/steam/achievements';

/** What each stat counts, for its display name in Steamworks. */
const STAT_NAMES: Record<AchievementStat, string> = {
  castles_sealed: 'Castles sealed',
  walls_destroyed: 'Walls destroyed',
  towers_bought: 'Special towers bought (bitmask)',
  towers_bought_count: 'Special towers bought',
  ships_sunk: 'Ships sunk',
  upgrades_taken: 'Upgrades taken (bitmask)',
  upgrades_taken_count: 'Upgrades taken',
  players_outlasted: 'Players outlasted in battle royales',
};

/** An achievement's name and description in a language, its thresholds filled in. */
export function achievementText(
  id: AchievementId,
  language: Language,
): { name: string; desc: string } {
  const locale = locales[language];
  const text = (key: string): string => {
    const value = locale[key as TextKey];
    if (typeof value !== 'string') throw new Error(`${language}: ${key} is not a sentence`);
    return value;
  };
  const numbers = new Intl.NumberFormat(INTL_LOCALES[language]);
  const values = defaultAchievements[id] as Record<string, number>;
  const rules = new Intl.PluralRules(INTL_LOCALES[language]);
  const sentence = choosePlurals(text(`achievement.${id}.desc`), values, (n) => rules.select(n));
  const desc = sentence.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`${id}: no threshold ${key}`);
    return numbers.format(value);
  });
  return { name: text(`achievement.${id}.name`), desc };
}

/** A cell of a Markdown table: its pipes escaped. */
const cell = (text: string | number): string => String(text).replace(/\|/g, '\\|');
const table = (head: string[], rows: (string | number)[][]): string =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n');

/** The entry sheet: everything Steamworks asks for, stat by stat and achievement by achievement. */
export function entrySheet(): string {
  const progress = new Map(achievementProgress(defaultAchievements).map((p) => [p.id, p]));
  const stats = table(
    ['API name', 'Type', 'Display name', 'Default', 'Increment only', 'Set by'],
    ACHIEVEMENT_STATS.map((stat) => [`\`${stat}\``, 'INT', STAT_NAMES[stat], 0, 'yes', 'Client']),
  );
  const achievements = table(
    ['#', 'API name', 'Name', 'Description', 'Hidden', 'Progress stat', 'Min', 'Max', 'Icon'],
    ACHIEVEMENT_IDS.map((id, k) => {
      const { name, desc } = achievementText(id, 'en');
      const bar = progress.get(id);
      return [
        k + 1,
        `\`${id}\``,
        name,
        desc,
        'no',
        bar === undefined ? '' : `\`${bar.stat}\``,
        bar === undefined ? '' : 0,
        bar?.max ?? '',
        `\`${id}.png\`, \`${id}_locked.png\``,
      ];
    }),
  );
  const others = Object.entries(STEAM_LANGUAGES)
    .filter(([language]) => language !== 'en')
    .map(([language, steam]) =>
      [
        `## ${steam}`,
        '',
        table(
          ['API name', 'Name', 'Description'],
          ACHIEVEMENT_IDS.map((id) => {
            const { name, desc } = achievementText(id, language as Language);
            return [`\`${id}\``, name, desc];
          }),
        ),
      ].join('\n'),
    );
  return [
    '# Bollfort’s Steam achievements, for Steamworks (AC5)',
    '',
    'Written by `npx tsx tools/steamworks/src/write.ts achievements` from `config/achievements.json`',
    'and `config/locale/`; a test fails when it is stale. Do not edit it by hand.',
    '',
    'Entered in Steamworks → Stats & Achievements, the stats first, then the achievements in this',
    'order (Steam’s order is the game’s). Every icon is 256 × 256 in',
    `\`${ICON_DIR}/\`, the achieved one and its locked twin. A stat’s achievement names its stat and`,
    'range, so Steam shows its progress. Then the texts of the other languages: export the',
    'localisation file Steamworks offers, and `write.ts achievement-texts --from` it (the tokens are',
    'Steamworks’ own, matched by the English names); or type them from the tables below.',
    '',
    '## Stats',
    '',
    stats,
    '',
    `## Achievements (${ACHIEVEMENT_IDS.length})`,
    '',
    achievements,
    '',
    ...others.flatMap((o) => [o, '']),
  ].join('\n');
}

/** Every quoted string and brace of a VDF text, in order; `//` comments skipped. */
function tokens(text: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '{' || c === '}') {
      out.push(c);
      i++;
    } else if (c === '"') {
      let s = '';
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) {
          const next = text[i + 1]!;
          s += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
        } else {
          s += text[i];
          i++;
        }
      }
      out.push(`"${s}`);
      i++;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else {
      i++;
    }
  }
  return out;
}

/** Every key with a string value, at any depth, with the blocks it sits in. */
function pairs(text: string): { path: string[]; key: string; value: string }[] {
  const list = tokens(text);
  const out: { path: string[]; key: string; value: string }[] = [];
  const path: string[] = [];
  let key: string | null = null;
  for (const t of list) {
    if (t === '{') {
      path.push(key ?? '');
      key = null;
    } else if (t === '}') {
      path.pop();
      key = null;
    } else if (key === null) {
      key = t.slice(1);
    } else {
      out.push({ path: [...path], key, value: t.slice(1) });
      key = null;
    }
  }
  return out;
}

/**
 * The achievements' localisation file, from the one Steamworks exports once they are entered:
 * its tokens (`NEW_ACHIEVEMENT_1_0_NAME` and so on, Steamworks' own) recognised by their English
 * names, and every language Steam lists written under them. The shape is Steamworks' achievement
 * localisation's (`"lang"`, each language a block holding `"Tokens"`), to be checked at the first
 * upload (STEAM_CHECKLIST.md §7) as rich presence's was to be.
 */
export function achievementLocalisation(exported: string): string {
  const byName = new Map(ACHIEVEMENT_IDS.map((id) => [achievementText(id, 'en').name, id]));
  const ids = new Map<string, AchievementId>();
  for (const { key, value } of pairs(exported)) {
    const match = /^(.*)_NAME$/i.exec(key);
    if (match === null) continue;
    const id = byName.get(value);
    if (id === undefined) continue;
    ids.set(match[1]!, id);
  }
  const missing = ACHIEVEMENT_IDS.filter((id) => ![...ids.values()].includes(id));
  if (missing.length > 0) {
    throw new Error(`no token in the export names ${missing.join(', ')} by its English name`);
  }
  const blocks: [string, Vdf][] = Object.entries(STEAM_LANGUAGES).map(([language, steam]) => {
    const entries: [string, string][] = [];
    for (const [prefix, id] of ids) {
      const { name, desc } = achievementText(id, language as Language);
      entries.push([`${prefix}_NAME`, name], [`${prefix}_DESC`, desc]);
    }
    return [steam, [['Tokens', entries]]];
  });
  return `${vdf('lang', blocks)}\n`;
}
