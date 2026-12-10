/*
 * The lettering of the scripts the game's typefaces lack (PLAN §11 item 19, L6): Chinese,
 * Japanese and Korean, by the page's `lang` (`--script-font` in style.css). The stylesheets put
 * it into their font stacks themselves; a text drawn on the board's canvas by Pixi names its
 * fonts in code, and takes it here. A canvas also never asks for a web font's files itself, so
 * a language's characters are fetched as it is chosen (`preloadScriptFont`).
 */

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/;

/** The script's font as the page now has it: a family name, quoted, or one no font has. */
export function scriptFont(): string {
  if (globalThis.document === undefined) return '';
  return getComputedStyle(document.documentElement).getPropertyValue('--script-font').trim();
}

/** A font stack with the script's font set before its generic family, for a Pixi text. */
export function withScriptFont(stack: string): string {
  const font = scriptFont();
  return font === '' ? stack : withFont(stack, font);
}

/** A font stack with `font` set before the generic families that end it. */
export function withFont(stack: string, font: string): string {
  const parts = stack.split(',').map((part) => part.trim());
  let at = parts.length;
  while (at > 0 && GENERIC.test(parts[at - 1]!)) at--;
  parts.splice(at, 0, font);
  return parts.join(', ');
}

/**
 * The font stacks in a stylesheet that leave the script's font out, for the tests of this
 * repository's stylesheets and the supporter styles'. A stack without it draws Chinese, Japanese
 * and Korean in whatever the system has, which on SteamOS may be nothing at all.
 */
export function scriptFontProblems(css: string): string[] {
  const declaration = /(font-family|--[\w-]*font|--ui-display)\s*:\s*([^;{}]+);/g;
  // An @font-face names the one font it defines, not a stack.
  const stylesheet = css.replace(/@font-face\s*\{[^}]*\}/g, '');
  const problems: string[] = [];
  for (const [, name, stack] of stylesheet.matchAll(declaration)) {
    // The script's font itself, set by the page's language.
    if (name === '--script-font') continue;
    const value = stack!.trim();
    // Another stack by name, checked where it is set, or the parent's.
    if (value === 'inherit' || value.startsWith('var(')) continue;
    if (!value.includes('var(--script-font)')) problems.push(`${name}: ${value}`);
  }
  return problems;
}

/**
 * Fetches the parts of the script's font that `text` uses, so the board's canvas has them when
 * it draws: the font is split by characters, and a page fetches only the parts its text shows.
 * Nothing for a language the game's own typefaces write.
 */
export function preloadScriptFont(text: string): void {
  const font = scriptFont();
  if (!font.includes('Noto') || globalThis.document?.fonts === undefined) return;
  void document.fonts.load(`16px ${font}`, text).catch(() => {});
}
