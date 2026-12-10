import { defaultConfigBundle, defaultRuleset, defaultTerrainConfig } from '@bollfort/config';
import { locales } from '@bollfort/config/locales';
import { createMatch } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { tableChips, type LobbyView } from './lobby.js';
import { announcementLines, announcementTitle } from './scores.js';
import {
  mutatorChips,
  mutatorSummaryChip,
  mutatorIds,
  mutatorMark,
  mutatorMenuMarkup,
  mutatorSummary,
  surpriseMutators,
  toggledMutators,
} from './mutators.js';
import { groupedMutators, MUTATOR_GROUPS, MUTATOR_ICONS } from './mutatorIcons.js';
import { MARKS } from './campaignIcons.js';

describe('mutators on screen', () => {
  it('have a name and a line in English for every mutator the config offers', () => {
    // The other languages are held to English's keys by `locale.test.ts`.
    const en = locales.en as Record<string, unknown>;
    for (const id of mutatorIds()) {
      expect(en[`mutator.${id}`], id).toBeTypeOf('string');
      expect(en[`mutator.${id}.what`], id).toBeTypeOf('string');
    }
    expect(mutatorIds()).toEqual(Object.keys(defaultConfigBundle.mutators));
  });

  it('have a mark of their own and a group each, for every mutator the config offers', () => {
    const ids = mutatorIds();
    for (const id of ids) {
      expect(MUTATOR_ICONS[id], id).toBeTypeOf('string');
      expect(MUTATOR_ICONS[id], id).not.toBe(MARKS.mutator);
    }
    // No two alike, or the lobby's pill of marks could not be read.
    const marks = ids.map((id) => MUTATOR_ICONS[id]);
    expect(new Set(marks).size).toBe(marks.length);
    const grouped = MUTATOR_GROUPS.flatMap((group) => [...group.mutators]);
    expect([...grouped].sort()).toEqual([...ids].sort());
    expect(groupedMutators(ids).flatMap(([, members]) => members)).toEqual(grouped);
  });

  it('turn on and off in the config order, refusing an excluded pair', () => {
    expect(toggledMutators([], 'sprint')).toEqual(['sprint']);
    expect(toggledMutators(['sprint'], 'suddenDeath')).toEqual(['suddenDeath', 'sprint']);
    expect(toggledMutators(['suddenDeath', 'sprint'], 'suddenDeath')).toEqual(['sprint']);
    expect(toggledMutators(['purist'], 'easyPatching')).toBeNull();
  });

  it('grey the one a chosen mutator rules out, and tick the chosen, under their groups', () => {
    const html = mutatorMenuMarkup(['purist']);
    expect(html).toMatch(/class="mutator on" data-mutator="purist" aria-pressed="true">/);
    expect(html).toMatch(/data-mutator="easyPatching" aria-pressed="false" disabled>/);
    expect(html).toContain('Not with Purist');
    expect(html).toMatch(/data-mutator="sprint" aria-pressed="false">/);
    expect(html.match(/<h3>/g)).toHaveLength(MUTATOR_GROUPS.length);
    expect(html.indexOf('>Pace<')).toBeLessThan(html.indexOf('>Hazards<'));
  });

  it('show a guest the chosen alone, with nothing to press', () => {
    const html = mutatorMenuMarkup(['sprint', 'grunts'], undefined, true);
    expect(html).not.toContain('<button');
    expect(html).toContain('Sprint');
    expect(html).toContain('Grunts');
    expect(html).not.toContain('Purist');
  });

  it('say in the foot the rounds and lives a choice plays', () => {
    expect(mutatorSummary([])).toContain('the rules as always');
    expect(mutatorSummary(['suddenDeath', 'sprint'])).toMatch(/5\srounds · 1\slife/);
  });

  it('surprise with two or three that go together, never the choice as it stands', () => {
    let seed = 7;
    // A small generator of its own, so the test is the same every run.
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    let current: string[] = [];
    for (let i = 0; i < 200; i++) {
      const next = surpriseMutators(current, random);
      expect(next.length).toBeGreaterThanOrEqual(2);
      expect(next.length).toBeLessThanOrEqual(3);
      expect(next.includes('purist') && next.includes('easyPatching')).toBe(false);
      expect(next.join()).not.toBe(current.join());
      expect(next).toEqual(mutatorIds().filter((id) => next.includes(id)));
      current = next;
    }
  });

  it('show as chips and as the HUD mark only when there are any', () => {
    expect(mutatorChips([])).toEqual([]);
    expect(mutatorChips(['sprint'])[0]).toContain('Sprint');
    expect(mutatorChips(['sprint'])[0]).toContain(MUTATOR_ICONS['sprint']);
    expect(mutatorMark([])).toBe('');
    expect(mutatorMark(['sprint', 'rushHour'])).toContain('Sprint · Rush hour');
  });

  it('show each mark in the HUD while there are few, the flask counting more', () => {
    const three = mutatorMark(['sprint', 'rushHour', 'grunts']);
    expect(three).toContain(MUTATOR_ICONS['grunts']);
    expect(three).not.toContain(MARKS.mutator);
    const four = mutatorMark(['sprint', 'rushHour', 'grunts', 'iceAge']);
    expect(four).toContain(MARKS.mutator);
    expect(four).toContain('<small>4</small>');
    expect(four).not.toContain(MUTATOR_ICONS['grunts']);
  });

  it('shows several mutators in the lobby as one pill of their marks, the names on hover', () => {
    expect(mutatorSummaryChip([])).toEqual([]);
    expect(mutatorSummaryChip(['sprint'])[0]).toContain('Sprint');
    const several = mutatorSummaryChip(['sprint', 'earthquake', 'iceAge']);
    expect(several).toHaveLength(1);
    for (const id of ['sprint', 'earthquake', 'iceAge'])
      expect(several[0]).toContain(MUTATOR_ICONS[id]);
    // A click opens the window to read them by.
    expect(several[0]).toContain('data-mutators-view="sprint,earthquake,iceAge"');
    // More than the pill has room for are counted.
    expect(mutatorSummaryChip(mutatorIds().slice(0, 8))[0]).toContain('<small>+4</small>');
    // Each on a line of its own, with what it does.
    expect(several[0]).toContain('data-tip-lines');
    expect(several[0]).toContain('Sprint: The match lasts five rounds');
    expect(several[0]).toMatch(/Sprint: [^\n]*\nEarthquake: [^\n]*\nIce age: /);
  });

  it('show the lobby the rounds and lives the match will play', () => {
    const view: LobbyView = {
      code: 'ABC123',
      playerCount: 4,
      hostId: 0,
      humanPlayer: 0,
      seats: [],
      bots: [5, 5, 5, 5],
      settings: {
        maxRounds: 10,
        teamSize: 1,
        continues: 2,
        specials: false,
        mutators: ['suddenDeath', 'sprint'],
      },
      settingBounds: {
        maxRounds: { min: 5, max: 20 },
        teamSize: { min: 1, max: 4 },
        continues: { min: 0, max: 4 },
      },
      teams: [0, 1, 2, 3],
      playerLimits: { min: 2, max: 8 },
      seed: 42,
      hostBot: null,
    };
    const chips = tableChips(view);
    expect(chips).toMatch(/5\srounds/);
    expect(chips).toMatch(/1\slife/);
    expect(chips).toContain('Sudden death');

    // A teammate in a tournament's room, who holds no save and so no tab of the tournament's
    // own, reads the match's rules from the table, every mutator among them.
    const teammate: LobbyView = {
      ...view,
      humanPlayer: 1,
      tournament: {
        seats: [],
        teamNames: ['Ada', 'Bo'],
        settings: view.settings,
        seed: 42,
        tournament: { id: 't', step: 0 },
        stage: '',
      } as unknown as NonNullable<LobbyView['tournament']>,
    };
    const theirs = tableChips(teammate);
    expect(theirs).toMatch(/5\srounds/);
    expect(theirs).toContain('Sudden death: ');
    expect(theirs).toContain('Sprint: ');
    // The teams stand in their columns: no pill for them.
    expect(theirs).not.toContain('Free-for-all');
  });

  it('head the last round Golden round, its points multiplied, under Golden round', () => {
    const lastNext = (factor: number) => {
      const state = createMatch({
        seed: 3,
        ruleset: {
          ...defaultRuleset,
          scoring: { ...defaultRuleset.scoring, maxRounds: 5, lastRoundFactor: factor },
        },
        terrainConfig: defaultTerrainConfig,
        players: [
          { name: 'a', isBot: true },
          { name: 'b', isBot: true },
        ],
      });
      state.phase = 'intermission';
      state.pendingPhase = 'combat';
      state.round = 4;
      return state;
    };
    expect(announcementTitle(lastNext(1))).toBe('Final round');
    expect(announcementTitle(lastNext(2))).toBe('Golden round');
    expect(announcementLines(lastNext(2)).map((l) => l.text)).toEqual([
      'Every point counts ×2',
      'Fire!',
    ]);
  });
});
