import { defaultConfigBundle } from '@bollfort/config';

import { app, audio, showError } from '../app.js';
import { t } from '../i18n.js';
import { pads } from '../pads.js';
import { perf } from '../perf.js';
import { runSession } from '../matchScreen.js';
import { DEFAULT_SETTINGS, type Session, type Setup } from '../session.js';
import { trainingFinished } from '../steam/achievements.js';
import { store } from '../storage.js';
import { TutorialPanel, type PanelTexts } from '../tutorial/panel.js';
import { DirectedMatch } from '../tutorial/session.js';
import { YOU, trainingBoard } from './board.js';
import { TrainingDirector } from './director.js';
import { TRAINING_LAYOUT } from './layout.js';
import { TRAINING_DONE_KEY } from './offer.js';

/** Where the training leads: the menu, and the new campaign's screen. */
export interface TrainingWays {
  menu(): void;
  campaign(): void;
}

const TEXTS: PanelTexts = {
  kickerNote: 'training.kickerNote',
  skip: 'training.skip',
  doneTitle: 'training.doneTitle',
  doneBody: 'training.doneBody',
  play: 'training.toCampaign',
  menu: 'tutorial.toMenu',
};

/**
 * The campaign's training (docs/CAMPAIGN_TUTORIAL.md), from the new campaign's screen, the offer
 * on the first New campaign or `?campaignTraining=1`: Medieval for building and Night for combat,
 * as the tutorial, whatever the menu has chosen.
 */
export function startTraining(ways: TrainingWays): void {
  const state = trainingBoard(t('local.you'));
  const match = new DirectedMatch(state, new TrainingDirector(state));
  const { director } = match;
  // For driving it from a script, as the tutorial is (`&perf=1`).
  if (perf.enabled) Object.assign(globalThis, { bollfortTraining: match });
  let paused: number | null = null;
  const session: Session = {
    state,
    humanPlayer: YOU,
    get tickFraction() {
      return match.tickFraction;
    },
    get finished() {
      return match.finished;
    },
    advance: (ms) => match.advance(ms),
    submit: (action) => match.submit(action),
    get pausedBy() {
      return paused;
    },
    setPaused: (on) => {
      paused = on ? YOU : null;
      match.halted = on;
    },
    status: () => '',
    network: () => null,
    leave: () => undefined,
    rematch: null,
    requestRematch: () => undefined,
    botLevels: [null],
  };
  const setup: Setup = {
    seats: [null],
    seed: TRAINING_LAYOUT.seed,
    styles: { build: 'pixel', combat: 'night' },
    name: t('local.you'),
    settings: DEFAULT_SETTINGS,
    ruleset: state.ruleset,
  };

  let panel: TutorialPanel | null = null;
  let stop: (() => void) | null = null;
  let ended = false;
  /** When the level was seen cleared, for the retreat to play out before the last notes. */
  let clearedAt: number | null = null;
  const next = (): void => {
    if (!director.holding) return;
    audio.play('select');
    match.continue();
  };
  const leave = (then: () => void): void => {
    document.body.classList.remove('training-threat');
    panel?.destroy();
    panel = null;
    stop?.();
    stop = null;
    then();
  };
  void runSession(session, setup, {
    // Leaving from the pause menu: no question, nothing is lost.
    leave: () => {
      document.body.classList.remove('training-threat');
      panel?.destroy();
      ways.menu();
    },
    back: () => {
      document.body.classList.remove('training-threat');
      panel?.destroy();
      ways.menu();
    },
    tutorial: {
      allows: (action) => director.allows(state, action),
      marks: () => director.marks(state),
      camera: () => director.camera(),
      celebrating: () => director.celebrating,
      bannersAtEnd: () => false,
      clockShown: () => false,
      inputOpen: () => director.inputOpen,
      turnHint: () => director.turnHint,
      heard: (events) => events,
      frame: () => {
        if (panel === null) return;
        // A controller's Accept is Continue while a note is up (STEAM.md §8).
        if (director.holding && pads.pressed.has('accept')) next();
        // The enemy seen to retreat, under its banner, before what is only told.
        if (director.step === 'retreat') {
          clearedAt ??= performance.now();
          if (performance.now() - clearedAt > defaultConfigBundle.art.campaign.retreatMs + 800) {
            director.retreated();
          }
        }
        // The HUD's threat bar ringed while a card speaks of it.
        document.body.classList.toggle('training-threat', director.pointsAtThreat);
        panel.update(director.card(state));
        if (director.finished && !ended) {
          ended = true;
          store(TRAINING_DONE_KEY, '1');
          trainingFinished();
          panel.finish(
            () => leave(ways.campaign),
            () => leave(ways.menu),
            () => audio.play('select'),
          );
        }
      },
    },
  })
    .then((cleanup) => {
      stop = cleanup;
      panel = new TutorialPanel(
        app!,
        () => {
          audio.play('select');
          leave(ways.menu);
        },
        next,
        TEXTS,
      );
    })
    .catch((error: unknown) => showError(t('error.failedToStart'), error));
}
