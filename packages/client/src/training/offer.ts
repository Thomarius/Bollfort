import { t } from '../i18n.js';
import { withIcon } from '../icons.js';
import { store, stored } from '../storage.js';

/**
 * The campaign's training offered once, on the first click of the menu's New campaign
 * (docs/CAMPAIGN_TUTORIAL.md §2; the user's, 2026-12-02). Answered either way, it is not asked
 * again; the Training button on the new campaign's screen stays.
 */

const OFFERED_KEY = 'bollfort.campaignTrainingOffered';

/** Kept once the training has been played to its end: its button is marked until then. */
export const TRAINING_DONE_KEY = 'bollfort.campaignTrainingDone';

export interface TrainingOfferFacts {
  /** Offered before, answered either way. */
  offered: boolean;
  /** Played to its end before, from its button. */
  done: boolean;
  /** A browser driven by a script, whose screenshots a window would stand in. */
  automated: boolean;
  /** `?campaignTrainingOffer=1`, for looking at the window itself. */
  forced: boolean;
}

export function shouldOfferTraining(facts: TrainingOfferFacts): boolean {
  if (facts.forced) return true;
  return !facts.offered && !facts.done && !facts.automated;
}

export function trainingOfferFacts(query: URLSearchParams): TrainingOfferFacts {
  return {
    offered: stored(OFFERED_KEY) === '1',
    done: stored(TRAINING_DONE_KEY) === '1',
    automated: navigator.webdriver === true,
    forced: query.get('campaignTrainingOffer') === '1',
  };
}

/** Whether the training has been played to its end, for the mark on its button. */
export function trainingDone(): boolean {
  return stored(TRAINING_DONE_KEY) === '1';
}

/**
 * The window over the menu: the training, or not now — which goes on to the new campaign's screen,
 * where the click was headed.
 */
export function offerTraining(play: () => void, notNow: () => void, click: () => void): void {
  if (document.querySelector('.training-offer') !== null) return;
  const root = document.createElement('div');
  root.className = 'how-to-play name-ask tutorial-offer training-offer';
  root.innerHTML = `
    <div class="panel">
      <h2>${t('training.offerTitle')}</h2>
      <p>${t('training.offerBody')}</p>
      <button class="primary" data-main>${withIcon('play', t('training.offerPlay'))}</button>
      <button class="quiet not-now">${t('training.offerSkip')}</button>
    </div>`;
  const answered = (): void => {
    click();
    store(OFFERED_KEY, '1');
    root.remove();
  };
  root.querySelector('.primary')?.addEventListener('click', () => {
    answered();
    play();
  });
  root.querySelector('.not-now')?.addEventListener('click', () => {
    answered();
    notNow();
  });
  document.body.append(root);
}
