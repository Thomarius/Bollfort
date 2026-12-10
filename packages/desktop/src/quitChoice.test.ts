import { describe, expect, it } from 'vitest';

import de from '../../../config/locale/de.json' with { type: 'json' };
import en from '../../../config/locale/en.json' with { type: 'json' };
import fr from '../../../config/locale/fr.json' with { type: 'json' };
import hes from '../../../config/locale/hes.json' with { type: 'json' };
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
    for (const texts of [en, de, hes, fr] as Record<string, unknown>[]) {
      for (const choice of QUIT_CHOICES) {
        expect(typeof texts[QUIT_CHOICE_KEYS[choice]]).toBe('string');
      }
    }
  });
});
