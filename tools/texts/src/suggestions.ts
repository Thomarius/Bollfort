// Suggested edits, given with `--suggestions FILE`: shown in the page as unsaved edits, each
// with its reason and a way back to the text in the file, so a review of proposed changes is
// an ordinary pass through the page and one Save. Nothing is written until that Save.
import { readFileSync } from 'node:fs';

import { LANGUAGES, type Language } from '@bollfort/config';

import { textsOf, type Collection } from './files.js';

/** A suggestion as the file gives it: `collection` may be left out, found by the key. */
export interface SuggestionInput {
  key: string;
  language: Language;
  form?: string;
  /** The text the suggestion was made against. */
  current: string;
  suggested: string;
  reason?: string;
  collection?: string;
}

export interface Suggestion {
  collection: string;
  key: string;
  language: Language;
  form?: string;
  current: string;
  suggested: string;
  reason: string;
  /**
   * `open` if the file still says `current`; `applied` if it already says `suggested`;
   * `outdated` if it says something else, so the suggestion is not offered.
   */
  status: 'open' | 'applied' | 'outdated';
}

export interface Suggestions {
  suggestions: Suggestion[];
  /** Suggestions naming no text there is, as `key (language)`. */
  unknown: string[];
}

/** Reads `path` and checks each suggestion against the texts as they now are. */
export function loadSuggestions(
  root: string,
  collections: Collection[],
  path: string,
): Suggestions {
  const file = JSON.parse(readFileSync(path, 'utf8')) as { suggestions?: SuggestionInput[] };
  const inputs = file.suggestions ?? [];
  const texts = new Map(collections.map((c) => [c.id, textsOf(c, root)]));
  const unknown: string[] = [];
  const suggestions: Suggestion[] = [];
  for (const input of inputs) {
    const where = `${input.key} (${input.language}${input.form === undefined ? '' : `, ${input.form}`})`;
    const id = input.collection ?? collections.find((c) => input.key in texts.get(c.id)!.en)?.id;
    const locale = id === undefined ? undefined : texts.get(id)?.[input.language];
    const text = LANGUAGES.includes(input.language) ? locale?.[input.key] : undefined;
    const actual =
      text === undefined
        ? undefined
        : typeof text === 'string'
          ? input.form === undefined
            ? text
            : undefined
          : input.form === undefined
            ? undefined
            : (text as Record<string, string | undefined>)[input.form];
    if (id === undefined || actual === undefined) {
      unknown.push(where);
      continue;
    }
    suggestions.push({
      collection: id,
      key: input.key,
      language: input.language,
      ...(input.form === undefined ? {} : { form: input.form }),
      current: input.current,
      suggested: input.suggested,
      reason: input.reason ?? '',
      status:
        actual === input.suggested ? 'applied' : actual === input.current ? 'open' : 'outdated',
    });
  }
  return { suggestions, unknown };
}
