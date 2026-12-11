import {
  defaultConfigBundle,
  type CampaignDifficulty,
  type CampaignLevelRules,
  type Ruleset,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import {
  abandonLevel,
  awaitingUpgrades,
  campaignRuleset,
  chooseTower,
  chooseUpgrade,
  continueLevel,
  levelSetup,
  levelUnderway,
  newCampaign,
  levelOutcome,
  recordLevel,
  recordingTag,
  won,
  type CampaignSave,
} from '@bollfort/campaign';
import { PHASES, type Phase } from '@bollfort/sim';

import { app, audio, params, showError } from './app.js';
import { chooseWithShine } from './campaignMotion.js';
import { boardOf, categoryOf, runningOf, type BoardCategory } from './campaignBoard.js';
import {
  deleteCampaign,
  endingBoard,
  loadCampaign,
  newCampaignId,
  savedCampaigns,
  tidyBoards,
  writeCampaign,
} from './campaignSaves.js';
import {
  campaignBoardMarkup,
  campaignMenuMarkup,
  campaignResumeMarkup,
  campaignMusic,
  defeatMarkup,
  introMarkup,
  levelEndButton,
  levelEndText,
  soloSeatInner,
  upgradeMarkup,
  victoryMarkup,
  type PlayersFilter,
} from './campaignScreens.js';
import { t } from './i18n.js';
import { openHowToPlay } from './howToPlay.js';
import { drawCampaignGraph, drawMapPreview } from './campaignMap.js';
import { pathColours } from './campaignGraph.js';
import { saveColour, storedColour } from './colourChoice.js';
import { wireTowerInfo } from './towerInfo.js';
import { openCampaignRoom } from './lobbyFlow.js';
import { readCommon } from './menu.js';
import { runSession, type MatchExits } from './matchScreen.js';
import { preferredStyles, storedName } from './prefs.js';
import { DEFAULT_SETTINGS, localMatchFor, localSession, type Setup } from './session.js';
import { trainingDone } from './training/offer.js';

/**
 * Playing a campaign (docs/CAMPAIGN.md §2, §14.1, CA8): the campaign menu, a level's intro, the
 * level as a match, and what comes after it — the summary of a level cleared, a defeat with its
 * continue, the campaign's end. The save is written the moment a level is over, before its summary shows,
 * so nothing after it can lose the result; a level left before its end counts as lost, its save
 * marked as the level starts and each round (`levelUnderway`) and read as lost wherever it is
 * opened still marked (`abandonLevel`, CAMPAIGN §9).
 */

/** Where the campaign's screens lead out to. */
export interface CampaignExits {
  menu: () => void;
  /** Where a campaign that could not be opened is told of, if not on the new campaign's screen. */
  notice?: (text: string) => void;
  /** The campaign's training (docs/CAMPAIGN_TUTORIAL.md), from the new campaign's screen. */
  training?: () => void;
}

const config = defaultConfigBundle.campaign;

/** A new campaign: its difficulty and its players, and the way in. */
export function openCampaignMenu(exits: CampaignExits, notice: string | null = null): void {
  audio.music('music_menu');
  let chosen: CampaignDifficulty = 'normal';
  let players = 1;
  const draw = (): void => {
    app!.innerHTML = campaignMenuMarkup(config, chosen, notice, players, !trainingDone());
  };
  draw();
  const root = app!;
  const onClick = (event: Event): void => {
    const button = (event.target as HTMLElement).closest('button');
    if (button === null || !root.contains(button) || button.disabled) return;
    audio.play('select');
    if (button.classList.contains('players')) {
      players = Number(button.dataset.players ?? 1);
    } else if (button.classList.contains('difficulty')) {
      chosen = (button.dataset.difficulty as CampaignDifficulty | undefined) ?? chosen;
    } else if (button.id === 'start-campaign') {
      leave();
      const now = new Date();
      const save = newCampaign(config, {
        id: newCampaignId(now),
        difficulty: chosen,
        // The others' names are labels until they take their seats (CAMPAIGN §12).
        names: [
          storedName(),
          ...Array.from({ length: players - 1 }, (_, i) => t('campaign.player', { n: i + 2 })),
        ],
        seed: Math.floor(Math.random() * 0x100000000),
        now: now.toISOString(),
      });
      const saved = writeCampaign(save);
      showCampaign(save, exits, saved ? null : t('campaign.couldNotSave'));
      return;
    } else if (button.id === 'campaign-training' && exits.training !== undefined) {
      leave();
      exits.training();
      return;
    } else if (button.id === 'campaign-how') {
      // How to play at the campaign's own pages (CA13), over this screen.
      openHowToPlay(undefined, () => audio.play('select'), 'campaign');
      return;
    } else if (button.id === 'back') {
      leave();
      exits.menu();
      return;
    }
    notice = null;
    draw();
  };
  const leave = (): void => root.removeEventListener('click', onClick);
  root.addEventListener('click', onClick);
}

/** The running campaigns, filtered by how many play each, to go on with or delete. */
export function openCampaignResume(exits: CampaignExits, notice: string | null = null): void {
  audio.music('music_menu');
  let filter: PlayersFilter = 'all';
  let confirming: string | null = null;
  const draw = (): void => {
    app!.innerHTML = campaignResumeMarkup(
      config,
      runningOf(savedCampaigns()),
      filter,
      confirming,
      notice,
    );
  };
  draw();
  const root = app!;
  const onClick = (event: Event): void => {
    const button = (event.target as HTMLElement).closest('button');
    if (button === null || !root.contains(button) || button.disabled) return;
    audio.play('select');
    const id = button.dataset.id ?? null;
    if (button.dataset.filter !== undefined) {
      const value = button.dataset.filter;
      filter = value === 'all' ? 'all' : (Number(value) as 1 | 2 | 3);
      confirming = null;
    } else if (button.classList.contains('resume') && id !== null) {
      leave();
      // On from there as from the menu; only a campaign that cannot open comes back here.
      playCampaign(id, { ...exits, notice: (text) => openCampaignResume(exits, text) });
      return;
    } else if (button.classList.contains('delete')) {
      confirming = id;
    } else if (button.classList.contains('confirm-delete') && id !== null) {
      deleteCampaign(id);
      confirming = null;
    } else if (button.classList.contains('cancel-delete')) {
      confirming = null;
    } else if (button.id === 'create') {
      leave();
      openCampaignMenu(exits);
      return;
    } else if (button.id === 'back') {
      leave();
      exits.menu();
      return;
    }
    notice = null;
    draw();
  };
  const leave = (): void => root.removeEventListener('click', onClick);
  root.addEventListener('click', onClick);
}

/**
 * The leaderboards, open at `category`: by default the board of the campaign finished last, or a
 * player alone at Normal. Those finished before there were boards are sorted onto them here, and
 * whatever places below a board's last deleted (`tidyBoards`).
 */
export function openCampaignBoard(exits: CampaignExits, category?: BoardCategory): void {
  audio.music('music_menu');
  tidyBoards();
  const size = config.boardSize;
  const last = savedCampaigns().find((e) => e.kind === 'ok' && e.save.finished);
  let open: BoardCategory =
    category ??
    (last?.kind === 'ok' ? categoryOf(last.save) : { difficulty: 'normal', players: 1 });
  const draw = (): void => {
    app!.innerHTML = campaignBoardMarkup(config, boardOf(savedCampaigns(), open, size), open, size);
  };
  draw();
  const root = app!;
  const onClick = (event: Event): void => {
    const button = (event.target as HTMLElement).closest('button');
    if (button === null || !root.contains(button) || button.disabled) return;
    audio.play('select');
    if (button.dataset.difficulty !== undefined) {
      open = { ...open, difficulty: button.dataset.difficulty as CampaignDifficulty };
    } else if (button.dataset.players !== undefined) {
      open = { ...open, players: Number(button.dataset.players) };
    } else if (button.classList.contains('view') && button.dataset.id !== undefined) {
      leave();
      const shown = open;
      playCampaign(button.dataset.id, { menu: () => openCampaignBoard(exits, shown) }, true);
      return;
    } else if (button.id === 'back') {
      leave();
      exits.menu();
      return;
    }
    draw();
  };
  const leave = (): void => root.removeEventListener('click', onClick);
  root.addEventListener('click', onClick);
}

/**
 * The exits of the leaderboard opened from a finished campaign's end: its Back to that end again,
 * whose own Back is still `exits`' menu. Shown from the save in hand, as it may have dropped off
 * the board and been deleted; a co-op campaign's from the copy every page keeps, its room left.
 */
export function boardExits(save: CampaignSave, exits: CampaignExits): CampaignExits {
  return { ...exits, menu: () => showCampaign(save, exits, null) };
}

/**
 * Opens a saved campaign where it stands; `fromBoard` when opened from the leaderboards, whose
 * Back the end then is.
 */
export function playCampaign(id: string, exits: CampaignExits, fromBoard = false): void {
  const save = loadCampaign(id);
  if (save === null) {
    openCampaignResume(exits, t('campaign.gone'));
    return;
  }
  showCampaign(save, exits, null, fromBoard);
}

/**
 * The campaign where it stands: its end once it has one — won, or lost with no continue left, the
 * save kept as its record — its defeat while a lost level waits to be played again, and the next
 * level's intro otherwise.
 */
function showCampaign(
  save: CampaignSave,
  exits: CampaignExits,
  notice: string | null,
  fromBoard = false,
): void {
  // A level begun and never ended — left, the window closed, the power lost — is lost (§9). The
  // host's save for a co-op campaign too, before its room opens.
  if (save.underway !== null) {
    const lost = abandonLevel(config, save, new Date().toISOString());
    if (!writeCampaign(lost)) notice = t('campaign.couldNotSave');
    save = lost;
  }
  // The victory's or the defeat's music under a finished campaign's end, the menus' otherwise.
  audio.music(campaignMusic(config, save));
  // A co-op campaign is played in a room, opened by its host, where it is shown (CAMPAIGN §13).
  if (save.players.length > 1 && !save.finished) {
    void openCampaignRoom(readCommon(), save, () =>
      exits.notice === undefined
        ? openCampaignMenu(exits, t('campaign.noServer'))
        : exits.notice(t('campaign.noServer')),
    );
    return;
  }
  if (save.finished) {
    // Where it placed on its board, which its end says and leads on to.
    const board = endingBoard(save, fromBoard);
    app!.innerHTML = won(config, save)
      ? victoryMarkup(config, save, board)
      : defeatMarkup(config, save, true, board);
    drawCampaignGraph(app!, config, save);
    wire({
      back: () => exits.menu(),
      // The board's Back returns to this end, not to the menu (co-op session, 2026-12-05).
      'to-board': () => openCampaignBoard(boardExits(save, exits), categoryOf(save)),
    });
    return;
  }
  if (save.defeated) {
    app!.innerHTML = defeatMarkup(config, save);
    drawCampaignGraph(app!, config, save);
    wire({
      'retry-level': () => {
        const retried = continueLevel(save, new Date().toISOString());
        const saved = writeCampaign(retried);
        showCampaign(retried, exits, saved ? null : t('campaign.couldNotSave'));
      },
      back: () => exits.menu(),
    });
    return;
  }
  // A level cleared with an upgrade to choose: the choice first, saved before the next level's
  // intro (CAMPAIGN §10).
  if (awaitingUpgrades(save)) {
    app!.innerHTML = upgradeMarkup(config, save, 0);
    for (const button of app!.querySelectorAll<HTMLButtonElement>('button.upgrade')) {
      button.addEventListener('click', () => {
        audio.play('select');
        const kind = button.dataset.upgrade as UpgradeKind;
        chooseWithShine(button, () => {
          const chosen = chooseUpgrade(config, save, 0, kind, new Date().toISOString());
          const saved = writeCampaign(chosen);
          showCampaign(chosen, exits, saved ? notice : t('campaign.couldNotSave'));
        });
      });
    }
    wireTowerInfo(app!, () => audio.play('select'));
    // The towers' cards, after the Special tower card.
    for (const button of app!.querySelectorAll<HTMLButtonElement>('button.tower-choice')) {
      button.addEventListener('click', () => {
        audio.play('select');
        const tower = button.dataset.tower as TowerVariant;
        chooseWithShine(button, () => {
          const chosen = chooseTower(save, 0, tower, new Date().toISOString());
          const saved = writeCampaign(chosen);
          showCampaign(chosen, exits, saved ? notice : t('campaign.couldNotSave'));
        });
      });
    }
    wire({ back: () => exits.menu() });
    return;
  }
  const ruleset = rulesetFor(save);
  const rules = ruleset.campaign as CampaignLevelRules;
  const sails = Object.values(defaultConfigBundle.art.campaign.sails);
  app!.innerHTML = introMarkup(config, save, rules.shape, sails, notice);
  drawMapPreview(rules, levelSetup(config, save).seed);
  drawCampaignGraph(app!, config, save);
  // The person's colour, chosen here as a co-op seat's is in its room (the user's, 2026-11-30).
  const you = app!.querySelector<HTMLElement>('.campaign-you');
  you?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button.colour-choice');
    if (button === null || button.disabled) return;
    audio.play('select');
    const colour = Number(button.dataset.colour ?? 0);
    saveColour(colour);
    you.innerHTML = soloSeatInner(save, colour);
    // The path's marks are the person's alone, recoloured in place, its maps left drawn.
    const [css] = pathColours(save, [colour]);
    for (const mark of app!.querySelectorAll<HTMLElement>('.campaign-path .path-upgrade')) {
      mark.style.color = css ?? '';
    }
  });
  wire({
    'play-level': () => playLevel(save, ruleset, exits),
    back: () => exits.menu(),
  });
}

/** The buttons of a campaign screen, by id; each plays the click before it goes. */
function wire(handlers: Record<string, () => void>): void {
  for (const [id, go] of Object.entries(handlers)) {
    app!.querySelector(`#${id}`)?.addEventListener('click', () => {
      audio.play('select');
      go();
    });
  }
}

function rulesetFor(save: CampaignSave): Ruleset {
  return campaignRuleset(config, defaultConfigBundle.ruleset, levelSetup(config, save));
}

/** The next level as a match on this computer, and what its end does to the campaign. */
function playLevel(begun: CampaignSave, ruleset: Ruleset, exits: CampaignExits): void {
  // Marked as begun before anything else, so a window closed from here on counts it as lost.
  let save = levelUnderway(begun, 0, new Date().toISOString());
  let saved = writeCampaign(save);
  const setup: Setup = {
    seats: [null],
    seed: levelSetup(config, save).seed,
    styles: preferredStyles(),
    name: storedName(),
    settings: DEFAULT_SETTINGS,
    ruleset,
    campaign: recordingTag(save),
    // The person's colour, chosen in the campaign's menu (protocol 45's, solo).
    colours: [storedColour()],
  };
  let after = save;
  const matchExits: MatchExits = {
    // How far the level got, saved as each round starts: left past its first, a continue is spent.
    round: (round) => {
      const reached = levelUnderway(save, round, new Date().toISOString());
      if (reached !== save && !writeCampaign(reached)) saved = false;
      save = reached;
    },
    // Recorded and saved the moment the level is over, before its end screen shows.
    finished: (state) => {
      after = {
        ...recordLevel(config, save, levelOutcome(state), new Date().toISOString()),
        // The colour it was played in, for the path and the end once the picker has moved on.
        players: save.players.map((p) => ({ ...p, colour: storedColour() })),
      };
      saved = writeCampaign(after);
      return levelEndText(config, save, after, state.endedBy === 'level_cleared');
    },
    // Left before the end: lost, as `showCampaign` finds it still underway.
    leave: () => showCampaign(save, exits, saved ? null : t('campaign.couldNotSave')),
    leaveConfirm: 'campaign.leaveConfirm',
    // The end screen leads straight on (CA12): the next level's intro, the level again — a
    // continue spent on it unless it is free — or the campaign's end.
    next: {
      label: () => levelEndButton(after),
      go: () => {
        let notice = saved ? null : t('campaign.couldNotSave');
        if (after.defeated && !after.finished) {
          const retried = continueLevel(after, new Date().toISOString());
          if (!writeCampaign(retried)) notice = t('campaign.couldNotSave');
          showCampaign(retried, exits, notice);
        } else showCampaign(after, exits, notice);
      },
    },
    back: () => exits.menu(),
  };
  // `&snapshot=PHASE` (and `&round=`, `&idle=1`) as a tournament's match has them: `game_over`
  // plays the level out at once, its result counted, for looking at what follows.
  const phase = params.get('snapshot');
  const match = localMatchFor(setup, phase === null, phase === null);
  if (phase !== null && PHASES.includes(phase as Phase)) {
    match.fastForwardTo(
      phase as Phase,
      Number(params.get('round') ?? 0),
      params.get('idle') === '1',
    );
  }
  void runSession(localSession(match, null), setup, matchExits).catch((error: unknown) =>
    showError(t('error.failedToStart'), error),
  );
}
