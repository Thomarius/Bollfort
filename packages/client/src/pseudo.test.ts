import { describe, expect, it } from 'vitest';

import { pseudoText } from './pseudo.js';

describe('the pseudo-languages', () => {
  it('accent every letter, a third longer, the placeholders untouched', () => {
    const text = pseudoText('{name} wins on points', 'long');
    expect(text).toBe('⟦{name} ŵîñš öñ þöîñţš·····⟧');
    // Every letter has its accented stand-in, one character for one.
    expect(pseudoText('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', 'long')).not.toMatch(
      /[A-Za-z]/,
    );
  });

  it('write Chinese characters with no space between them, the placeholders untouched', () => {
    const text = pseudoText('Round {round}: seal your castle!', 'cjk');
    expect(text).toMatch(/^\p{Script=Han}+ \{round\}：\p{Script=Han}+！$/u);
    expect(pseudoText('seal your castle', 'cjk')).toBe(pseudoText('seal your castle', 'cjk'));
  });
});
