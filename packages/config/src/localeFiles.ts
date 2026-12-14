import type { Language } from './languages.js';

import en from '../../../config/locale/en.json' with { type: 'json' };
import de from '../../../config/locale/de.json' with { type: 'json' };
import hes from '../../../config/locale/hes.json' with { type: 'json' };
import fr from '../../../config/locale/fr.json' with { type: 'json' };
import es from '../../../config/locale/es.json' with { type: 'json' };
import zhCn from '../../../config/locale/zh-cn.json' with { type: 'json' };
import ru from '../../../config/locale/ru.json' with { type: 'json' };
import ptBr from '../../../config/locale/pt-br.json' with { type: 'json' };
import uk from '../../../config/locale/uk.json' with { type: 'json' };

/*
 * The one place the locale files are read (PLAN §11 item 19): a line here for each language of
 * `LANGUAGE_TABLE`, which the typecheck asks for, and `locale.test.ts` fails on a file in
 * `config/locale/` that is not read. Raw, without schemas, so the desktop window can bring the
 * texts without the rest of the configuration (`@bollfort/config/localeFiles`): parsing them
 * there made 2.5 kB of script 870 kB. The configuration parses them (`locales`, `defaults.ts`).
 */

/** Every text the game shows, keyed as in English, the reference. */
export type TextKey = keyof typeof en;

/** Each language's file as written, English's typed so its keys are `TextKey`. */
export const LOCALE_FILES: { readonly en: typeof en } & Readonly<Record<Language, object>> = {
  en,
  de,
  hes,
  fr,
  es,
  'zh-cn': zhCn,
  ru,
  'pt-br': ptBr,
  uk,
};
