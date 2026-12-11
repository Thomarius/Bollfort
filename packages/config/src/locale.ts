import { z } from 'zod';

import { LANGUAGES, type Language } from './languages.js';

export * from './languages.js';
export * from './presence.js';

/*
 * The game's texts, one file a language in `config/locale/` (PLAN 11.20): flat keys grouped
 * by screen, whole sentences with named placeholders (`{name}`), since word order differs
 * between languages and a sentence assembled from pieces cannot be translated. Adding a
 * language is adding a file, its row in `LANGUAGE_TABLE` (`languages.ts`) and the line
 * reading it (`localeFiles.ts`). English is the reference: every other
 * language must have exactly its keys and, in each, the same placeholders.
 */

/** The forms a plural may take, as `Intl.PluralRules` names them. */
export const PLURAL_FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
export type PluralForm = (typeof PLURAL_FORMS)[number];

/**
 * A text: a sentence, or a plural — the forms the language needs, `other` always among
 * them, the count given as `{n}`.
 */
export const LocaleTextSchema = z.union([
  z.string(),
  z
    .strictObject({
      zero: z.string().optional(),
      one: z.string().optional(),
      two: z.string().optional(),
      few: z.string().optional(),
      many: z.string().optional(),
      other: z.string(),
    })
    .readonly(),
]);
export type LocaleText = z.infer<typeof LocaleTextSchema>;

export const LocaleSchema = z.record(z.string(), LocaleTextSchema);
export type Locale = z.infer<typeof LocaleSchema>;

/**
 * Texts kept apart from the shared locale, a style's own (SP1a): a set for each language of
 * `LANGUAGE_TABLE` and no other, so a language added there asks each such file for its texts
 * without anyone listing the languages again.
 */
export const LocalesSchema = z.strictObject(
  Object.fromEntries(LANGUAGES.map((language) => [language, LocaleSchema])),
) as unknown as z.ZodType<Record<Language, Locale>>;

/**
 * A count's plural inside a sentence, written as ICU writes it:
 * `{r, plural, one {# block} other {# blocks}}`, `#` standing for the count (PLAN L9). A text
 * holding several counts gives each its own, so each noun agrees with its number — which a
 * plural of the whole text, chosen by `n` alone, cannot do. `start` and `end` bound it in the text.
 */
export interface InlinePlural {
  readonly name: string;
  readonly forms: Readonly<Partial<Record<string, string>>>;
  readonly start: number;
  readonly end: number;
}

/** Every inline plural in `text`, in order; throws on one written wrongly. */
export function inlinePlurals(text: string): InlinePlural[] {
  const found: InlinePlural[] = [];
  const opening = /\{(\w+),\s*plural,\s*/g;
  for (let match = opening.exec(text); match !== null; match = opening.exec(text)) {
    const forms: Record<string, string> = {};
    let at = opening.lastIndex;
    for (;;) {
      while (text[at] === ' ') at++;
      if (text[at] === '}') break;
      const form = /^(\w+)\s*\{/.exec(text.slice(at));
      if (form === null) throw new Error(`a plural written wrongly in “${text}”`);
      const open = at + form[0].length - 1;
      let depth = 0;
      let close = open;
      for (; close < text.length; close++) {
        if (text[close] === '{') depth++;
        else if (text[close] === '}' && --depth === 0) break;
      }
      if (close >= text.length) throw new Error(`a plural left open in “${text}”`);
      forms[form[1]!] = text.slice(open + 1, close);
      at = close + 1;
    }
    found.push({ name: match[1]!, forms, start: match.index, end: at + 1 });
    opening.lastIndex = at + 1;
  }
  return found;
}

/**
 * `text` with each inline plural replaced by the form its count asks for, its `#` written as the
 * count's placeholder, so the count is filled and formatted as any other. `select` names a
 * number's form by the language's rules; a count given as anything but a number takes `other`.
 */
export function choosePlurals(
  text: string,
  params: Readonly<Record<string, string | number>>,
  select: (n: number) => string,
): string {
  if (!text.includes('plural,')) return text;
  let written = '';
  let from = 0;
  for (const plural of inlinePlurals(text)) {
    const value = params[plural.name];
    const which = typeof value === 'number' ? select(value) : 'other';
    const form = plural.forms[which] ?? plural.forms.other ?? '';
    written += text.slice(from, plural.start) + form.replace(/#/g, `{${plural.name}}`);
    from = plural.end;
  }
  return written + text.slice(from);
}

/** The placeholders a text uses, across all its forms and its inline plurals'. */
export function placeholders(text: LocaleText): Set<string> {
  const found = new Set<string>();
  const forms = typeof text === 'string' ? [text] : Object.values(text);
  const gather = (form: string): void => {
    let rest = '';
    let from = 0;
    for (const plural of inlinePlurals(form)) {
      found.add(plural.name);
      for (const body of Object.values(plural.forms)) gather(body!);
      rest += form.slice(from, plural.start);
      from = plural.end;
    }
    rest += form.slice(from);
    for (const match of rest.matchAll(/\{(\w+)\}/g)) found.add(match[1]!);
  };
  for (const form of forms) if (form !== undefined) gather(form);
  return found;
}

/**
 * What is wrong with a text's inline plurals in a language whose cardinal rules name
 * `categories`: a form it lacks, `other` above all, or one no rule names. Empty when right.
 */
export function inlinePluralProblems(text: LocaleText, categories: readonly string[]): string[] {
  const problems: string[] = [];
  const forms = typeof text === 'string' ? [text] : Object.values(text);
  for (const form of forms) {
    if (form === undefined) continue;
    let plurals: InlinePlural[];
    try {
      plurals = inlinePlurals(form);
    } catch (error) {
      problems.push((error as Error).message);
      continue;
    }
    for (const plural of plurals) {
      for (const wanted of new Set([...categories, 'other'])) {
        if (!(wanted in plural.forms)) problems.push(`{${plural.name}} lacks ${wanted}`);
      }
      for (const given of Object.keys(plural.forms)) {
        if (!(PLURAL_FORMS as readonly string[]).includes(given)) {
          problems.push(`{${plural.name}} has no form ${given}`);
        }
      }
    }
  }
  return problems;
}

/**
 * What is wrong with `locale` against the English reference: keys missing or unknown, and
 * keys whose placeholders differ — a translation that drops `{name}` would show a sentence
 * about nobody. Empty when it is complete. A draft (`LanguageInfo.draft`) may lack texts, shown
 * in English meanwhile, but nothing else.
 */
export function localeProblems(
  reference: Locale,
  locale: Locale,
  { draft = false }: { draft?: boolean } = {},
): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(reference)) {
    const text = locale[key];
    if (text === undefined) {
      if (!draft) problems.push(`missing: ${key}`);
      continue;
    }
    const want = [...placeholders(reference[key]!)].sort().join(',');
    const have = [...placeholders(text)].sort().join(',');
    if (want !== have) problems.push(`placeholders of ${key}: {${have}}, not {${want}}`);
  }
  for (const key of Object.keys(locale)) {
    if (!(key in reference)) problems.push(`unknown: ${key}`);
  }
  return problems;
}
