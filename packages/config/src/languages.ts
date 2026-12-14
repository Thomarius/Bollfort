/*
 * The languages the game speaks, apart from their texts and their schema so the desktop
 * window can choose one without bundling the whole configuration (PLAN 11.20, §11 item 19).
 */

/** What the game must know of a language beyond its texts. */
export interface LanguageInfo {
  /** Its name in itself, as the chooser lists it. */
  readonly name: string;
  /**
   * The tag `Intl` is given for its numbers, plurals, ordinals, lists and dates. British English,
   * as the game is written, so a list of three has no comma before "and".
   */
  readonly intl: string;
  /**
   * What the page declares in `lang`: CSS uppercase follows it (German's ß as SS), and a screen
   * reader reads in its voice.
   */
  readonly page: string;
  /**
   * Steam's word for it (`getCurrentGameLanguage`, the API language codes), or null for one
   * Steam does not list. Steam's language picks the game's on the first start, and the
   * Steamworks files (rich presence, achievements) are written for each language that has one.
   */
  readonly steam: string | null;
  /**
   * A translation still being made (PLAN §11 item 19, L5): its file may lack texts, shown in
   * English meanwhile, and it is offered nowhere — not in the chooser, not by the browser's or
   * Steam's language, not in the Steamworks files — but is there to look at with `&lang=`.
   */
  readonly draft?: boolean;
}

/**
 * The languages the game speaks, by code — lower case, a region's after a hyphen where the
 * language has two (`zh-tw`) — in the chooser's order. Adding one is its row here
 * and its file in `config/locale/`, beside the line in `localeFiles.ts` that reads it — the
 * typecheck and `locale.test.ts` fail on whichever is forgotten. A new language starts as a
 * draft (`draft: true`), and the flag goes once every text is there and has been looked at
 * (`docs/TRANSLATING.md`).
 *
 * Hessian, the south Hessian of Badesalz, is the user's joke (2026-11-01): it has no code of
 * its own, so `hes` here, never sent anywhere, and no browser asks for it — it is only ever
 * chosen. To the browser and `Intl` it is German; Steam does not know it.
 */
export const LANGUAGE_TABLE = {
  en: { name: 'English', intl: 'en-GB', page: 'en', steam: 'english' },
  de: { name: 'Deutsch', intl: 'de-DE', page: 'de', steam: 'german' },
  hes: { name: 'Hessisch', intl: 'de-DE', page: 'de', steam: null },
  fr: { name: 'Français', intl: 'fr-FR', page: 'fr', steam: 'french' },
  es: { name: 'Español', intl: 'es-ES', page: 'es', steam: 'spanish' },
  'zh-cn': { name: '简体中文', intl: 'zh-CN', page: 'zh-CN', steam: 'schinese' },
  ru: { name: 'Русский', intl: 'ru-RU', page: 'ru', steam: 'russian' },
  'pt-br': { name: 'Português (Brasil)', intl: 'pt-BR', page: 'pt-BR', steam: 'brazilian' },
  uk: { name: 'Українська', intl: 'uk-UA', page: 'uk', steam: 'ukrainian' },
} as const satisfies Record<string, LanguageInfo>;

export type Language = keyof typeof LANGUAGE_TABLE;
/** Every language with a file, drafts among them. */
export const LANGUAGES = Object.keys(LANGUAGE_TABLE) as readonly Language[];

/** Whether a language is a translation still being made (`LanguageInfo.draft`). */
export function isDraft(language: Language): boolean {
  return (LANGUAGE_TABLE[language] as LanguageInfo).draft === true;
}

/** The languages a player is offered: every one but the drafts. */
export const OFFERED_LANGUAGES: readonly Language[] = LANGUAGES.filter((code) => !isDraft(code));

/** Each language named in itself, for the chooser. */
export const LANGUAGE_NAMES: Record<Language, string> = mapLanguages((info) => info.name);

/** The language each page declares in `lang`. */
export const PAGE_LANGS: Record<Language, string> = mapLanguages((info) => info.page);

/** The `Intl` tag of each language. */
export const INTL_LOCALES: Record<Language, string> = mapLanguages((info) => info.intl);

/**
 * Steam's names of the languages it lists, by the game's code, drafts left out; Hessian is never
 * Steam's.
 */
export const STEAM_LANGUAGES: Partial<Record<Language, string>> = Object.fromEntries(
  OFFERED_LANGUAGES.flatMap((code) => {
    const steam: string | null = LANGUAGE_TABLE[code].steam;
    return steam === null ? [] : [[code, steam]];
  }),
);

function mapLanguages<T>(of: (info: LanguageInfo) => T): Record<Language, T> {
  return Object.fromEntries(LANGUAGES.map((code) => [code, of(LANGUAGE_TABLE[code])])) as Record<
    Language,
    T
  >;
}

/** Whether `code` names a language the game speaks. */
export function isLanguage(code: string | null | undefined): code is Language {
  return code !== null && code !== undefined && (LANGUAGES as readonly string[]).includes(code);
}

/** Whether `code` names a language offered to players, not a draft. */
function isOffered(code: string): code is Language {
  return (OFFERED_LANGUAGES as readonly string[]).includes(code);
}

/**
 * The first language of the browser's own the game offers — "de-AT" is German — or English.
 * What a first visit starts in, before anybody has chosen. A tag is tried whole before its
 * language alone, so a region's own variant, when the game has one (`zh-TW`), wins over the
 * language's.
 */
export function detectLanguage(preferences: readonly string[]): Language {
  for (const preference of preferences) {
    const tag = preference.toLowerCase();
    if (isOffered(tag)) return tag;
    const code = tag.split('-')[0]!;
    if (isOffered(code)) return code;
    const chinese = code === 'zh' ? chineseOf(tag) : null;
    if (chinese !== null && isOffered(chinese)) return chinese;
    // Another region's variant of the language, where the game has none of the reader's own:
    // Portugal's or Angola's Portuguese reads Brazil's, not English. Never Chinese's, above.
    const variant =
      code === 'zh' ? undefined : OFFERED_LANGUAGES.find((c) => c.startsWith(`${code}-`));
    if (variant !== undefined) return variant;
  }
  return 'en';
}

/**
 * Which Chinese a browser's tag asks for, as the game names them: browsers send "zh", "zh-CN",
 * "zh-Hans-CN" or "zh-SG" for Simplified, "zh-TW", "zh-Hant" or "zh-HK" for Traditional. A
 * Traditional reader is never handed Simplified: until `zh-tw` is spoken, English.
 */
function chineseOf(tag: string): string {
  return /-(hant|tw|hk|mo)(-|$)/.test(tag) ? 'zh-tw' : 'zh-cn';
}

/**
 * The game's language for Steam's word for one (STEAM.md §7.2, S3.4), on the first start only:
 * any Steam lists that the game speaks, else English. After the first start the player's own
 * choice holds, as the menu's Options saves it.
 */
export function languageOfSteam(word: string | null): Language {
  // `STEAM_LANGUAGES`, not the table: Hessian's word is null, as is Steam's when it says none.
  const found = LANGUAGES.find((code) => STEAM_LANGUAGES[code] === word);
  return found ?? 'en';
}
