import {
  defaultConfigBundle,
  defaultRuleset,
  defaultTerrainConfig,
  locales,
} from '@bollfort/config';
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
  toggledMutators,
} from './mutators.js';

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

  it('turn on and off in the config order, refusing an excluded pair', () => {
    expect(toggledMutators([], 'sprint')).toEqual(['sprint']);
    expect(toggledMutators(['sprint'], 'suddenDeath')).toEqual(['suddenDeath', 'sprint']);
    expect(toggledMutators(['suddenDeath', 'sprint'], 'suddenDeath')).toEqual(['sprint']);
    expect(toggledMutators(['purist'], 'easyPatching')).toBeNull();
  });

  it('grey the one a chosen mutator rules out, and tick the chosen', () => {
    const html = mutatorMenuMarkup(['purist']);
    expect(html).toMatch(/class="mutator on" data-mutator="purist" aria-pressed="true">/);
    expect(html).toMatch(/data-mutator="easyPatching" aria-pressed="false" disabled>/);
    expect(html).toContain('Not with Purist');
    expect(html).toMatch(/data-mutator="sprint" aria-pressed="false">/);
  });

  it('show as chips and as the HUD mark only when there are any', () => {
    expect(mutatorChips([])).toEqual([]);
    expect(mutatorChips(['sprint'])[0]).toContain('Sprint');
    expect(mutatorMark([])).toBe('');
    expect(mutatorMark(['sprint', 'rushHour'])).toContain('Sprint · Rush hour');
  });

  it('shows several mutators in the lobby as one pill counting them, the names on hover', () => {
    expect(mutatorSummaryChip([])).toEqual([]);
    expect(mutatorSummaryChip(['sprint'])).toEqual(mutatorChips(['sprint']));
    const several = mutatorSummaryChip(['sprint', 'earthquake', 'iceAge']);
    expect(several).toHaveLength(1);
    expect(several[0]).toContain('3');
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
