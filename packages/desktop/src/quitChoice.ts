/**
 * What the quit warning asks while a battle royale this app serves still has people in it
 * (BATTLE_ROYALE §11.6, BRH1): minimising keeps the game running for them and is the default,
 * so the habit of closing a window does the right thing. Minimise rather than a tray icon: the
 * taskbar is there on Windows and every Linux desktop, a tray is not, nor in the Steam Deck's game
 * mode. Apart from the dialog, which needs Electron, so it can be tested.
 */
export type QuitChoice = 'minimise' | 'quit' | 'stay';

/** The dialog's buttons in their order; the first is the default, the last answers Escape. */
export const QUIT_CHOICES: readonly QuitChoice[] = ['minimise', 'quit', 'stay'];

/** The choice of a button the dialog answered with; anything else stays. */
export function quitChoiceOf(response: number): QuitChoice {
  return QUIT_CHOICES[response] ?? 'stay';
}

/** The locale's key of each button's words. */
export const QUIT_CHOICE_KEYS: Record<QuitChoice, string> = {
  minimise: 'quit.royaleMinimise',
  quit: 'quit.royaleQuit',
  stay: 'quit.royaleStay',
};
