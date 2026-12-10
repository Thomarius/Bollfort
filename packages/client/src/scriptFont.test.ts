import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { scriptFontProblems, withFont } from './scriptFont.js';

const SRC = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

/** The stylesheets of the client and its styles' folders. */
function stylesheets(): string[] {
  const styles = join(SRC, 'styles');
  return [
    join(SRC, 'style.css'),
    ...readdirSync(styles, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(styles, entry.name, 'style.css'))
      .filter((path) => existsSync(path)),
  ];
}

describe('the script font', () => {
  it('goes before the generic families that end a stack', () => {
    expect(withFont('Georgia, "Times New Roman", serif', "'Noto Sans JP Variable'")).toBe(
      `Georgia, "Times New Roman", 'Noto Sans JP Variable', serif`,
    );
    expect(withFont('system-ui, sans-serif', 'X')).toBe('X, system-ui, sans-serif');
    expect(withFont('Rockwell', 'X')).toBe('Rockwell, X');
  });

  // Boxes where the letters should be, otherwise (PLAN §11 item 19, L6).
  it('is in every font stack the stylesheets name', () => {
    for (const path of stylesheets()) {
      expect(scriptFontProblems(readFileSync(path, 'utf8')), path).toEqual([]);
    }
  });

  it('is looked for in stacks, not in the fonts a stylesheet defines', () => {
    const css = `@font-face { font-family: 'Own'; src: url(own.ttf); }
      .a { font-family: Own, serif; }
      .b { --hud-font: Own, var(--script-font), serif; font-family: var(--hud-font); }`;
    expect(scriptFontProblems(css)).toEqual(['font-family: Own, serif']);
  });
});
