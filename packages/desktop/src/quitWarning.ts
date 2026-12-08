import { dialog, type BrowserWindow } from 'electron';
import de from '../../../config/locale/de.json' with { type: 'json' };
import en from '../../../config/locale/en.json' with { type: 'json' };
import hes from '../../../config/locale/hes.json' with { type: 'json' };

import { QUIT_CHOICES, QUIT_CHOICE_KEYS, quitChoiceOf, type QuitChoice } from './quitChoice.js';

const TEXTS: Record<string, Record<string, unknown>> = { en, de, hes };

/**
 * A battle royale outlives its host leaving it, but not the host's app, whose server runs it (the
 * users' decision, 2026-12-07). So quitting while one is under way with people in it asks first,
 * in the game's own language — the page's, read from it, since the menu's choice is the page's —
 * and offers to minimise instead (BATTLE_ROYALE §11.6). Quit at once where nobody is in one.
 */
export async function confirmQuit(
  window: BrowserWindow | null,
  people: number,
): Promise<QuitChoice> {
  if (people === 0 || window === null || window.isDestroyed()) return 'quit';
  const language = await pageLanguage(window);
  const text = (key: string): string => {
    const entry = (TEXTS[language]?.[key] ?? TEXTS.en?.[key]) as
      string | { one: string; other: string };
    const said = typeof entry === 'string' ? entry : people === 1 ? entry.one : entry.other;
    return said.replace('{n}', String(people));
  };
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Bollfort',
    message: text('quit.royaleTitle'),
    detail: text('quit.royaleRunning'),
    buttons: QUIT_CHOICES.map((choice) => text(QUIT_CHOICE_KEYS[choice])),
    defaultId: 0,
    cancelId: QUIT_CHOICES.indexOf('stay'),
    noLink: true,
  });
  return quitChoiceOf(response);
}

/** The page's language as its menu set it, Hessian told apart from German by its storage. */
async function pageLanguage(window: BrowserWindow): Promise<string> {
  try {
    const said: unknown = await window.webContents.executeJavaScript(
      "localStorage.getItem('bollfort.language') ?? document.documentElement.lang",
    );
    return typeof said === 'string' && said in TEXTS ? said : 'en';
  } catch {
    return 'en';
  }
}
