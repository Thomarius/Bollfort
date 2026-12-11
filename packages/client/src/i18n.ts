import {
  INTL_LOCALES,
  LANGUAGES,
  LANGUAGE_NAMES,
  OFFERED_LANGUAGES,
  PAGE_LANGS,
  choosePlurals,
  detectLanguage,
  isLanguage,
  type Language,
  type LocaleText,
} from '@bollfort/config';
import { locales } from '@bollfort/config/locales';
import { pseudoText, type PseudoMode } from './pseudo.js';
import { store, stored } from './storage.js';
import { allTexts } from './styles/data.js';
import type { AnyTextKey } from './styles/definition.js';

/*
 * The language the page speaks, and its texts (PLAN 11.20). Everything a player reads goes
 * through `t`, so the pure functions that make markup and lines — `lobbyMarkup`,
 * `bannersFor`, the awards, the summary — take the language in use without being told, and
 * their tests run in English, the default. Nothing translated travels: players at one table
 * may each play in their own language.
 */

let current: Language = 'en';

/** The tag `Intl` is given for each language (`LANGUAGE_TABLE`): Hessian's is German's. */
const INTL = INTL_LOCALES;
const listeners = new Set<(language: Language) => void>();

export function language(): Language {
  return current;
}

/**
 * Changes the language, and tells whoever redraws text that it has changed. The page's own
 * `lang` follows, so CSS uppercase writes German's ß as SS, and a screen reader reads aloud
 * in the right voice.
 */
export function setLanguage(next: Language): void {
  if (globalThis.document !== undefined) document.documentElement.lang = pageLang(next);
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener(next);
}

/** The pseudo-language every text is written in, a developer's tool (`pseudo.ts`), or none. */
let pseudo: PseudoMode | null = null;

/** Writes every text in a pseudo-language from now on (`?pseudo=`), or stops. */
export function setPseudo(mode: PseudoMode | null): void {
  pseudo = mode;
  if (globalThis.document !== undefined) document.documentElement.lang = pageLang(current);
  for (const listener of listeners) listener(current);
}

/** The page's `lang`: the language's, or Japanese for the pseudo-language of CJK's fonts. */
function pageLang(language: Language): string {
  return pseudo === 'cjk' ? 'ja' : PAGE_LANGS[language];
}

export { detectLanguage, isLanguage };

/** Where the menu remembers the choice, as it does the looks and the name. */
const LANGUAGE_KEY = 'bollfort.language';

export function saveLanguage(language: Language): void {
  store(LANGUAGE_KEY, language);
}

function savedLanguage(): string | null {
  return stored(LANGUAGE_KEY);
}

/** Whether a language was ever chosen and saved here: the Steam build asks Steam's only if not. */
export function languageSaved(): boolean {
  return isLanguage(savedLanguage());
}

/**
 * The language a page opens in: `&lang=` for screenshots and tests, which is not saved;
 * otherwise the choice saved; otherwise the browser's own, if the game speaks it.
 */
export function startingLanguage(asked: string | null): Language {
  if (isLanguage(asked)) return asked;
  const saved = savedLanguage();
  if (isLanguage(saved)) return saved;
  return detectLanguage(globalThis.navigator?.languages ?? []);
}

/**
 * The options of a language chooser, each language named in itself and marked as written in it,
 * the current chosen: the languages offered, and a draft too while it is looked at (`&lang=`).
 */
export function languageOptions(): string {
  return LANGUAGES.filter((code) => code === current || OFFERED_LANGUAGES.includes(code))
    .map(
      (code) =>
        `<option value="${code}" lang="${PAGE_LANGS[code]}"${code === current ? ' selected' : ''}>${LANGUAGE_NAMES[code]}</option>`,
    )
    .join('');
}

/** Called whenever the language changes; returns the way to stop listening. */
export function onLanguageChange(listener: (language: Language) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A parameter of a text: shown as given, a number in the language's own way. */
export type TextParams = Record<string, string | number>;

/**
 * The text for `key` in the language in use, its `{placeholders}` filled from `params`. A
 * plural takes the form its `n` asks for, by the language's own rules, and an inline plural
 * (`{r, plural, one {# block} other {# blocks}}`) the form its own count asks for. A text a language
 * lacks is shown in English, never as its key.
 */
export function t(key: AnyTextKey, params: TextParams = {}): string {
  // The shared locale's texts and the styles' own (`styles/data.ts`), merged once.
  const text: LocaleText | undefined = allTexts[current][key] ?? allTexts.en[key];
  if (text === undefined) return key;
  const rules = plurals(INTL[current], 'cardinal');
  let form: string;
  if (typeof text === 'string') {
    form = text;
  } else {
    const n = typeof params.n === 'number' ? params.n : 0;
    form = text[rules.select(n)] ?? text.other;
  }
  form = choosePlurals(form, params, (n) => rules.select(n));
  if (pseudo !== null) form = pseudoText(form, pseudo);
  return form.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    if (value === undefined) return whole;
    return typeof value === 'number' ? formatNumber(value) : value;
  });
}

/**
 * The `Intl` formatters, made once a language and kept: building one is costly, and the HUD
 * formats every figure it shows every frame through `t` — twenty and more a frame at eight
 * players.
 */
const numberFormats = new Map<string, Intl.NumberFormat>();
const listFormats = new Map<string, Intl.ListFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();

function plurals(locale: string, type: Intl.PluralRuleType): Intl.PluralRules {
  const key = `${locale}:${type}`;
  let rules = pluralRules.get(key);
  if (rules === undefined) {
    rules = new Intl.PluralRules(locale, { type });
    pluralRules.set(key, rules);
  }
  return rules;
}

/** A place as the language writes it: "3rd" in English, "3." in German. */
export function ordinal(n: number): string {
  const text = locales[current].ordinal ?? locales.en.ordinal;
  if (text === undefined) return String(n);
  const form =
    typeof text === 'string'
      ? text
      : (text[plurals(INTL[current], 'ordinal').select(n)] ?? text.other);
  return form.replace('{n}', String(n));
}

/** The `Intl` tag of the language in use, for a date written as the language writes it. */
export function intlLocale(): string {
  return INTL[current];
}

/** A number as the language writes it: `18.6` in English, `18,6` in German. */
export function formatNumber(value: number, fractionDigits?: number): string {
  const key = `${INTL[current]}:${fractionDigits ?? ''}`;
  let format = numberFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(INTL[current], {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits ?? 20,
      useGrouping: false,
    });
    numberFormats.set(key, format);
  }
  return format.format(value);
}

/** Names joined as the language joins them: "Ada, Bo and Cy". */
export function listOf(names: readonly string[]): string {
  const locale = INTL[current];
  let format = listFormats.get(locale);
  if (format === undefined) {
    format = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });
    listFormats.set(locale, format);
  }
  return format.format(names);
}
