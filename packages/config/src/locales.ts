import { LANGUAGES, LocaleSchema, type Language, type Locale } from './locale.js';
import { LOCALE_FILES } from './localeFiles.js';

/*
 * The texts of every language, parsed (PLAN §11 item 19, L3). Apart from the configuration's
 * index, at `@bollfort/config/locales`, so what never shows a text — the bots' and the room's
 * workers, the server — does not carry every language: through the index each worker bundled
 * them all, about 85 kB a language.
 */

/**
 * The texts of every language, English first. Parsed, not checked against English here: a
 * gap shows the English text at runtime, and the locale test fails on it
 * (`localeProblems`), as the credits' test does on a sound without a credit.
 */
export const locales: Record<Language, Locale> = Object.fromEntries(
  LANGUAGES.map((language) => [language, LocaleSchema.parse(LOCALE_FILES[language])]),
) as Record<Language, Locale>;
