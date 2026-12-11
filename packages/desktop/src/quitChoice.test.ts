import { LOCALE_FILES } from '@bollfort/config/localeFiles';
import { describe, expect, it } from 'vitest';

import { QUIT_CHOICES, QUIT_CHOICE_KEYS, quitChoiceOf } from './quitChoice.js';

describe("the quit warning's choice (BATTLE_ROYALE §11.6)", () => {
  it('minimises by default, and anything unknown stays', () => {
    expect(QUIT_CHOICES[0]).toBe('minimise');
    expect(quitChoiceOf(0)).toBe('minimise');
    expect(quitChoiceOf(1)).toBe('quit');
    expect(quitChoiceOf(2)).toBe('stay');
    expect(quitChoiceOf(-1)).toBe('stay');
    expect(quitChoiceOf(7)).toBe('stay');
  });

  it('has words for every button in every language', () => {
    for (const texts of Object.values(LOCALE_FILES) as Record<string, unknown>[]) {
      for (const choice of QUIT_CHOICES) {
        expect(typeof texts[QUIT_CHOICE_KEYS[choice]]).toBe('string');
      }
    }
  });
});
