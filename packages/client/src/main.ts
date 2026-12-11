// The menus' typefaces, bundled rather than fetched, so the desktop app needs no network:
// Inter for text, Rubik for headings, both under the SIL Open Font License (PLAN §11 item 4, MS1).
import '@fontsource-variable/inter';
import '@fontsource-variable/rubik';
// A script the two lack comes with its first language (`--script-font` in style.css): Noto
// Sans of Fontsource, as `@fontsource-variable/noto-sans-jp` (docs/TRANSLATING.md). Simplified
// Chinese's (2026-12-11): 4.6 MB, split by characters, a page fetching only what it shows.
import '@fontsource-variable/noto-sans-sc';
import {
  defaultConfigBundle,
  defaultTeams,
  languageOfSteam,
  MAX_LEVEL,
  MIN_LEVEL,
  offeredVariants,
} from '@bollfort/config';
import { PHASES, type Phase } from '@bollfort/sim';

import { languageSaved, saveLanguage, setLanguage, t } from './i18n.js';
import { app, audio, showError, params } from './app.js';
import { nextMenuStyle, wearMenuLook } from './menuLook.js';
import { watchWindows } from './windowEntry.js';
import { preferredStyles, chosenSeed, storedName } from './prefs.js';
import type { Setup } from './session.js';
import { ROYALE_DEFAULTS } from './royale/royaleSession.js';
import { openRoyaleLobby } from './royale/royaleLobby.js';
import {
  localMatchFor,
  DEFAULT_BOT,
  localSession,
  settingsFromParams,
  botTowerFromParams,
  towerFromParams,
} from './session.js';
import type { Common } from './menu.js';
import {
  campaignExits,
  playTraining,
  playTutorial,
  showMenu,
  startSteamJoins,
  tournamentExits,
} from './menu.js';
import { openNewTournament, openResumeList } from './tournamentMenu.js';
import { writeTournament } from './tournamentSaves.js';
import { TOURNAMENT_LIMITS } from './tournamentSetup.js';
import { createTournament } from '@bollfort/tournament';
import { openLobby } from './lobbyFlow.js';
import { runSession } from './matchScreen.js';
import { campaignLevelSetup } from './campaignLevel.js';
import { openCampaignBoard, openCampaignMenu, openCampaignResume } from './campaignFlow.js';
import { showLoading } from './loading.js';
import { installDemo, startDemo } from './demo.js';
import { openKeyboard } from './padKeyboard.js';
import { startPadLoop } from './padLoop.js';
import { installStoreArt, storeArtMode } from './storeArt.js';
import { gameHost, steamMissing } from './host.js';
import { syncCloudSaves } from './cloudSaves.js';
import { startSteamPlay } from './steam/steamPlay.js';
import { supporterAdmin } from './styles/admin.js';

/**
 * Bollfort client.
 *
 * A match is played either locally against bots or against an authoritative server.
 * Both drive the same renderer, controls and HUD through one session interface, so the
 * netcode changes where the state comes from and nothing about how the game is presented.
 *
 * This file only starts the page: `app.ts` sets it up, and the query decides whether the
 * menu, a lobby or a match comes first.
 */

// Every window outside a match in the next of the game's looks, the dress taken off as a match
// begins, which dresses itself (PLAN §11 item 4, MS4).
watchWindows(app!, (kind) => wearMenuLook(kind === null ? null : nextMenuStyle(preferredStyles())));

if (params.get('icons') === 'sheet') {
  // Every style's cannon icon side by side, for judging them (`iconSheet.ts`).
  void import('./iconSheet.js')
    .then(({ showIconSheet }) => showIconSheet())
    .catch((e: unknown) => showError('icons', e));
} else if (params.get('icons') === 'app') {
  // The app's icon candidates, one per style (`appIcon.ts`, for `tools/storeart`).
  void import('./appIcon.js')
    .then(({ showAppIcons }) => showAppIcons())
    .catch((e: unknown) => showError('icons', e));
} else if (params.get('icons') === 'achievements') {
  // The Steam achievements' icons, colour and grey (`achievementSheet.ts`, for `tools/storeart`).
  void import('./achievementSheet.js')
    .then(({ showAchievementSheet }) => showAchievementSheet())
    .catch((e: unknown) => showError('icons', e));
} else if (params.get('icons') === 'mutators') {
  // Every mutator's mark at the sizes it is shown (`mutatorIcons.ts`).
  void Promise.all([import('./mutatorIcons.js'), import('./mutators.js')])
    .then(([{ showMutatorIconSheet }, { mutatorName }]) => showMutatorIconSheet(mutatorName))
    .catch((e: unknown) => showError('icons', e));
} else if (params.get('icons') === 'boards') {
  void import('./iconSheet.js')
    .then(({ showBoardSheet }) => showBoardSheet())
    .catch((e: unknown) => showError('icons', e));
} else if (params.get('gaps') === 'preview') {
  // The corner gaps' candidate marks, in every style (`gapPreview.ts`).
  void import('./gapPreview.js')
    .then(({ showGapPreview }) => showGapPreview())
    .catch((e: unknown) => showError('gaps', e));
} else if (params.get('shots') === 'preview') {
  // Every style's shots, the cannon's and both Berthas', side by side (`shotPreview.ts`).
  void import('./shotPreview.js')
    .then(({ showShotPreview }) => showShotPreview())
    .catch((e: unknown) => showError('shots', e));
} else if (params.get('drones') === 'preview') {
  // Every style's drones, parked and in orbit (`dronePreview.ts`).
  void import('./dronePreview.js')
    .then(({ showDronePreview }) => showDronePreview())
    .catch((e: unknown) => showError('drones', e));
} else if (params.get('fleet') === 'preview') {
  // Every style's campaign ships and grunts, enlarged and on its board (`fleetPreview.ts`).
  void import('./fleetPreview.js')
    .then(({ showFleetPreview }) => showFleetPreview())
    .catch((e: unknown) => showError('fleet', e));
} else if (params.get('fortified') === 'preview') {
  // Every style's Fortified Towers, wall with small guns on top (`fortifiedPreview.ts`).
  void import('./fortifiedPreview.js')
    .then(({ showFortifiedPreview }) => showFortifiedPreview())
    .catch((e: unknown) => showError('fortified', e));
} else if (supporterAdmin() && params.get('page') !== null) {
  // A developer's page the private supporter package brings, a style's sketch while it is
  // designed (`styles/supporter.ts`); without the package there are none.
  const name = params.get('page')!;
  void import('./styles/supporter.js')
    .then(({ SUPPORTER_PAGES }) => {
      const page = SUPPORTER_PAGES[name];
      if (page === undefined) throw new Error(`no supporter page "${name}"`);
      return page();
    })
    .catch((e: unknown) => showError('page', e));
} else {
  // Every sound and music file first, behind a loading screen (ARCHIVE 14b);
  // then the page the query asks for.
  // A click asked for, where the browser needs one for sound, only on the way to the menu.
  const routed = [
    'autostart',
    'campaign',
    'host',
    'join',
    'tournament',
    'tutorial',
    'campaignTraining',
    'demo',
    'storeArt',
    'steamLobby',
  ];
  const toMenu = !routed.some((key) => params.has(key));
  void showLoading({ askClick: toMenu, pictures: toMenu })
    .then(start)
    .catch((e: unknown) => showError(t('error.unhandled'), e));
}

/** The page the query asks for: a match, a lobby, a tournament's screen, or the menu. */
function start(): void {
  // The saves Steam Cloud brought, before any screen lists them (STEAM.md §9.4).
  syncCloudSaves();
  // Steam's store art (`storeArt.ts`): the logo alone, or a watched match as a picture.
  installStoreArt(params);
  if (storeArtMode(params) === 'logo') return;
  // The demo's button and idle clock, for whenever the menu stands bare (`demo.ts`).
  installDemo();
  // A controller, in the menus and the match alike (STEAM.md §8).
  startPadLoop((input) => openKeyboard(input, () => audio.play('select')));
  if (params.get('tutorial') === '1') {
    // Straight into the tutorial (docs/TUTORIAL.md), for looking at it.
    playTutorial();
  } else if (params.get('campaignTraining') === '1') {
    // Straight into the campaign's training (docs/CAMPAIGN_TUTORIAL.md), for looking at it.
    playTraining();
  } else if (params.get('demo') === '1') {
    // Straight into the demo, for looking at it; a click comes back to the menu.
    showMenu();
    startDemo();
  } else if (params.get('campaign') === 'menu') {
    // The campaign's screens, whether or not the menu shows their row (CA8): a new campaign,
    // `=resume` the running ones, `=board` the leaderboards.
    openCampaignMenu(campaignExits());
  } else if (params.get('campaign') === 'resume') {
    openCampaignResume({ menu: () => showMenu() });
  } else if (params.get('campaign') === 'board') {
    openCampaignBoard({ menu: () => showMenu() });
  } else if (params.get('campaign') === '1') {
    // A campaign level alone, for trying it until the campaign has its screens (CA1).
    playLocal(campaignLevelSetup(params, chosenSeed(), t('menu.defaultName'), preferredStyles()));
  } else if (params.get('royale') !== null) {
    // A battle royale at once, for looking at it (docs/BATTLE_ROYALE.md): against bots on this
    // computer, or `=host` in a room on the server; `&players=16&levels=3-6`, `&specials=1`.
    playRoyaleFromAddress();
  } else if (params.get('autostart') === '1') {
    const count = Number(params.get('players') ?? 3);
    // ?watch=1 fills every seat with a bot, which is how a match is observed rather
    // than played.
    const watching = params.get('watch') === '1';
    // &level=N sets every bot's skill level, 1 to 10.
    const asked = Number(params.get('level'));
    const level =
      Number.isInteger(asked) && asked >= MIN_LEVEL && asked <= MAX_LEVEL ? asked : DEFAULT_BOT;
    const setup: Setup = {
      seats: Array.from({ length: count }, (_, i) => (i === 0 && !watching ? null : level)),
      seed: chosenSeed(),
      styles: preferredStyles(),
      name: t('menu.defaultName'),
      settings: settingsFromParams(),
      // &tower=KIND, where &specials=1 plays them; bots draw theirs.
      specials: Array.from({ length: count }, (_, i) =>
        i === 0 && !watching ? towerFromParams() : null,
      ),
      // &botTower=KIND, every bot's tower, as a host may set it in the lobby (the store's loop of
      // Lightning against Frost, 2026-12-04); unknown or omitted, each its draw.
      ...(botTowerFromParams() === null
        ? {}
        : { botTowers: Array.from({ length: count }, () => botTowerFromParams() ?? 'drawn') }),
      // &teams=N puts the seats in teams of N, in seat order, when N divides the table.
      ...(Number(params.get('teams') ?? 1) > 1 && count % Number(params.get('teams')) === 0
        ? { teams: defaultTeams(count, Number(params.get('teams'))) }
        : {}),
    };
    playLocal(setup);
  } else if (params.get('host') !== null || params.get('join') !== null) {
    // The lobby had no way in except clicking through the menu, which meant it could not
    // be looked at the way `?autostart=1` lets a match be looked at — and it went
    // un-inspected at more than four seats for exactly that long.
    const joining = params.get('join');
    const common: Common = {
      styles: preferredStyles(),
      name: params.get('name') ?? storedName(),
      isPublic: params.get('private') !== '1',
    };
    const host = params.get('host');
    void openLobby(common, joining, host === null ? undefined : Number(host)).catch(
      (error: unknown) =>
        showError(t(joining !== null ? 'error.couldNotJoin' : 'error.couldNotHost'), error),
    );
  } else if (params.get('tournament') === 'new') {
    // The tournament screens, reachable as the lobby is, for looking at them.
    openNewTournament(
      {
        styles: preferredStyles(),
        name: params.get('name') ?? storedName(),
        isPublic: params.get('private') !== '1',
      },
      tournamentExits(params.get('private') !== '1'),
    );
  } else if (params.get('tournament') === 'resume') {
    openResumeList(tournamentExits(params.get('private') !== '1'));
  } else if (params.get('tournament') === 'demo') {
    // A tournament to look at: teams of two, a league and an archnemesis, from `&seed=`, saved
    // under one id so that looking again replaces it rather than piling saves up.
    const now = new Date();
    const save = createTournament(
      {
        seed: chosenSeed(),
        teamSize: 2,
        hostName: params.get('name') ?? storedName(),
        teamName: 'Bastion',
        teamBots: [{ name: 'Mira', level: 5 }],
        levels: { min: 4, max: 6 },
        archnemesis: 'Nemesis',
        length: 'medium',
        league: true,
        knockout: 'double',
        matchTeams: { min: 2, max: 4 },
        maxRounds: 10,
        // With &specials=1, its bots' towers fixed, half the teams one tower's (2026-10-28).
        specials: params.get('specials') === '1',
      },
      defaultConfigBundle.tournament,
      TOURNAMENT_LIMITS,
      { id: 't-demo', now: now.toISOString() },
      offeredVariants(defaultConfigBundle.ruleset.specials),
    );
    writeTournament(save);
    tournamentExits(params.get('private') !== '1').play(save.id);
  } else {
    showMenu();
    // The Steam build: with Steam, the menu again with Steam's rows, and invites taken
    // (STEAM.md §7.3); started without Steam it plays locally, and says online play needs it.
    void gameHost()
      ?.steam()
      .then(async (steam) => {
        if (steamMissing(steam)) {
          showMenu(t('steam.missing'));
          return;
        }
        if ((await startSteamPlay()) === null) return;
        // The first start under Steam speaks Steam's language; after that, the player's choice.
        if (!languageSaved() && params.get('lang') === null) {
          const chosen = languageOfSteam(steam.language);
          saveLanguage(chosen);
          setLanguage(chosen);
        }
        showMenu();
        startSteamJoins();
      });
  }
}

/**
 * A local match from the address, played at once: `&snapshot=PHASE` fast-forwards it to a
 * phase (`&round=N` one deep in, `&idle=1` the person's seat left undriven) and is not recorded.
 */
function playRoyaleFromAddress(): void {
  const room = ROYALE_DEFAULTS;
  const asked = Number(params.get('players') ?? 16);
  const players = Number.isInteger(asked)
    ? Math.min(room.maxPlayers, Math.max(room.minPlayers, asked))
    : 16;
  const range = /^(\d+)-(\d+)$/.exec(params.get('levels') ?? '');
  const levels =
    range === null
      ? room.levels
      : {
          min: Math.max(MIN_LEVEL, Math.min(Number(range[1]), Number(range[2]))),
          max: Math.min(MAX_LEVEL, Math.max(Number(range[1]), Number(range[2]))),
        };
  const common = {
    name: params.get('name') ?? t('menu.defaultName'),
    styles: preferredStyles(),
    isPublic: params.get('private') !== '1',
  };
  const mode = params.get('royale');
  // `=menu` the lobby, from the menu's way in; `=1` begun at once on this computer, `=host` in a
  // room on the server the page came from.
  void openRoyaleLobby(
    common,
    mode === 'menu' ? null : { players, levels, specials: params.get('specials') === '1' },
    mode === 'host' ? 'only' : mode === '1' ? 'never' : 'try',
    // `&duos=1`: teams of two, the menu's panel skipped (BATTLE_ROYALE §8.3).
    params.get('duos') === '1',
  ).catch((error: unknown) => showError(t('error.failedToStart'), error));
}

function playLocal(setup: Setup): void {
  const phase = params.get('snapshot');
  const match = localMatchFor(setup, phase === null, phase === null);
  // &round=N stops at that phase in round N or later, for looking at a match deep in.
  if (phase !== null && PHASES.includes(phase as Phase)) {
    match.fastForwardTo(
      phase as Phase,
      Number(params.get('round') ?? 0),
      params.get('idle') === '1',
    );
  }
  void runSession(localSession(match), setup).catch((error: unknown) =>
    showError(t('error.failedToStart'), error),
  );
}
