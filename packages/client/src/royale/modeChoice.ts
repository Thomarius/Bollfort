import { t } from '../i18n.js';
import { withIcon, type IconName } from '../icons.js';
import { store, stored } from '../storage.js';

/**
 * The battle royale's mode, asked behind the menu's one button (docs/BATTLE_ROYALE.md §8.3, the
 * user's): Solo or Duos, two large choices and Back, the lobby then opened in that mode and fixed
 * for the room's life — a switch in the lobby would break the teams already formed. The last
 * choice is marked next time; a guest joining by a code or Find a game never sees it.
 */

const MODE_KEY = 'bollfort.royaleMode';

export type RoyaleMode = 'solo' | 'duos';

/** The mode chosen last, Solo until one was. */
export function lastRoyaleMode(): RoyaleMode {
  return stored(MODE_KEY) === 'duos' ? 'duos' : 'solo';
}

export function chooseRoyaleMode(choose: (mode: RoyaleMode) => void, click: () => void): void {
  if (document.querySelector('.royale-modes') !== null) return;
  const last = lastRoyaleMode();
  const root = document.createElement('div');
  root.className = 'how-to-play name-ask tutorial-offer royale-modes';
  const option = (mode: RoyaleMode, icon: IconName): string =>
    `<button class="mode-choice${mode === last ? ' primary' : ''}" data-mode="${mode}">` +
    `${withIcon(icon, t(`royale.mode.${mode}`))}<small>${t(`royale.mode.${mode}.what`)}</small></button>`;
  root.innerHTML = `
    <div class="panel">
      <h2>${t('royale.title')}</h2>
      ${option('solo', 'crown')}
      ${option('duos', 'people')}
      <button class="quiet" data-back>${withIcon('back', t('tournament.back'))}</button>
    </div>`;
  const close = (): void => {
    click();
    root.remove();
  };
  root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) =>
    button.addEventListener('click', () => {
      const mode = button.dataset['mode'] === 'duos' ? 'duos' : 'solo';
      store(MODE_KEY, mode);
      close();
      choose(mode);
    }),
  );
  root.querySelector('[data-back]')?.addEventListener('click', close);
  document.body.append(root);
}
