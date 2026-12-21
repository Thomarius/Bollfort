import { heroCard } from './animeBanner.js';
import { defaultConfigBundle, type ArtStyle, type Ruleset, type TextKey } from '@bollfort/config';
import { audioManifest } from './styles/data.js';
import { styleArt } from './styles/registry.js';
import {
  circleOffsets,
  craterTilesOf,
  strikesOnFiring,
  footprintOf,
  inFlight,
  owesCastleChoice,
  type Action,
  type MatchEvent,
  type MatchState,
  type Phase,
} from '@bollfort/sim';

import { countdownBeat, hideClocks, showsClock } from './clock.js';
import { Controls, inputMode, maySwitchTower, placeableCannons, readyCannons } from './controls.js';
import {
  cannonImg,
  placeIconPx,
  placeIconsHtml,
  skipMeterHtml,
  switchHintHtml,
  turnHintHtml,
} from './towerIcons.js';
import { defaultArtConfig, variantCost, variantKind } from '@bollfort/config';
import { bannersFor, type LifeLost, type PointsGained } from './banners.js';
import { matchPalette, playerCssColour, playerLightTint, useMatchPalette } from './colours.js';
import { matchShapes, playerShape, useMatchShapes } from './shapes.js';
import { NetworkBadge } from './network.js';
import { ConnectionNotice, noticeFor } from './connectionNotice.js';
import { WatchingStrip } from './watching.js';
import { flourishes, onGraphics, storedGraphics } from './graphics.js';
import { LookRotation, openLookGallery } from './looks.js';
import { openStyleShowcase, showcaseOpen } from './styleShowcase.js';
import { t } from './i18n.js';
import { CampaignCallouts } from './campaignCallouts.js';
import { Hud } from './hud.js';
import type { IslandBanner } from './boardLabels.js';
import { MatchAudio } from './matchAudio.js';
import { announcementLines, announcementTitle, isTeamMatch, ranking, teamName } from './scores.js';
import { buildHints, type BuildHints } from './hints.js';
import { timerSpot } from './timerSpot.js';
import { hereSpot } from './hereSpot.js';
import { MatchLog } from './summary.js';
import { motionReduced, storedMotion } from './motion.js';
import { styleMusicOn } from './styleMusicSetting.js';
import { PauseControls, pausesOnBlur } from './pause.js';
import { Autopilot } from './autopilot.js';
import { PadMatch } from './padMatch.js';
import { padText, pads } from './pads.js';
import { storeArtMode, storeArtSplit } from './storeArt.js';
import { CURSOR_SPEEDS, storedCursorSpeed } from './padSettings.js';
import { howToSectionFor, openHowToPlay } from './howToPlay.js';
import {
  fitBoard,
  openingShot,
  peekTowards,
  winnerShot,
  type CameraPlacement,
  type CameraShot,
  type FittedView,
} from './camera.js';
import { RoyaleCamera, boxRect, islandRuns, type TileRun } from './royale/royaleCamera.js';
import { RoyaleHud } from './royale/royaleHud.js';
import { RoyaleLeaderboard } from './royale/royaleLeaderboard.js';
import { royaleTagsFor, tagsShown } from './royale/royaleTags.js';
import { FreezeFrame } from './royale/freezeFrame.js';
import { boardFrame, gunKey } from './royale/hashFrame.js';
import { useHashFrame, withHashFrame, type HashFrame } from './render/noise.js';
import { carryGunAims, restingAngle } from './render/theme.js';
import type { BoardPalette } from './royale/colours.js';
import { teamBox } from './royale/royaleSession.js';
import { partnerNotice } from './royale/standings.js';
import { storedBuildZoom } from './buildZoomSetting.js';
import { wheelZooms } from './mouseWheelSetting.js';
import { guardLeaving, showTitle } from './pageTitle.js';
import { frameDue, frameIntervalMs } from './displaySettings.js';
import {
  IslandZoom,
  buttonSpot,
  islandBox,
  islandShot,
  screenRect,
  timerBeside,
  towardsIsland,
  type Rect,
} from './islandZoom.js';
import { ZOOM_BUTTON_PX, ZoomButton } from './zoomButton.js';
import { perf } from './perf.js';
import { SplitTitle } from './decor.js';
import { bannerProgress, looksAround, type Look } from './transition.js';
import { Scene, createTheme, type Ghost, type SceneLook } from './render/scene.js';
import { levelCleared, retreatReason } from './render/retreat.js';
import { hasBlast } from './render/towerMarks.js';
import { app, audio, params } from './app.js';
import { saveStyles } from './prefs.js';
import type { Session, Setup } from './session.js';
import { showMenu } from './menu.js';
import { BoardEffects } from './boardEffects.js';
import { leakCells } from './leak.js';
import {
  achievementsOn,
  matchAchievements,
  matchCounts,
  royaleAchievements,
} from './steam/achievements.js';
import type { Cell } from './render/theme.js';

/** A match on screen: the board, the HUD, the sound and the controls, frame by frame. */

/** Height of the HUD's top bar — the phase, timer and roster — kept clear of the board. */
const HUD_BAR_PX = 64;

/** The loading screen's fade as the board comes (`.preparing.done` in style.css). */
const PREPARING_FADE_MS = 400;

/**
 * Resolves once what is on the page has been painted: a frame for the layout, and the one
 * after it, by which the browser has drawn it — so work that holds the page afterwards
 * holds it with this on screen, not the screen before.
 */
function shownOnScreen(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

/**
 * Where a match leads other than the menu and a rematch: a tournament's match records its
 * result as it ends, leads on to the standings, and is left for the tournament, to be
 * played again (ARCHIVE 13w §1.7).
 */
export interface MatchExits {
  /**
   * Called once, as the match is first seen over, before the summary shows; a line it returns
   * stands on the summary under the headline — a tournament's, what the result did to it — and a
   * campaign level names its own headline too.
   */
  finished?(state: MatchState): string | { headline: string; line: string } | void;
  /**
   * The match's round as it is first seen and each time it changes, until the match is over: a
   * campaign level's save keeps how far it got, so leaving it costs what losing there would.
   */
  round?(round: number): void;
  /** Leaving before the end — paused, or watching after being knocked out. */
  leave?(): void;
  /** What Leave match asks before it goes. */
  leaveConfirm?: TextKey;
  /**
   * The summary's main button, in place of Rematch, and its way on; its label asked again once the
   * match is over, where the way on depends on how it ended (a campaign level won or lost).
   */
  next?: { label: TextKey | (() => TextKey); go(): void };
  /** The summary's way back, once the match is over; the menu without one. */
  back?(): void;
  /** The Rematch button's label where it is somebody else's to press. */
  waitLabel?: TextKey;
  /**
   * A demo behind the menu (`demo.ts`): bots only, run like a screensaver — none of the
   * match's music or sounds, the menu's music playing on so the way back is instant; no
   * Pause and no summary; held still while the window is away, as a played match is.
   */
  demo?: boolean;
  /** The tutorial (docs/TUTORIAL.md): its rails, its pointers and its camera. */
  tutorial?: TutorialHooks;
}

/**
 * What the tutorial asks of the match screen (docs/TUTORIAL.md §5): which moves it lets
 * through, what it points at, where the camera is, and when the end may be celebrated. No
 * summary, no clocks and no island zoom while it plays.
 */
export interface TutorialHooks {
  allows(action: Action): boolean;
  /** The tiles to point at, drawn as a leak is. */
  marks(): readonly Cell[];
  /** Where the camera goes: the whole board, an island, or close on a tile (the training's). */
  camera(): 'board' | 'you' | 'rival' | { x: number; y: number; zoom?: number };
  /** Whether the fireworks may go up: the win is told last. */
  celebrating(): boolean;
  /** Whether the islands' banners stay up once the match is over, to be explained. */
  bannersAtEnd(): boolean;
  /** Whether the phase's clock is shown: the tutorial holds them, but for one countdown. */
  clockShown(): boolean;
  /** Whether the person's moves are open: no ghost nor reticle under a card being read. */
  inputOpen(): boolean;
  /** Whether the cursor shows how a piece is turned, so the words need name no button. */
  turnHint(): boolean;
  /**
   * The frame's events as they are to be heard: the end's fanfare held back until the win is
   * told, so it does not sound over what comes before it.
   */
  heard(events: readonly MatchEvent[]): readonly MatchEvent[];
  /** Every frame, once the match has moved on: the card, and the way on at the end. */
  frame(): void;
}

/** How close the tutorial's camera comes onto an island, and how fast it gets there. */
const TUTORIAL_ZOOM = 1.8;
const TUTORIAL_CAMERA_MS = 500;
/** The room the tutorial's card takes above the board, which is fitted below it. */
const TUTORIAL_CARD_PX = 200;

/** Plays a session; resolves with what takes it down, once it is running. */
export async function runSession(
  session: Session,
  setup: Setup,
  exits: MatchExits = {},
): Promise<() => void> {
  // Steam achievements (docs/STEAM_ACHIEVEMENTS.md AC3): the person's own play, the detector fed
  // every step from here. Asked before the board is built, so no step can come first; a board
  // joined after its start was played in part by a bot, which the detector is told.
  const tutorial = exits.tutorial ?? null;
  /**
   * A battle royale (docs/BATTLE_ROYALE.md §6): its boards swapped under the screen, so what is
   * measured from a board below is measured again at each swap (`takeRoyaleBoard`).
   */
  const royale = session.royale ?? null;
  /**
   * A battle royale's board as decoration reads it, each island in its own frame (BR7,
   * `royale/hashFrame.ts`), so an island looks alike on every board; set for the board shown.
   */
  let hashFrame: HashFrame | null = null;
  const frameBoard = (): void => {
    if (royale === null) return;
    hashFrame = boardFrame(session.state, royale.members);
    useHashFrame(hashFrame);
  };
  frameBoard();
  /**
   * Each gun's aim by its place on its island and its player's (BR7), so a gun keeps pointing where
   * it pointed across a swap, the looks and the guns' numbers being new on every board.
   */
  const aims = new Map<string, number>();
  if (royale !== null) {
    carryGunAims((_, cannon) =>
      hashFrame === null ? null : (aims.get(gunKey(hashFrame, cannon.x, cannon.y)) ?? null),
    );
  }
  // The tutorial and the campaign's training count for nothing but their own achievements
  // (docs/TUTORIAL.md §6, CAMPAIGN_TUTORIAL.md §6); a campaign level counts for the campaign's and
  // those of both modes, the detector knowing which (STEAM_ACHIEVEMENTS.md §4.2).
  if (
    achievementsOn() &&
    tutorial === null &&
    royale === null &&
    matchCounts(params, session.humanPlayer, exits.demo === true)
  ) {
    const joinedLate = session.state.tick > 0;
    const watch = await matchAchievements(session.humanPlayer, session.botLevels ?? setup.seats);
    if (watch !== null) {
      if (joinedLate) watch.rejoined(session.state);
      session.watchSteps?.(
        (state, events) => watch.step(state, events),
        (state) => watch.rejoined(state),
      );
    }
  }
  // A battle royale's own (STEAM_ACHIEVEMENTS §4.4): every board the page plays, and the standings.
  if (
    achievementsOn() &&
    royale !== null &&
    matchCounts(params, session.humanPlayer, exits.demo === true)
  ) {
    const watch = await royaleAchievements();
    if (watch !== null) royale.watch(watch);
  }
  // Over the board until its first frame (PLAN 11.18 Y1): building both looks' sprites
  // takes about a second as a match opens, and more with every look added, which read as
  // the page freezing. Painted before that work starts, so it is on screen through it.
  // The looks as chosen, a new style at every banner for one that is random (PLAN 11.23);
  // the pause menu may change them. Drawn before the board, for the title over it.
  let lookChoices = setup.styles;
  let rotation = new LookRotation(lookChoices);
  const opening = rotation.opening();
  // Over the game's sea, the title in the look the match opens in (PLAN §11 item 10, GL2):
  // black with a line of words had been the barest screen in the game.
  app!.innerHTML =
    `<canvas id="stage"></canvas><div id="hud"></div><div id="banner"></div>` +
    `<div id="preparing" class="preparing"><span class="title-split"></span><p>${t('menu.preparing')}</p><span class="blocks"><i></i><i></i><i></i></span></div>`;
  const preparingTitle = document.querySelector<HTMLElement>('#preparing .title-split');
  if (preparingTitle !== null)
    // Whole, in the build look the match opens in: at rest, two looks would be cut through the
    // middle, which the menu's glide never shows.
    new SplitTitle(preparingTitle, defaultConfigBundle.art).still({
      build: opening.build,
      combat: opening.build,
    });
  const canvas = document.querySelector<HTMLCanvasElement>('#stage');
  const hudRoot = document.querySelector<HTMLElement>('#hud');
  const bannerRoot = document.querySelector<HTMLElement>('#banner');
  const preparing = document.querySelector<HTMLElement>('#preparing');
  if (!canvas || !hudRoot || !bannerRoot) throw new Error('missing stage');
  const stageCanvas: HTMLCanvasElement = canvas;
  await shownOnScreen();

  const scene = new Scene();
  if (perf.enabled) Object.assign(globalThis, { bollfortScene: scene });
  // Colours for this match: families by team in a team match, distinct otherwise. The
  // HUD takes the shared ramps, and each look its own style's restyling of them.
  const art = defaultConfigBundle.art;
  /**
   * Whose colours the looks are made in: the board's players, and the slots the table chose. A
   * battle royale's change with every board, the person's always the first (`boardPalette`).
   */
  let palette: BoardPalette =
    royale === null ? { state: session.state, colours: setup.colours } : royale.palette();
  const usePalette = (): void => {
    useMatchPalette(matchPalette(art, palette.state, palette.colours));
    useMatchShapes(matchShapes(art, palette.state, palette.colours));
  };
  usePalette();
  const lookFor = async (style: ArtStyle, colours: BoardPalette = palette): Promise<SceneLook> => {
    const own = styleArt(art, style);
    return {
      theme: await createTheme(style, setup.seed),
      art: { ...own, players: matchPalette(own, colours.state, colours.colours) },
    };
  };
  // One theme when both looks are the same style, so the wipe has nothing to change.
  const looksFor = async (
    chosen: Record<Look, ArtStyle>,
    colours: BoardPalette = palette,
  ): Promise<Record<Look, SceneLook>> => {
    const build = await lookFor(chosen.build, colours);
    return {
      build,
      combat: chosen.combat === chosen.build ? build : await lookFor(chosen.combat, colours),
    };
  };
  await scene.init(canvas, await looksFor(opening), art);
  /**
   * A battle royale's looks for the round (the users' test, 2026-12-07): the combat look "Fire!"
   * brings and the build look the "Rebuild" after it does, chosen as a versus match's are — at
   * each resolution, the first round's as the game opens — but made with the boards they come on
   * (`lookStyles`), since a look made for one board is thrown away as the next is swapped in.
   */
  let plan: Record<Look, ArtStyle> = {
    build: rotation.isRandom('build') ? rotation.next('build', opening.combat) : opening.build,
    combat: opening.combat,
  };
  // The build look the first "Rebuild" brings, made now behind "Preparing the board", since
  // the first round has no resolution before it to make it in.
  if (royale === null && rotation.isRandom('build')) {
    await scene.prepare('build', await lookFor(plan.build), false);
  }
  /**
   * The next round's random looks, made a step a frame after a resolution, where nothing is
   * playable and no shot flies (PLAN 11.23): the combat look "Fire!" will bring, then the
   * build look the "Rebuild" after it will. Each goes on screen once its old one is out
   * of sight (`Scene.prepare`).
   */
  let lookRuns = 0;
  const prepareNextLooks = async (): Promise<void> => {
    if (session.state.phase === 'game_over') return;
    // A newer round's preparation ends this one: one still making its combat look when the
    // next began went on to draw a build look, and threw it away unshown (ARCHIVE 13e).
    const run = ++lookRuns;
    const turn = rotation;
    let combat = scene.styles.combat;
    if (turn.isRandom('combat')) {
      combat = turn.next('combat', scene.styles.build);
      await scene.prepare('combat', await lookFor(combat));
    }
    if (turn.isRandom('build') && turn === rotation && run === lookRuns) {
      await scene.prepare('build', await lookFor(turn.next('build', combat)));
    }
  };

  /** A battle royale's next round's looks chosen, as `prepareNextLooks` chooses them. */
  const planNextLooks = (): void => {
    const combat = rotation.isRandom('combat')
      ? rotation.next('combat', scene.styles.build)
      : scene.styles.combat;
    const build = rotation.isRandom('build') ? rotation.next('build', combat) : scene.styles.build;
    plan = { build, combat };
  };
  /**
   * The looks a battle royale's next board comes with: on a battlefield the build look shown
   * until "Fire!" and the combat look it brings; home, the battle's combat look shown until
   * "Rebuild" and the build look it brings.
   */
  const lookStyles = (kind: 'home' | 'battlefield'): Record<Look, ArtStyle> =>
    kind === 'battlefield'
      ? { build: scene.styles.build, combat: plan.combat }
      : { build: plan.build, combat: scene.styles.combat };
  /**
   * The style a look has as it next comes on screen, which its music is chosen by as the pause
   * before it begins: on a battle royale's board, the look the next board brings is the plan's,
   * not the one this board holds.
   */
  const styleComing = (look: Look): ArtStyle => {
    if (royale === null) return scene.styles[look];
    const native: Look = royale.kind === 'home' ? 'build' : 'combat';
    return look === native ? scene.styles[look] : plan[look];
  };
  /** A board's looks by its players and their styles: looks made for other styles never fit. */
  const lookKey = (board: string, styles: Record<Look, ArtStyle>): string =>
    `${board}|${styles.build}/${styles.combat}`;

  const hud = new Hud(hudRoot, bannerRoot);
  const campaignCallouts = new CampaignCallouts();
  // The menu's sea stops drifting under the match's canvas (style.css, `#backdrop`).
  document.body.classList.add('in-match');
  // A battle royale's boards change with every battle, and their team letters with them: the bar
  // keeps a duo's pair together, unlettered (style.css, BATTLE_ROYALE §8.4).
  if (royale !== null) document.body.classList.add('royale');
  // What the end of the match summarises, kept from the events as they come.
  const matchLog = session.matchLog ?? new MatchLog();
  hud.endScreen.useLog(matchLog);
  // The styles' own tracks, by the look each style draws as it comes on screen: a random
  // look is in place before the intermission that brings it, whose start chooses its music.
  const sounds = audioManifest;
  const demo = exits.demo === true;
  // Within a match a style's track picks up where it was left as its look comes back; a new
  // match starts every one from the top (the user's, 2026-11-17).
  audio.restartStyleTracks();
  const matchAudio = demo
    ? null
    : new MatchAudio(
        audio,
        session.humanPlayer,
        {
          rules: {
            // The player's choice in Options or the pause menu, read at every look's start, so a
            // change mid-match decides the next track and leaves the one playing alone (2026-10-27).
            get on() {
              return styleMusicOn();
            },
            hasTrack: (style) => sounds.styleMusic[style] !== undefined,
          },
          styleOf: (look) => styleComing(look),
        },
        // The board is seen whole, so a column's place across it is its place on screen.
        { width: session.state.width, spread: sounds.panWidth },
      );
  if (tutorial !== null) {
    // Its own end, and no clocks: it holds them (docs/TUTORIAL.md §5).
    hud.endScreen.disable();
    hideClocks(true);
    document.body.classList.add('tutorial');
    // The phase's music at once: the tutorial opens inside the cannon phase, with no change of
    // phase to start it, and the menu's music played on under its first cards.
    const opening = session.state;
    matchAudio?.handle([
      {
        kind: 'phase_changed',
        tick: opening.tick,
        phase: opening.phase,
        round: opening.round,
        phaseEndTick: opening.phaseEndTick,
        pendingPhase: opening.pendingPhase,
      },
    ]);
  }
  if (royale !== null) {
    // The music of the phase the board is in, or is about to begin, at once: a battle royale's
    // own boards open in a pause that names no phase, where a versus match's names castle
    // selection, so the music waited for castle selection itself, under the menu's or none
    // through "Choose your castle" (the users' test, 2026-12-07). A board joined mid-game plays
    // its phase's.
    const opening = session.state;
    const pendingPhase =
      opening.phase === 'intermission' && opening.pendingPhase === null && opening.round === 0
        ? 'castle_select'
        : opening.pendingPhase;
    matchAudio?.handle([
      {
        kind: 'phase_changed',
        tick: opening.tick,
        phase: opening.phase,
        round: opening.round,
        phaseEndTick: opening.phaseEndTick,
        pendingPhase,
      },
    ]);
  }
  if (demo) {
    hud.endScreen.disable();
    // No score bar: a screensaver, not a game whose scores are kept (the user's, 2026-10-29).
    document.body.classList.add('demo');
  }

  /**
   * Middle of each player's island, for the banners that sit over them.
   *
   * The island, not the territory: by the time a "life lost" banner shows, the wipe has
   * already taken the territory away, so there would be nothing to anchor to. Islands
   * never move, so this is measured once.
   */
  const islandCentre = new Map<number, { x: number; y: number }>();
  /** Either Bertha's shots in the air, by id, with the tiles each clears, for its blast. */
  const heavyShots = new Map<number, readonly (readonly [number, number])[]>();
  const measureIslands = (): void => {
    islandCentre.clear();
    const sums = new Map<number, { x: number; y: number; n: number }>();
    const board = session.state;
    for (let i = 0; i < board.islandId.length; i++) {
      const island = board.islandId[i] as number;
      if (island === 0) continue;
      const x = i % board.width;
      const entry = sums.get(island) ?? { x: 0, y: 0, n: 0 };
      entry.x += x;
      entry.y += (i - x) / board.width;
      entry.n++;
      sums.set(island, entry);
    }
    for (const player of board.players) {
      const sum = sums.get(player.islandId);
      if (sum !== undefined) islandCentre.set(player.id, { x: sum.x / sum.n, y: sum.y / sum.n });
    }
  };
  measureIslands();

  /** Lives lost, and the tick each announcement stops being news. */
  const livesLost = new Map<number, LifeLost>();
  const gained = new Map<number, PointsGained>();
  /** What the board points out to a player building; see `hints.ts`. */
  let hints: BuildHints = { unsealed: [], cornerGaps: [] };
  /** Where this player's wall leaked as their last round was lost, and until when it shows. */
  let leak: { cells: readonly Cell[]; untilTick: number } | null = null;

  // A top corner of each island, for its team's name; terrain never changes. Not the top
  // middle, where the big timer sits on the islands in the middle column, and of the two
  // corners the one farther from the timer: the larger tags met it at the map's centre.
  const islandTops = new Map<number, { x: number; y: number }>();
  /** Where each island's battle royale banner hangs on this board, in tiles (`drawRoyaleTags`). */
  const tagSpots = new Map<number, { x: number; y: number }>();
  const timerAt = timerSpot(session.state);
  // Not a campaign's team, one island for all of it, where every tag would fall on one corner.
  if (isTeamMatch(session.state) && session.state.campaign === null) {
    const { width, islandId } = session.state;
    for (const player of session.state.players) {
      let top = Number.POSITIVE_INFINITY;
      let left = Number.POSITIVE_INFINITY;
      let right = -1;
      for (let i = 0; i < islandId.length; i++) {
        if (islandId[i] !== player.islandId) continue;
        const x = i % width;
        top = Math.min(top, (i - x) / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      if (right < 0) continue;
      const corners = [left + 3, right - 3];
      const x =
        timerAt === null
          ? corners[0]!
          : corners.reduce((a, b) =>
              Math.hypot(b - timerAt.x, top - timerAt.y) >
              Math.hypot(a - timerAt.x, top - timerAt.y)
                ? b
                : a,
            );
      islandTops.set(player.id, { x, y: top });
    }
  }

  /**
   * In a campaign, where every player stands on the one island, each player's banners sit over
   * their main castle, the last they held where they are choosing again (CAMPAIGN §6.1).
   */
  const castleSpot = new Map<number, { x: number; y: number }>();
  const bannerSpot = (player: number): { x: number; y: number } | undefined => {
    const state = session.state;
    if (state.campaign === null) return islandCentre.get(player);
    const id = state.players[player]?.startingCastleId ?? null;
    const castle = id === null ? undefined : state.castles.find((c) => c.id === id);
    if (castle !== undefined) {
      castleSpot.set(player, { x: castle.x + castle.w / 2, y: castle.y + castle.h / 2 });
    }
    return castleSpot.get(player) ?? islandCentre.get(player);
  };

  function drawIslandBanners(): void {
    // A battle royale's duos have no versus team tags: a board's team letters change with every
    // battle; the royale's own banners name each island's player (`royaleTags.ts`).
    hud.labels.showTeamTags(
      [...(royale === null ? islandTops : [])].map(([player, at]) => ({
        player,
        text: teamName(session.state, session.state.players[player]?.team ?? 0),
        colour: playerCssColour(player),
        ...scene.screenAt(at.x, at.y - 0.3),
      })),
    );
    const banners: IslandBanner[] = [];
    for (const banner of bannersFor(
      session.state,
      livesLost,
      gained,
      tutorial?.bannersAtEnd() ?? false,
    )) {
      const centre = bannerSpot(banner.player);
      if (centre === undefined) continue;
      banners.push({
        ...banner,
        holdMs: pointsHoldMs(session.state.ruleset),
        colour: playerCssColour(banner.player),
        ...scene.screenAt(centre.x, centre.y),
      });
    }
    hud.labels.showIslandBanners(banners);
  }
  const controls = new Controls(
    canvas,
    scene,
    session.state,
    session.humanPlayer,
    (action) => {
      session.submit(action);
    },
    // Rotating and a refused placement are the two things the player does that the
    // simulation never hears about, so they are cued here rather than from an event.
    (cue) => audio.play(cue),
  );
  if (tutorial !== null) controls.allows = (action) => tutorial.allows(action);
  // Nobody at the keyboard in a watched match, so there is nothing to listen for.
  if (session.humanPlayer >= 0) controls.attach();
  // A controller steers the same controls (STEAM.md §8), from the player's island's centre.
  const padFor = (): PadMatch | null =>
    session.humanPlayer >= 0 && !demo
      ? new PadMatch(
          session.state,
          session.humanPlayer,
          islandCentre.get(session.humanPlayer) ?? {
            x: session.state.width / 2,
            y: session.state.height / 2,
          },
          controls,
          defaultArtConfig.gamepad,
          () => CURSOR_SPEEDS[storedCursorSpeed()],
        )
      : null;
  let padMatch = padFor();

  // The person's seat played by a bot and shown as a person plays it, for the store's
  // screenshots and trailer (`autopilot.ts`, dev only).
  const autopilotFor = (): Autopilot | null =>
    params.get('autopilot') === '1' && session.humanPlayer >= 0
      ? new Autopilot(session.state, session.humanPlayer, controls, (action) =>
          session.submit(action),
        )
      : null;
  let autopilot = autopilotFor();

  /** The board as drawn: swept and crumbling walls, the held enclosure, floods and drains. */
  let board = new BoardEffects(scene, session);

  // A demo has no bar, its board the whole window (the user's, 2026-10-29).
  // Nor has store art (`storeArt.ts`), the board the whole picture.
  // The tutorial's card above the board, never over it.
  const barPx =
    demo || storeArtMode(params) !== null
      ? 0
      : HUD_BAR_PX + (tutorial === null ? 0 : TUTORIAL_CARD_PX);
  /**
   * The screen the island zoom fits the island into: below the bar, above the corner's row of
   * buttons, a little in from the edges — so nothing of the island is under the HUD.
   */
  let zoomFrame: Rect = { x: 0, y: 0, w: 1, h: 1 };
  /** A battle royale's board shown, by its players, whose terrain may have been drawn ahead. */
  let terrainBoard: string | null = null;
  const fit = (): void => {
    scene.resize(session.state, globalThis.innerWidth, globalThis.innerHeight, barPx);
    const pad = 8;
    const corner = document.querySelector('#corner')?.getBoundingClientRect();
    const bottom = corner !== undefined && corner.height > 0 ? corner.top : globalThis.innerHeight;
    zoomFrame = {
      x: pad,
      y: barPx + pad,
      w: Math.max(1, globalThis.innerWidth - 2 * pad),
      h: Math.max(1, bottom - pad - (barPx + pad)),
    };
    scene.drawTerrain(session.state, terrainBoard ?? undefined);
    board.drawFloodedTerritory(performance.now());
    board.drawBoard();
  };
  fit();
  globalThis.addEventListener('resize', fit);
  // A Graphics level chosen in the pause menu is the window resized at its resolution; the
  // bloom follows by itself (`render/bloom.ts`).
  const stopGraphics = onGraphics(fit);

  // No hidden keys: the end screen has a button back to the menu, and sound its switch in
  // the corner. R once did the first and M the second, unannounced, at the user's request
  // removed — a stray key press should not do something nobody was told about.
  const leaveMatch = (): void => {
    audio.play('select');
    session.leave();
    cleanup();
    // Over, the match is recorded wherever it belongs; before that, a tournament's is not.
    if (session.finished) (exits.back ?? showMenu)();
    else (exits.leave ?? showMenu)();
  };
  hud.endScreen.onLeave(leaveMatch);
  const next = exits.next;
  const nextLabel = (): TextKey | undefined =>
    next === undefined ? undefined : typeof next.label === 'function' ? next.label() : next.label;
  if (next !== undefined) {
    hud.endScreen.useRematch('mine', nextLabel());
    hud.endScreen.onRematch(() => {
      audio.play('select');
      // The connection is kept: a tournament's room plays its next match on it.
      cleanup();
      next.go();
    });
  } else {
    // Locally the table opens at once; online the host asks, and the room's answer brings
    // every page back to the lobby, this one included.
    hud.endScreen.useRematch(session.rematch, exits.waitLabel);
    hud.endScreen.onRematch(() => {
      audio.play('select');
      if (session.network() === null) cleanup();
      session.requestRematch();
    });
  }
  let finishedSeen = false;
  // None yet, so the first frame reports the round the match opens on.
  let roundSeen = -1;

  // Esc, or the button beside the Sound switch, opens the match's menu: the settings, and a way
  // out (PLAN 11.18 Y2). Where the match may be paused — here, or a room's switch on, or one
  // person at its table — it pauses for everyone and anyone resumes; elsewhere the match goes on
  // behind it (the user's, 2026-12-04).
  const pause = demo
    ? null
    : new PauseControls({
        toggle: (paused) => session.setPaused(paused),
        canPause: () => session.canPause?.() ?? true,
        leave: leaveMatch,
        ...(exits.leaveConfirm === undefined ? {} : { leaveConfirm: exits.leaveConfirm }),
        volumes: audio,
        click: () => audio.play('select'),
        // Invite back, for the Steam host, a button for each player away (S3.6).
        ...(session.inviteBack === undefined
          ? {}
          : {
              invitable: () => session.invitable?.() ?? [],
              inviteBack: (id: string) => session.inviteBack?.(id),
            }),
        // How to play over the pause menu, at the section of the phase being played.
        howToPlay: () =>
          openHowToPlay(undefined, () => audio.play('select'), howToSectionFor(session.state)),
        // The gallery over the pause menu, the looks as chosen; a change is drawn at once and
        // saved as the menu's choice. Random starts a rotation of its own, from the next
        // resolution on.
        looks: () =>
          openLookGallery({
            choices: { ...lookChoices },
            active: 'build',
            click: () => audio.play('select'),
            preview: (style, choices) =>
              openStyleShowcase({
                style,
                choices,
                music: audio,
                click: () => audio.play('select'),
              }),
            onChange: () => undefined,
            onClose: (chosen) => {
              if (chosen.build === lookChoices.build && chosen.combat === lookChoices.combat)
                return;
              lookChoices = chosen;
              rotation = new LookRotation(chosen);
              saveStyles(chosen);
              const now = rotation.opening();
              // A battle royale's boards to come in these looks until the next resolution.
              plan = { ...now };
              void looksFor(now)
                .then((looks) => scene.replaceLooks(looks))
                .then(() => matchAudio?.restyled());
            },
          }),
      });
  // A local match pauses as its window loses focus, so a player called away comes back to
  // the pause menu rather than into play (`pausesOnBlur`).
  const onBlur = (): void => {
    if (demo) {
      session.setPaused(true);
      return;
    }
    const paused = pausesOnBlur({
      online: session.network() !== null,
      humanPlayer: session.humanPlayer,
      pausedBy: session.pausedBy,
      over: session.state.phase === 'game_over',
    });
    if (paused) session.setPaused(true);
  };
  globalThis.addEventListener('blur', onBlur);
  // A demo goes on as the window comes back; a played match waits in its pause menu.
  const onFocus = (): void => {
    if (demo) session.setPaused(false);
  };
  globalThis.addEventListener('focus', onFocus);
  // Beside Pause, online only: the connection, where a player will see it.
  const badge = session.network() === null ? null : new NetworkBadge();
  // Over the board while that connection is down, and the way out once it is lost.
  const notice = session.network() === null ? null : new ConnectionNotice(leaveMatch);
  // Out, and watching, with the way back to the menu (PLAN 11.18 Y3).
  const watching = new WatchingStrip(leaveMatch);
  // A battle royale's standings, and its own end in place of a match's summary (§6.3).
  // Out with the game going on, the strip to watch others by (§8), each change of whom heard.
  const royaleHud =
    royale === null
      ? null
      : new RoyaleHud(
          leaveMatch,
          (player) => {
            audio.play('select');
            royale.follow(player);
          },
          () => {
            audio.play('select');
            royale.watchNow();
          },
        );
  // The standings between build and cannon phase, and the wait for them (BATTLE_ROYALE §9).
  const royaleBoard =
    royale === null ? null : new RoyaleLeaderboard(defaultConfigBundle.art.royaleStandings);
  /** The board held as a picture over a battle royale's heavy moments (BR7, `freezeFrame.ts`). */
  const freeze = royale === null ? null : new FreezeFrame(stageCanvas);
  // Its own results in place of a match's summary, over the winners' celebration or at once (§12).
  if (royale !== null) hud.endScreen.useRoyale(() => royale.results());

  let frame = 0;
  let cleaned = false;
  // Once only: a campaign room's Continue takes the match down, then the room's answer, bringing
  // every page back to its lobby, asks it again (`endMatch`), and Pixi throws on a second destroy.
  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    cancelAnimationFrame(frame);
    controls.detach();
    zoomButton.destroy();
    pause?.destroy();
    globalThis.removeEventListener('blur', onBlur);
    globalThis.removeEventListener('focus', onFocus);
    badge?.destroy();
    notice?.destroy();
    perf.detach();
    watching.destroy();
    royaleHud?.destroy();
    royaleBoard?.destroy();
    freeze?.destroy();
    if (royale !== null) {
      useHashFrame(null);
      carryGunAims(null);
    }
    hud.useSkin(null);
    hideClocks(false);
    document.body.classList.remove('in-match', 'demo', 'tutorial', 'royale');
    globalThis.removeEventListener('resize', fit);
    stopGraphics();
    scene.destroy();
    session.dispose?.();
    showTitle(null);
    guardLeaving(false);
  };

  /** The intermission whose banner is showing, by the tick it ends on. */
  let announcedAt: number | null = null;
  /** Set by a resolution, so the announcement after it carries the standings. */
  let resolvedSinceAnnounce = false;

  /**
   * The announcement, and what it does to the board as it crosses: the look beneath
   * changes at its line, and swept walls go as it reaches them. Every frame, from the
   * simulation clock, so the two can never part company.
   */
  /**
   * Store art's change of look held still (`storeArtSplit`): the build look readied out of
   * sight for a second, as the pause before a banner readies it, then shown above the line.
   */
  const storeSplit = storeArtSplit(params);
  let splitPrimedFrames = 0;
  function holdStoreSplit(): void {
    // In every phase, once primed: as combat ended, the line had gone and the board snapped
    // back to one look under the title (the user, 2026-11-04).
    if (storeSplit === null) return;
    if (splitPrimedFrames < 60) {
      splitPrimedFrames++;
      scene.prime('build');
      return;
    }
    scene.showLooks({ from: 'combat', to: 'build', lineY: globalThis.innerHeight * storeSplit });
  }

  function drawTransition(): void {
    const state = session.state;
    // A battle royale's board brings no banner for a phase that does not begin on it (BR7): the
    // own board's "Fire!" — the battle is on the battlefield, after the preparation pause — and the
    // battlefield's "Rebuild", begun on the own board. Each crossed early, under the close camera,
    // and was cut off by the swap; the board the phase begins on brings it, and its look.
    const elsewhere =
      royale !== null &&
      state.phase === 'intermission' &&
      ((royale.kind === 'home' && state.pendingPhase === 'combat') ||
        (royale.kind === 'battlefield' && state.pendingPhase === 'build'));
    const progress = elsewhere ? null : bannerProgress(state, session.tickFraction);
    const { before, after } = looksAround(state);
    let lineY: number | null = null;
    if (progress === null) {
      hud.clearAnnouncement();
      announcedAt = null;
    } else {
      if (announcedAt !== state.phaseEndTick) {
        announcedAt = state.phaseEndTick;
        // "Rebuild": the barrage is over, and what it took drains away as the banner
        // reveals the board — at once in the build look, or as building begins when one
        // style draws both looks and holds the old board until then.
        if (state.pendingPhase === 'build') board.startRebuild();
        // After a continue the cannon phase opens with a castle to choose, and the
        // announcement should say so rather than tell them to place guns they cannot.
        const human = state.players[session.humanPlayer];
        const choosing =
          state.pendingPhase === 'cannon_place' && human !== undefined && owesCastleChoice(human);
        const brought = state.pendingPhase ?? 'combat';
        hud.announce(
          choosing ? 'castle_select' : brought,
          announcementLines(state),
          // Drawn in the look it brings, since it is where the look changes.
          scene.styles[after],
          choosing ? null : announcementTitle(state),
          // The standings after a resolution, counted up from the round before's.
          resolvedSinceAnnounce ? ranking(state, matchLog.scores.at(-2)?.byPlayer ?? null) : [],
          // The Anime style's episode card: the episode, and your hero's face for the moment.
          scene.styles[after] === 'anime'
            ? heroCard(state, session.humanPlayer, brought, choosing)
            : '',
        );
        resolvedSinceAnnounce = false;
      }
      lineY = hud.placeAnnouncement(progress);
    }
    // In the pause before a banner that brings the other look — the last shots landed, the
    // board still — that look is readied out of sight, so the line reveals it at no cost.
    if (progress === null && before !== after && !inFlight(state)) scene.prime(after);
    // So too the person's cannon icon, in the pause before the cannon phase, which it is
    // rendered for once a look (`Scene.cannonIcon`).
    if (
      progress === null &&
      state.pendingPhase === 'cannon_place' &&
      session.humanPlayer >= 0 &&
      defaultConfigBundle.art.cannonIcons === 'style'
    ) {
      scene.cannonIcon(session.humanPlayer, placeIconPx(), after);
    }
    hud.useSkin(scene.styles[lineY === null ? before : after]);
    scene.showLooks(
      lineY === null
        ? { from: before, to: before, lineY: null }
        : { from: before, to: after, lineY },
    );
    // Swept walls go as the line passes them, and lost ground drains as it reaches it.
    board.underBanner(lineY);
  }

  /** Open water near the middle, for the big timer. Terrain is fixed, so asked once. */
  let bigTimerAt = timerSpot(session.state);
  const TIMED: readonly Phase[] = ['castle_select', 'cannon_place', 'build', 'combat'];

  /** The big timer, and the ready count beside the aiming cursor. */
  function drawCounters(ghost: Ghost): void {
    const state = session.state;
    if (bigTimerAt !== null && TIMED.includes(state.phase) && showsClock(state)) {
      const centre = scene.screenAt(bigTimerAt.x - 0.5, bigTimerAt.y - 0.5);
      const edge = scene.screenAt(bigTimerAt.x - 0.5 + bigTimerAt.size, bigTimerAt.y - 0.5);
      const seconds = Math.max(
        0,
        Math.ceil((state.phaseEndTick - state.tick) / state.ruleset.tickRateHz),
      );
      let at = { ...centre, sizePx: edge.x - centre.x };
      // Zoomed in, its spot in the open water is off screen or under the island: it goes into
      // the sea beside the island at the size the whole map gives it, where there is room.
      const side =
        zoomedBy > 0 && ownRect !== null
          ? timerBeside(ownRect, zoomFrame, bigTimerAt.size * scene.tilePx())
          : null;
      if (side !== null) {
        const size = bigTimerAt.size * scene.tilePx();
        at = {
          x: at.x + (side.x - at.x) * zoomedBy,
          y: at.y + (side.y - at.y) * zoomedBy,
          sizePx: at.sizePx + (size - at.sizePx) * zoomedBy,
        };
      }
      hud.labels.showBigTimer(at, seconds);
    } else {
      hud.labels.showBigTimer(null, 0);
    }
    // Beside the cursor, what decides the next click: the guns ready, as a number, when
    // aiming; when placing them, a row of icons — a number there was read as the guns ready
    // (play-testing, 2026-10-16) — with the right button's hint while it would switch.
    const human = session.humanPlayer;
    const mode = inputMode(state, human);
    const aiming = mode === 'fire' || mode === 'aim';
    hud.labels.showReadyCount(
      ghost.tile !== null && aiming ? scene.screenAt(ghost.tile.x + 1.4, ghost.tile.y - 1.1) : null,
      aiming ? readyCannons(state, human) : 0,
    );
    const special = state.players[human]?.special ?? null;
    // The controller's button where a pad is in use, the mouse's otherwise (STEAM.md §8).
    const turnButton = padText((marks) => marks.turn);
    if (ghost.tile !== null && mode === 'piece' && tutorial?.turnHint() === true) {
      const right = Math.max(...ghost.cells.map(([x]) => x)) + 1;
      hud.labels.showPlaceIcons(
        scene.screenAt(ghost.tile.x + right + 0.3, ghost.tile.y),
        '',
        turnHintHtml(playerCssColour(human), turnButton, !wheelZooms()),
      );
      return;
    }
    if (ghost.tile === null || mode !== 'cannon') {
      hud.labels.showPlaceIcons(null, '', null);
      return;
    }
    const colour = playerCssColour(human);
    const tower =
      special !== null && controls.placingTower
        ? { kind: variantKind(special), cost: variantCost(special) }
        : null;
    // The style's own gun, the testers' choice, or the generic one for every style, kept to
    // switch back to (`art.cannonIcons`).
    const cannon =
      defaultConfigBundle.art.cannonIcons === 'style'
        ? cannonImg(scene.cannonIcon(human, placeIconPx()))
        : null;
    const icons = placeIconsHtml(placeableCannons(state, human), tower, colour, cannon);
    const hint =
      special !== null && maySwitchTower(state, human)
        ? switchHintHtml(variantKind(special), tower === null, colour, cannon, turnButton)
        : null;
    const misses = controls.cannonMisses();
    const meter = misses === null ? null : skipMeterHtml(misses.count, misses.limit);
    const w = ghost.footprint?.w ?? 2;
    hud.labels.showPlaceIcons(
      scene.screenAt(ghost.tile.x + w + 0.3, ghost.tile.y),
      icons,
      hint,
      meter,
    );
  }

  // The flourishes (PLAN §11 item 15, `render/flourishes.ts`): each asked for only while
  // `flourishes()` allows, none at Graphics Low or under Reduced motion.
  const flourishTune = defaultConfigBundle.art.effects.flourishes;
  /** Players whose points were banked in this batch of events, flown once the ground is counted. */
  const sparksDue: number[] = [];
  /** The round whose guns have flown to the cursor's icons, so they fly once a cannon phase. */
  let gunsFlownRound = -1;

  /** A point in the page's pixels as the canvas's, which the stage is drawn in. */
  function toCanvas(page: { x: number; y: number } | null): { x: number; y: number } | null {
    if (page === null) return null;
    const rect = stageCanvas.getBoundingClientRect();
    return { x: page.x - rect.left, y: page.y - rect.top };
  }

  /** The roster's entry a player's points go into: their team's in a team match. */
  function scoreKey(player: number): string {
    const p = session.state.players[player];
    return isTeamMatch(session.state) && p !== undefined ? `t${p.team}` : `p${player}`;
  }

  /** A player's banked points flying from their ground into their score, as it counts up. */
  function flyPoints(player: number): void {
    const { width } = session.state;
    const territory = board.live.territory;
    const theirs: number[] = [];
    for (let i = 0; i < territory.length; i++) if (territory[i] === player + 1) theirs.push(i);
    const from: { x: number; y: number }[] = [];
    for (let k = 0; k < Math.min(flourishTune.pointSparks, theirs.length); k++) {
      const i = theirs[Math.floor(Math.random() * theirs.length)] as number;
      const x = i % width;
      from.push(scene.screenAt(x, (i - x) / width));
    }
    const centre = islandCentre.get(player);
    if (from.length === 0 && centre !== undefined) from.push(scene.screenAt(centre.x, centre.y));
    const key = scoreKey(player);
    scene.flourishes.sparks(
      from,
      () => toCanvas(hud.scoreSpot(key)),
      playerLightTint(player),
      flourishTune.pointSparks,
      defaultConfigBundle.art.effects.tallyMs * 0.6,
      () => hud.pulseScore(key),
    );
  }

  /**
   * The person's guns for this cannon phase flying from their sealed castles into the icons by
   * the cursor, once the icons first show.
   */
  function flyGuns(): void {
    const state = session.state;
    const human = session.humanPlayer;
    if (state.phase !== 'cannon_place' || gunsFlownRound === state.round || human < 0) return;
    const target = hud.labels.placeIconsSpot();
    if (target === null) return;
    gunsFlownRound = state.round;
    const n = Math.min(placeableCannons(state, human), 6);
    const island = state.players[human]?.islandId;
    const from = state.castles
      .filter((c) => c.islandId === island && board.live.castleEnclosed[c.id] === true)
      .map((c) => scene.screenAt(c.x + c.w / 2 - 0.5, c.y + c.h / 2 - 0.5));
    if (n <= 0 || from.length === 0) return;
    const px = placeIconPx();
    scene.flourishes.guns(
      from,
      () => toCanvas(hud.labels.placeIconsSpot()),
      scene.cannonTexture(human, px),
      px,
      n,
      () => hud.labels.pulsePlaceIcons(),
    );
  }

  /** A ring breaking out from each of the person's castles just sealed while building. */
  function ringSealed(before: readonly boolean[], after: readonly boolean[]): void {
    const state = session.state;
    if (state.phase !== 'build') return;
    const human = session.humanPlayer;
    const island = state.players[human]?.islandId;
    if (island === undefined) return;
    for (const c of state.castles) {
      if (c.islandId !== island || after[c.id] !== true || before[c.id] === true) continue;
      scene.flourishes.sealRing(c.x + c.w / 2, c.y + c.h / 2, playerLightTint(human));
    }
  }

  /**
   * A player out: their guns going up one after another as the style's own explosions, and
   * smoke rising from their castles; the island greys as before.
   */
  function goOut(player: number): void {
    const state = session.state;
    const { width, islandId } = state;
    const every = flourishTune.eliminationGunEveryMs;
    const guns = state.cannons.filter((c) => c.owner === player).slice(0, 12);
    guns.forEach((c, k) => {
      const debris: { x: number; y: number; owner: number }[] = [];
      for (let dy = 0; dy < c.h; dy++) {
        for (let dx = 0; dx < c.w; dx++) {
          const x = c.x + dx;
          const y = c.y + dy;
          debris.push({ x, y, owner: (islandId[y * width + x] as number) - 1 });
        }
      }
      scene.flourishes.later(k * every, () =>
        scene.noteImpact(Math.floor(c.x + c.w / 2), Math.floor(c.y + c.h / 2), debris),
      );
    });
    matchAudio?.gunsGoingUp(
      guns.map((c) => c.x + c.w / 2),
      every,
    );
    const island = state.players[player]?.islandId;
    for (const c of state.castles) {
      if (c.islandId !== island) continue;
      scene.flourishes.smokeColumn(c.x + c.w / 2, c.y + c.h / 2, flourishTune.eliminationSmokeMs);
    }
  }

  function applyEvents(events: readonly MatchEvent[]): void {
    matchLog.note(events, session.state);
    if (markEffects) markTowerEffects(events);
    let structuresChanged = false;
    let territoryChanged = false;
    for (const event of events) {
      // A campaign's callouts: ships approaching, troops landing, a frost ship sighted (CA9).
      const callout = campaignCallouts.note(event, session.state);
      if (callout !== null) hud.callout(t(callout));
      switch (event.kind) {
        case 'shot_impact': {
          const { width, islandId } = session.state;
          const debris = event.destroyed.map((i) => ({
            x: i % width,
            y: Math.floor(i / width),
            owner: (islandId[i] as number) - 1,
          }));
          scene.noteImpact(event.x, event.y, debris);
          const heavy = heavyShots.get(event.shotId);
          if (heavy !== undefined) {
            heavyShots.delete(event.shotId);
            scene.noteBlast(event.x, event.y, heavy);
          }
          // Only for your own wall: shots land all over the map, all the time.
          const human = session.humanPlayer;
          if (human >= 0 && !motionReduced() && debris.some((d) => d.owner === human)) {
            scene.shake();
          }
          if (event.destroyed.length > 0) structuresChanged = true;
          break;
        }
        case 'fleet_landed': {
          // A ship's shot lands as any shot does, in every look, without being one of the
          // players' (docs/CAMPAIGN.md §5.4); a wall it cleared is the person's team's.
          const { width } = session.state;
          const debris =
            event.destroyed === null
              ? []
              : [{ x: event.destroyed % width, y: Math.floor(event.destroyed / width), owner: 0 }];
          scene.noteImpact(event.x, event.y, debris);
          if (event.warded === true) scene.noteWarded(event.x, event.y);
          if (event.destroyed !== null) {
            structuresChanged = true;
            if (session.humanPlayer >= 0 && !motionReduced()) scene.shake();
          }
          break;
        }
        case 'ship_hit':
          scene.noteShipHit(event.shipId);
          break;
        case 'wall_smashed': {
          // A grunt's blow lands on the wall as a shot would, in every look.
          const { width } = session.state;
          const x = event.tile % width;
          const y = Math.floor(event.tile / width);
          scene.noteSmash(event.gruntId);
          scene.noteImpact(x, y, [{ x, y, owner: 0 }]);
          structuresChanged = true;
          break;
        }
        case 'grunt_killed':
          scene.noteGruntKilled(event.x, event.y);
          break;
        case 'castle_taken': {
          // A castle falling to the grunts goes up as the Biggest Bertha's blast, over the
          // castle's middle, in every look (CAMPAIGN §6.5).
          const { castle } = event;
          const radius = session.state.ruleset.specials.biggest?.[3]?.craterRadius ?? 2.5;
          const x = castle.x + Math.floor(castle.w / 2);
          const y = castle.y + Math.floor(castle.h / 2);
          scene.noteBlast(x, y, circleOffsets(radius));
          const tiles: { x: number; y: number; owner: number }[] = [];
          for (let oy = 0; oy < castle.h; oy++) {
            for (let ox = 0; ox < castle.w; ox++)
              tiles.push({ x: castle.x + ox, y: castle.y + oy, owner: 0 });
          }
          scene.noteImpact(x, y, tiles);
          if (session.humanPlayer >= 0 && !motionReduced()) scene.shake();
          structuresChanged = true;
          break;
        }
        case 'ship_sunk':
          scene.noteShipSunk(event.ship, event.x, event.y);
          break;
        case 'shot_fired':
          // A Lightning Tower's has struck already (`lightning_struck`), a Laser Tower's too
          // (`laser_fired`); nothing of either flies.
          if (strikesOnFiring(event.shot.kind)) break;
          scene.noteShot(event.shot, session.state);
          // Either Bertha's, for the blast its landing sets off over the tiles it clears.
          if (hasBlast(event.shot.kind)) {
            const { kind, cost } = event.shot;
            heavyShots.set(event.shot.id, craterTilesOf(session.state.ruleset, kind, cost));
          }
          break;
        case 'lightning_struck':
        case 'laser_fired': {
          const { width, islandId } = session.state;
          const debris = event.destroyed.map((i) => ({
            x: i % width,
            y: Math.floor(i / width),
            owner: (islandId[i] as number) - 1,
          }));
          if (event.kind === 'lightning_struck') {
            scene.noteLightning(event.fromX, event.fromY, event.path, event.owner);
          } else {
            scene.noteLaser(event.fromX, event.fromY, event.endX, event.endY, debris, event.owner);
          }
          for (const d of debris) scene.noteImpact(d.x, d.y, [d]);
          const human = session.humanPlayer;
          if (human >= 0 && !motionReduced() && debris.some((d) => d.owner === human)) {
            scene.shake();
          }
          if (debris.length > 0) structuresChanged = true;
          break;
        }
        case 'wave_ended': {
          // A Subwoofer's lane on the wall it cleared: its blast and debris, as a shot's. The
          // wave itself is drawn from the match, where its lanes are (`TowerMarks.drawWaves`).
          if (event.destroyed === null) break;
          const owner = (session.state.islandId[event.destroyed] as number) - 1;
          scene.noteImpact(event.x, event.y, [{ x: event.x, y: event.y, owner }]);
          scene.noteBlast(event.x, event.y, [[0, 0]]);
          const human = session.humanPlayer;
          if (human >= 0 && !motionReduced() && owner === human) scene.shake();
          structuresChanged = true;
          break;
        }
        case 'ghost_struck': {
          // A Haunted Tower's ghost striking: a flash over its tiles and the ghost rising from its
          // own, and every wall it took bursting as a shot's (SPECIAL_TOWERS §2.13).
          const { width } = session.state;
          const at = (i: number) => ({ x: i % width, y: Math.floor(i / width) });
          // A campaign's ghost strikes a ship or grunt near it, not its own tile: it rises there.
          const centre = at(
            session.state.campaign === null
              ? event.ghost.tile
              : (event.tiles[0] ?? event.ghost.tile),
          );
          scene.noteGhostStrike(centre.x, centre.y, event.tiles.map(at));
          const debris = event.destroyed.map((i) => ({
            ...at(i),
            owner: (session.state.islandId[i] as number) - 1,
          }));
          scene.noteImpact(centre.x, centre.y, debris);
          const human = session.humanPlayer;
          if (human >= 0 && !motionReduced() && debris.some((d) => d.owner === human)) {
            scene.shake();
          }
          if (event.destroyed.length > 0) structuresChanged = true;
          break;
        }
        case 'ring_burnt': {
          // A Ring of Fire's wall burnt as its fire reached it: a burst and debris, as a shot's.
          // The fire itself is drawn from the match, where the rings are (`TowerMarks.drawRings`).
          if (!event.destroyed) break;
          const { width } = session.state;
          const [x, y] = [event.tile % width, Math.floor(event.tile / width)];
          const owner = (session.state.islandId[event.tile] as number) - 1;
          scene.noteImpact(x, y, [{ x, y, owner }]);
          scene.noteBlast(x, y, [[0, 0]]);
          const human = session.humanPlayer;
          if (human >= 0 && !motionReduced() && owner === human) scene.shake();
          structuresChanged = true;
          break;
        }
        case 'ice_formed':
          // Ice age (docs/MUTATORS.md §5.1): each tile frosted over as a Frost Cannon's would be.
          for (const tile of event.tiles) {
            scene.noteFrost(tile % session.state.width, Math.floor(tile / session.state.width));
          }
          break;
        case 'tile_frozen':
          scene.noteFrost(
            event.tile % session.state.width,
            Math.floor(event.tile / session.state.width),
          );
          break;
        case 'walls_repaired':
          scene.noteRepair(event.tiles, session.state.width, event.player);
          structuresChanged = true;
          break;
        case 'piece_placed': {
          // Whose island it went on, which is not always the placer's in a team match.
          const { width, owner } = session.state;
          const cells = event.cells.map((i) => ({ x: i % width, y: Math.floor(i / width) }));
          const first = event.cells[0];
          if (first !== undefined) scene.noteLanding(cells, (owner[first] as number) - 1);
          // The tutorial's next piece as dealt, so its caption's turns count from there
          // (docs/TUTORIAL.md §4); a match keeps the turn from piece to piece.
          if (tutorial !== null && event.player === session.humanPlayer) controls.resetRotation();
          structuresChanged = true;
          territoryChanged = true;
          break;
        }
        case 'castle_selected':
          board.noteChoice(event.castleId, event.player);
          structuresChanged = true;
          territoryChanged = true;
          break;
        case 'cannon_placed': {
          // A ring still being laid on that island is laid whole first: no gun inside half a wall.
          board.finishRings(
            new Set([session.state.islandId[event.y * session.state.width + event.x] as number]),
          );
          territoryChanged = true;
          // Set down as a piece is: it settles, throws up the style's dust or sparks, and
          // knocks flat whatever stood under it.
          const [w, h] = footprintOf(session.state.ruleset, event.cannonKind, event.cannonCost);
          const cells: { x: number; y: number }[] = [];
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) cells.push({ x: event.x + dx, y: event.y + dy });
          }
          // Dropped in from above where the flourishes are on (PLAN §11 item 15), as the style's
          // own gun. A special tower falls heavier, breaks out a ring in its owner's colour and
          // has its badge stamped on (bought at most once a round, it can carry more), and the
          // person's own shakes the screen by its cost, as only their own walls' hits do. A
          // Fortified Tower is wall, laid over the wall it replaces, and is not seen to fall: it
          // only lands.
          if (flourishes()) {
            const id = event.cannonId;
            const kind = event.cannonKind;
            const falls = kind !== 'fortified';
            const own = event.player === session.humanPlayer;
            const cost = event.cannonCost;
            if (falls) board.noteFalling(id);
            scene.flourishes.dropCannon(
              { x: event.x, y: event.y, w, h },
              falls ? scene.cannonTexture(event.player, Math.max(w, h) * scene.tilePx()) : null,
              () => {
                scene.noteLanding(cells, event.player);
                if (kind !== 'cannon' && own)
                  scene.shake(cost * defaultArtConfig.effects.flourishes.towerShakePerCost);
              },
              () => {
                if (falls) board.landed(id);
              },
              kind === 'cannon'
                ? null
                : scene.towerLanding({
                    id,
                    kind,
                    cost,
                    owner: event.player,
                    x: event.x,
                    y: event.y,
                    w,
                    h,
                  }),
            );
          } else {
            scene.noteLanding(cells, event.player);
          }
          structuresChanged = true;
          break;
        }
        case 'round_resolved': {
          if (royale !== null) planNextLooks();
          else if (rotation.rotates) void prepareNextLooks();
          const hold = Math.ceil(
            (pointsHoldMs(session.state.ruleset) * session.state.ruleset.tickRateHz) / 1000,
          );
          const { tallyMs } = defaultConfigBundle.art.effects;
          const count = Math.ceil((tallyMs * session.state.ruleset.tickRateHz) / 1000);
          for (const result of event.results) {
            gained.set(result.player, {
              amount: result.territoryPoints + result.gunPoints + result.damagePoints,
              untilTick: event.tick + hold,
              // Counted up as the territory is tallied, rather than landing whole.
              fromTick: event.tick,
              countTicks: count,
              guns: result.cannonsAwarded,
            });
            if (result.territoryPoints > 0) board.noteTally(result.player);
            if (result.territoryPoints + result.gunPoints + result.damagePoints > 0) {
              sparksDue.push(result.player);
            }
          }
          resolvedSinceAnnounce = true;
          structuresChanged = true;
          territoryChanged = true;
          break;
        }
        case 'player_eliminated':
          if (flourishes()) goOut(event.player);
          structuresChanged = true;
          territoryChanged = true;
          break;
        case 'player_continued': {
          // The sim lengthens the intermission by continueBannerMs for exactly this,
          // so the announcement has the board to itself. Held a little longer than the
          // pause, so it does not vanish the instant the next phase starts.
          const hold = Math.ceil(
            (session.state.ruleset.phases.continueBannerMs * 2 * session.state.ruleset.tickRateHz) /
              1000,
          );
          livesLost.set(event.player, {
            remaining: event.continuesRemaining,
            untilTick: event.tick + hold,
          });
          // Where it leaked, on the board as it stood before the wipe, which is as last drawn.
          if (event.player === session.humanPlayer) {
            leak = {
              cells: leakCells({ ...session.state, ...board.drawn }, event.player),
              untilTick: event.tick + hold,
            };
          }
          // The wipe took the island's wall in one step; take it down outward instead.
          const island = session.state.players[event.player]?.islandId ?? event.player + 1;
          const centre = islandCentre.get(event.player);
          if (centre !== undefined) board.noteWipe(island, centre);
          structuresChanged = true;
          territoryChanged = true;
          break;
        }
        case 'piece_skipped':
          // Crazy tiles (docs/MUTATORS.md §5.2): the person's wild piece had no room anywhere.
          if (event.player === session.humanPlayer) hud.callout(t('mutators.pieceSkipped'));
          break;
        case 'walls_quaked': {
          // An Earthquake (docs/MUTATORS.md §4.2): each tile goes as a shot's would, in every
          // look; the screen shaken once if any of them was the person's.
          const { width, islandId } = session.state;
          const human = session.humanPlayer;
          let own = false;
          for (const i of event.tiles) {
            const x = i % width;
            const y = Math.floor(i / width);
            const owner = (islandId[i] as number) - 1;
            if (owner === human) own = true;
            scene.noteImpact(x, y, [{ x, y, owner }]);
          }
          if (own && human >= 0 && !motionReduced()) scene.shake();
          structuresChanged = true;
          break;
        }
        case 'walls_swept':
          // Drawn away by the next banner rather than now.
          board.noteSwept(event.tiles);
          structuresChanged = true;
          break;
        case 'phase_changed':
          // A gun still falling as combat begins lands at once: combat fires it. Not as the
          // cannon phase ends, into its intermission: the last gun placed ends the phase in the
          // same step, and would never be seen to fall.
          if (event.phase !== 'intermission') scene.flourishes.landAll();
          // A ring still being laid is laid whole as the match moves on past the cannon phase;
          // not before, since the last castle chosen opens the intermission in the same step.
          if (event.phase === 'combat' || event.phase === 'build' || event.phase === 'game_over')
            board.finishRings();
          controls.resetRotation();
          territoryChanged = true;
          structuresChanged = true;
          break;
        default:
          break;
      }
    }
    // A rejoin's snapshot replaced the board: everything drawn from the old one again.
    if (session.takeResynced?.() === true) {
      scene.flourishes.landAll();
      board.finishRings();
      structuresChanged = true;
      territoryChanged = true;
    }
    const sealing = board.refresh(structuresChanged, territoryChanged);
    // The points banked fly into the roster from the ground as now counted.
    if (sparksDue.length > 0) {
      if (flourishes()) for (const player of sparksDue) flyPoints(player);
      sparksDue.length = 0;
    }
    if (sealing !== null) {
      if (flourishes()) ringSealed(sealing.sealedBefore, sealing.sealedAfter);
      matchAudio?.sealed(session.state, sealing.sealedBefore, sealing.sealedAfter);
      if (markEffects) markSealed(sealing.sealedBefore, sealing.sealedAfter);
      hints = buildHints(session.state, session.humanPlayer, board.live);
    }
  }

  /**
   * The store's screenshots catch a tower's effect as it fires (dev only, with the autopilot):
   * each is said on the page, `data-effect` its kind and `data-effects` counting them.
   */
  const markEffects = autopilot !== null;
  const noReticle = params.get('reticle') === '0';
  const biggestShots = new Set<number>();
  let effects = 0;
  function markTowerEffects(events: readonly MatchEvent[]): void {
    for (const event of events) {
      let effect: string | null = null;
      if (event.kind === 'lightning_struck') effect = 'lightning';
      else if (event.kind === 'laser_fired') effect = 'laser';
      else if (event.kind === 'wave_sent') effect = 'wave';
      else if (event.kind === 'ring_lit') effect = 'ring';
      else if (event.kind === 'shot_fired' && event.shot.kind === 'biggest')
        biggestShots.add(event.shot.id);
      else if (event.kind === 'shot_impact' && biggestShots.delete(event.shotId))
        effect = 'biggest';
      // A campaign's moments, for the trailer's scenes of the fleet (2026-12-03).
      else if (event.kind === 'ship_sunk') effect = 'sunk';
      else if (event.kind === 'grunt_landed' && event.from !== null) effect = 'landed';
      else if (event.kind === 'wall_smashed') effect = 'smashed';
      else if (event.kind === 'tile_frozen' && event.owner === -1) effect = 'ice';
      if (effect === null) continue;
      markEffect(effect);
    }
  }

  function markEffect(effect: string): void {
    document.documentElement.dataset['effect'] = effect;
    document.documentElement.dataset['effects'] = String(++effects);
    // And by kind, `data-effect-sunk` and the like: the trailer's frames are stepped one by one,
    // and two effects of one step would otherwise leave only the last said (2026-12-03).
    const key = `effect${effect[0]?.toUpperCase() ?? ''}${effect.slice(1)}`;
    document.documentElement.dataset[key] = String(
      Number(document.documentElement.dataset[key] ?? 0) + 1,
    );
  }

  /** A castle of the person's newly sealed: the ground filling, the castle coming alive. */
  function markSealed(before: readonly boolean[], after: readonly boolean[]): void {
    const island = session.state.players[session.humanPlayer]?.islandId;
    if (
      session.state.castles.some(
        (c) => c.islandId === island && after[c.id] === true && before[c.id] !== true,
      )
    )
      markEffect('sealed');
  }

  /**
   * The camera held close (dev only, for the store's screenshots and trailer): `&cameraZoom=1.8`
   * and `&cameraOn=you` on the person's island, or `duel` between it and the nearest rival's.
   * With `&cameraFrom=1&cameraMs=5000` it moves there from that zoom over the whole map, eased,
   * from the moment the page is told to go (`data-camera-go`, set by the trailer's recorder) —
   * a push in, or with `cameraFrom` above `cameraZoom` a pull out. `&cameraAt=0.35,0.7` aims at
   * a spot instead, as shares of the map's width and height: a campaign's coast where its ships
   * sink, which no island's centre is (the store's loop, 2026-12-04).
   */
  function heldShot(now: number): CameraShot | null {
    const target = Number(params.get('cameraZoom'));
    const from = Number(params.get('cameraFrom') ?? target);
    if (!(target >= 1) || (target === 1 && from === 1)) return null;
    const mine = islandCentre.get(session.humanPlayer);
    if (mine === undefined) return null;
    let focus = mine;
    const at = (params.get('cameraAt') ?? '').split(',').map(Number);
    if (at.length === 2 && at.every((share) => share >= 0 && share <= 1)) {
      focus = {
        x: (at[0] ?? 0.5) * session.state.width - 0.5,
        y: (at[1] ?? 0.5) * session.state.height - 0.5,
      };
    } else if (params.get('cameraOn') === 'duel') {
      let nearest = Infinity;
      for (const [id, centre] of islandCentre) {
        const d = Math.hypot(centre.x - mine.x, centre.y - mine.y);
        if (id !== session.humanPlayer && d < nearest) {
          nearest = d;
          focus = { x: (mine.x + centre.x) / 2, y: (mine.y + centre.y) / 2 };
        }
      }
    }
    const ms = Number(params.get('cameraMs') ?? 0);
    const go = Number(document.documentElement.dataset['cameraGo']);
    const raw = ms > 0 ? (Number.isFinite(go) ? (now - go) / ms : 0) : 1;
    const t = Math.min(1, Math.max(0, raw));
    const zoom = from + (target - from) * t * t * (3 - 2 * t);
    // The focus moves with the zoom: the whole map's middle at 1, the target at the closest.
    const closest = Math.max(from, target);
    const k = closest > 1 ? (zoom - 1) / (closest - 1) : 1;
    const midX = session.state.width / 2;
    const midY = session.state.height / 2;
    return {
      zoom,
      focusX: midX + (focus.x + 0.5 - midX) * k,
      focusY: midY + (focus.y + 0.5 - midY) * k,
    };
  }

  /**
   * The tutorial's camera, eased towards the island it is about (docs/TUTORIAL.md §4) and back
   * out to the whole map; a cut under reduced motion. Null at rest on the whole map, so the
   * match's own camera is left alone.
   */
  let tutorialView: { zoom: number; focusX: number; focusY: number } | null = null;
  let tutorialAt: number | null = null;
  function tutorialShot(now: number): CameraShot | null {
    if (tutorial === null) return null;
    const whole = { zoom: 1, focusX: session.state.width / 2, focusY: session.state.height / 2 };
    const on = tutorial.camera();
    const player =
      on === 'you' ? session.humanPlayer : on === 'rival' ? 1 - session.humanPlayer : -1;
    const centre = typeof on === 'object' ? on : islandCentre.get(player);
    const target =
      centre === undefined
        ? whole
        : {
            zoom: (typeof on === 'object' ? on.zoom : undefined) ?? TUTORIAL_ZOOM,
            focusX: centre.x + 0.5,
            focusY: centre.y + 0.5,
          };
    const from = tutorialView ?? whole;
    const k = motionReduced() ? 1 : 1 - Math.exp(-(now - (tutorialAt ?? now)) / TUTORIAL_CAMERA_MS);
    tutorialAt = now;
    const view = {
      zoom: from.zoom + (target.zoom - from.zoom) * k,
      focusX: from.focusX + (target.focusX - from.focusX) * k,
      focusY: from.focusY + (target.focusY - from.focusY) * k,
    };
    const resting = target === whole && Math.abs(view.zoom - 1) < 0.001;
    tutorialView = resting ? null : view;
    return tutorialView;
  }

  /** When this client first saw the match over, for the push onto the winner. */
  let overAt: number | null = null;
  /**
   * A battle royale won by the person's side, its end in effect (BATTLE_ROYALE §12): its board never
   * reaches game over, so the push, the fireworks and the music are asked for here. Only the
   * winners celebrate; everyone else has their results at once (the user's, 2026-12-09).
   */
  const royaleWon = (): boolean => royale !== null && royale.over && royale.results()?.won === true;
  /** Whether a cleared level's retreat has had its banner (`retreat.ts`). */
  let retreatAnnounced = false;
  /** The camera as the match ended, where the push onto the winners starts. */
  let overFrom: Readonly<{ zoom: number; x: number; y: number }> | null = null;

  /**
   * The island zoom (`islandZoom.ts`): the person's island and its box, how far in the camera
   * is, and the island where it stands on screen, for the magnifier and the big timer.
   */
  const islandZoom = new IslandZoom();
  // Not in a battle royale: the own board is the island alone, and the camera its (§6.2).
  const ownBox =
    royale === null &&
    session.humanPlayer >= 0 &&
    !demo &&
    tutorial === null &&
    storeArtMode(params) === null &&
    // Not in a campaign: one shared map, the whole of it wanted in sight (the user's, 2026-11-25).
    session.state.ruleset.campaign === undefined
      ? islandBox(session.state, session.state.players[session.humanPlayer]?.islandId ?? -1)
      : null;
  let zoomedBy = 0;
  let ownRect: Rect | null = null;
  let zoomAt: number | null = null;
  const toggleZoom = (): void => {
    if (islandZoom.toggle()) audio.play('select');
  };
  const zoomButton = new ZoomButton(app!, toggleZoom);
  controls.wheelZooms = wheelZooms;
  controls.zoomWheel = (zoomIn) => {
    if (islandZoom.zoomTo(zoomIn)) audio.play('select');
  };

  /** How far Show the board has pulled the camera out, 0 to 1, and when it last moved. */
  let peek = 0;
  let peekAt: number | null = null;

  /**
   * The camera, moving only while nothing is playable (PLAN 11.11 W6): onto the viewer's
   * island as the match opens and out to the whole map, and slowly onto the winners at
   * game over. Still under reduced motion. Before anything is drawn over the board in
   * HTML, which is placed through it.
   */
  function pointCamera(now: number): void {
    const state = session.state;
    const won = royaleWon();
    const ended = state.phase === 'game_over' || won;
    if (ended) {
      overAt ??= now;
      // As last pointed, before the push takes the camera: the island zoom's, where it was in.
      overFrom ??= scene.cameraPlacement();
    }
    const art = defaultConfigBundle.art.camera;
    peek = peekTowards(peek, hud.endScreen.peeking, now - (peekAt ?? now), art);
    peekAt = now;
    // A battle royale's winners are the person and their partner, on their own board.
    const winners = (won && royale !== null ? royale.team : state.winners).flatMap(
      (id) => islandCentre.get(id) ?? [],
    );
    const moving =
      tutorialShot(now) ??
      (motionReduced()
        ? null
        : (heldShot(now) ??
          openingShot(state, session.tickFraction, islandCentre.get(session.humanPlayer), art) ??
          winnerShot(
            ended,
            now - (overAt ?? now),
            winners,
            art,
            peek,
            overFrom,
            scene.fittedView(),
          )));
    // The island zoom, at the player's asking: a cut under reduced motion, not left out.
    zoomedBy =
      ownBox === null
        ? 0
        : islandZoom.update(
            state,
            session.humanPlayer,
            storedBuildZoom(),
            session.tickFraction,
            now - (zoomAt ?? now),
            { manualMs: art.islandZoomMs, autoMs: art.islandAutoZoomMs },
            motionReduced(),
          );
    zoomAt = now;
    const view = scene.fittedView();
    const close =
      ownBox !== null && zoomedBy > 0
        ? islandShot(view, state, ownBox, zoomFrame, art.islandMarginTiles, art.islandZoomMax)
        : null;
    // A placement is replaced, never changed, so the old one can be kept to compare.
    const was = scene.cameraPlacement();
    const between = royaleFrame(now, view);
    if (between !== null) scene.placeCamera(between);
    else
      scene.setCamera(
        state,
        moving ?? (close === null ? null : towardsIsland(view, close, zoomedBy)),
      );
    const after = scene.cameraPlacement();
    // The ghost stays under the mouse as the board moves beneath it.
    if (after.zoom !== was.zoom || after.x !== was.x || after.y !== was.y) controls.followCamera();
    ownRect = ownBox === null ? null : screenRect(view, after, ownBox);
    zoomButton.update(
      islandZoom.available && ownRect !== null && session.pausedBy === null && pause?.open !== true
        ? buttonSpot(ownRect, zoomFrame, ZOOM_BUTTON_PX)
        : null,
      islandZoom.zoomedIn,
    );

    // "You are here", from the start of the match until the viewer has chosen a castle:
    // seats are shuffled onto islands, so nobody knows which is theirs until told.
    const me = state.players[session.humanPlayer];
    const centre = islandCentre.get(session.humanPlayer);
    const opening =
      state.round === 0 &&
      (state.phase === 'castle_select' ||
        (state.phase === 'intermission' && state.pendingPhase === 'castle_select'));
    // Then faded a few seconds into the choice, by the sim's clock: over the island's middle
    // it often stood on a castle, just when the castles are what to look at.
    const { youAreHereMs, youAreHereFadeMs } = defaultConfigBundle.art.hud;
    const rate = state.ruleset.tickRateHz;
    const choosingMs =
      state.phase === 'castle_select'
        ? state.ruleset.phases.castleSelectMs -
          ((state.phaseEndTick - state.tick - session.tickFraction) * 1000) / rate
        : 0;
    const hereOpacity = Math.max(
      0,
      Math.min(1, 1 - (choosingMs - youAreHereMs) / youAreHereFadeMs),
    );
    hud.labels.showYouAreHere(
      me !== undefined &&
        centre !== undefined &&
        opening &&
        me.startingCastleId === null &&
        hereOpacity > 0
        ? {
            // Clear of every castle, by the label's size at the whole map's scale.
            place: (size) => {
              const tile = scene.tilePx();
              const spot = hereSpot(state, me.islandId, centre, {
                w: size.w / tile,
                h: size.h / tile,
              });
              return scene.screenAt(spot.x - 0.5, spot.y - 0.5);
            },
            colour: playerCssColour(me.id),
            shape: playerShape(me.id),
            opacity: hereOpacity,
          }
        : null,
    );
  }

  /**
   * A battle royale's moves between boards (docs/BATTLE_ROYALE.md §6.2): the camera that carries
   * the island across them, whether it has closed on the island at a battle's end, and a swap
   * under way — the new board's looks being made in its players' colours before it goes in.
   */
  const royaleCamera =
    royale === null
      ? null
      : new RoyaleCamera(() => (motionReduced() ? 0 : defaultConfigBundle.art.camera.royaleZoomMs));
  let royaleClosed = false;
  /** Whether this battle's close in has been heard. */
  let closingHeard = false;
  /** The veil's clear tiles, measured once a board and its islands: the pair's in duos. */
  let veilRuns: { key: string; runs: readonly TileRun[]; of: MatchState } | null = null;
  const veilClear = (
    state: MatchState,
    islands: readonly number[],
  ): { key: string; runs: readonly TileRun[] } => {
    const id = islands.join('+');
    if (veilRuns === null || veilRuns.of !== state || veilRuns.key !== id) {
      veilRuns = { key: id, runs: islands.flatMap((i) => islandRuns(state, i)), of: state };
    }
    return { key: `${terrainBoard ?? 'board'}:${id}`, runs: veilRuns.runs };
  };
  let swapping = false;
  /** Where the own board shows the island, the window as it is. */
  const homeRect = (): Rect | null => {
    if (royale === null) return null;
    const { innerWidth, innerHeight } = globalThis;
    return boxRect(fitBoard(royale.home, innerWidth, innerHeight, barPx), royale.home.box);
  };
  function royaleFrame(now: number, view: FittedView): CameraPlacement | null {
    const home = homeRect();
    if (royale === null || royaleCamera === null || home === null) return null;
    const state = session.state;
    // The viewer's island, or in duos the pair's (§8.2), held where the own board shows it.
    const islands = royale.team.flatMap((seat) => state.players[seat]?.islandId ?? []);
    const box = teamBox(state, royale.team);
    const battleOver =
      royale.pendingKind === 'home' ||
      (state.phase === 'intermission' && state.pendingPhase === 'build');
    const shot = royaleCamera.frame(now, {
      kind: royale.kind,
      battleOver,
      view,
      box,
      homeRect: home,
    });
    royaleClosed = shot.closed;
    // The close in on the island at a battle's end, heard as a falling sweep as it begins.
    if (battleOver && !closingHeard && royale.kind === 'battlefield') {
      closingHeard = true;
      if (!motionReduced()) audio.sweep('in', defaultConfigBundle.art.camera.royaleZoomMs);
    }
    if (!battleOver) closingHeard = false;
    scene.setVeil(
      islands.length === 0 ? null : veilClear(state, islands),
      motionReduced() ? 0 : shot.veil,
    );
    return shot.placement;
  }
  /** Everything measured from a board, measured again from the one just swapped in. */
  const rebindBoard = (): void => {
    frameBoard();
    measureIslands();
    islandTops.clear();
    tagSpots.clear();
    castleSpot.clear();
    livesLost.clear();
    gained.clear();
    heavyShots.clear();
    hints = { unsealed: [], cornerGaps: [] };
    leak = null;
    scene.flourishes.landAll();
    controls.rebind(session.state, session.humanPlayer);
    padMatch = padFor();
    autopilot = autopilotFor();
    board = new BoardEffects(scene, session);
    bigTimerAt = timerSpot(session.state);
    matchAudio?.rebind(session.humanPlayer, session.state.width);
    fit();
  };
  /**
   * The board waiting swapped in once it may be (docs/BATTLE_ROYALE.md §6.2, the preparation
   * pause): a battlefield as late as lets the camera pull out before its "Fire!" banner, the pause
   * spent on the own board, still, under a callout; home once the camera has closed on the island
   * and the veil is over its neighbours. The looks are made in that still moment, in one go, never
   * during play: a stall there, the board still and the banner the page's own, is not seen.
   */
  async function swapBoard(): Promise<void> {
    if (royale === null || swapping || royale.pendingKind === null) return;
    const pending = royale.pendingState;
    if (pending === null) return;
    // A spectator's change of whom is watched is taken at once, in any phase (§8).
    const cut = royale.pendingCut;
    if (!cut && royale.pendingKind === 'home' && !royaleClosed) return;
    if (!cut && royale.pendingKind === 'battlefield') {
      const ticks = (ms: number): number => Math.ceil((ms * pending.ruleset.tickRateHz) / 1000);
      const art = defaultConfigBundle.art.camera;
      const swapAt =
        pending.phaseEndTick -
        ticks(pending.ruleset.phases.transitionBannerMs) -
        ticks(motionReduced() ? 0 : art.royaleZoomMs);
      if (pending.tick < swapAt) return;
    }
    swapping = true;
    // The board as it stands held over the swap, the work done under the picture.
    await freeze?.capture();
    const from = homeRect();
    const styles = lookStyles(royale.pendingKind);
    const board = royale.pendingKey;
    const key = board === null ? null : lookKey(board, styles);
    palette = royale.palette(true);
    // A cut's board is nobody's next: its looks are made as it comes.
    if (!cut && key !== null && !scene.spareReady(key)) await makeNextLooks();
    // The looks made for this board; should the board not be the one foreseen, made the old way.
    // The own board's looks set aside through the battle, to be taken back as it ends where they
    // are still the ones wanted (BR7) — never under Random's build look.
    const park =
      !cut && royale.kind === 'home' && !rotation.rotates
        ? lookKey(royale.members.join(','), scene.styles)
        : undefined;
    if (key === null || !scene.useSpare(key, park)) {
      await scene.replaceLooks(await looksFor(styles));
    }
    spareWanted = null;
    spareMaking = null;
    if (cleaned) return;
    // Another change of whom is watched while the looks were made: the board they were made for
    // is no longer the one waiting; swapped next frame, made for the one that is, the picture
    // held meanwhile (`capture` keeps one already held).
    if (royale.pendingKey !== board) {
      swapping = false;
      return;
    }
    // Every gun's aim as it is now, kept by its place: none is turned by the swap.
    if (hashFrame !== null) {
      for (const cannon of session.state.cannons) {
        const key = gunKey(hashFrame, cannon.x, cannon.y);
        if (!aims.has(key)) aims.set(key, restingAngle(session.state, cannon));
      }
    }
    royale.takeBoard();
    terrainBoard = key;
    usePalette();
    rebindBoard();
    if (cut) {
      royaleCamera?.cutTo(performance.now(), royale.kind);
    } else if (royale.kind === 'battlefield' && from !== null) {
      royaleCamera?.enteredBattlefield(performance.now(), from);
      // The pull out onto the battlefield, heard as a rising sweep.
      if (!motionReduced()) audio.sweep('out', defaultConfigBundle.art.camera.royaleZoomMs);
    } else {
      royaleCamera?.enteredHome(performance.now());
      hud.callout(t('royale.home'));
    }
    // The music of the looks the new board brought: the phase's track was chosen as the pause
    // began, by the old board's looks (the users' test, 2026-12-07).
    matchAudio?.restyled();
    // The new board drawn once under the picture, its first render's cost hidden too; then shown.
    await freeze?.nextRender();
    freeze?.release();
    swapping = false;
  }
  /** What the next board's looks are being made for: its players, the fit and the styles. */
  let spareWanted: string | null = null;
  let spareMaking: Promise<void> | null = null;
  /**
   * The next board's looks made in one go (`Scene.prepareSpare`): the next battlefield, known
   * since the round before was resolved, or home. Asked again while under way, the same making.
   */
  function makeNextLooks(): Promise<void> {
    const next = royale?.next() ?? null;
    if (royale === null || next === null) return Promise.resolve();
    const styles = lookStyles(royale.kind === 'home' ? 'battlefield' : 'home');
    const key = lookKey(next.key, styles);
    const view = {
      ...fitBoard(next.state, globalThis.innerWidth, globalThis.innerHeight, barPx),
      top: barPx,
    };
    const want = `${key}@${view.tile},${view.originX},${view.originY}`;
    if (want === spareWanted && spareMaking !== null) return spareMaking;
    spareWanted = want;
    const frame = boardFrame(next.state, next.key.split(',').map(Number));
    spareMaking = looksFor(styles, next.palette).then((looks) =>
      scene.prepareSpare(key, looks, next.state, view, false, (draw) => withHashFrame(frame, draw)),
    );
    return spareMaking;
  }
  /**
   * A battle royale's banners over the islands (`royale/royaleTags.ts`): who plays each island of
   * the battlefield, from its coming in until the battle begins, the person's own too.
   */
  function drawRoyaleTags(): void {
    if (royale === null) return;
    const state = session.state;
    if (swapping || !tagsShown(royale.kind, state)) {
      hud.labels.showRoyaleTags([]);
      return;
    }
    const tags = royaleTagsFor(state.players, royale.members, royale.standings(), royale.you);
    hud.labels.showRoyaleTags(
      tags.flatMap((tag) => {
        let at = tagSpots.get(tag.player);
        if (at === undefined) {
          // Over the middle of the island's top, a little inside it: above, it fell on the sea
          // between the rows, nearer the island over it.
          const box = islandBox(state, state.players[tag.player]?.islandId ?? -1);
          if (box === null) return [];
          at = { x: (box.minX + box.maxX) / 2, y: box.minY + 2 };
          tagSpots.set(tag.player, at);
        }
        return [{ ...tag, colour: playerCssColour(tag.player), ...scene.screenAt(at.x, at.y) }];
      }),
    );
  }
  /** The round whose pause before the battle has been announced. */
  let pausedForRound = -1;
  /**
   * The pause before a battle begins as the person's cannon phase ends, on their own board,
   * still: its callout, and the battlefield's looks made under it.
   */
  function preparationPause(): void {
    if (royale === null || swapping || royale.kind !== 'home') return;
    const state = session.state;
    if (state.phase !== 'intermission' || state.pendingPhase !== 'combat') return;
    if (pausedForRound === state.round) return;
    const next = royale.next();
    if (next === null) return;
    pausedForRound = state.round;
    royaleHud?.update(royale.standings(), royale.spectating());
    // The looks made under the board held still, and the board shown again once drawn.
    // Then the room told this page is ready for its battlefield: the battle begins once every
    // person's is (BR7), rather than after a pause set for the slowest machine.
    const round = state.round;
    void (async () => {
      await freeze?.capture();
      await makeNextLooks();
      await freeze?.nextRender();
      if (!swapping) freeze?.release();
    })()
      .catch((error: unknown) => {
        freeze?.release();
        console.error('royale: the next looks failed', error);
      })
      .finally(() => royale.ready(round));
  }
  let standingsKey = '';
  /** The players out as last heard, for a duo's partner going out alone; null before. */
  let outKnown: Set<number> | null = null;
  /** The round whose leaderboard said the person's side is out, its sting played. */
  let outHeardRound = -1;
  /** Out and watching: the controls let go of the board. */
  let spectatorSeated = false;
  /** A battle royale's end heard: its music and, for the winners, their banner (§12). */
  let royaleEndHeard = false;

  perf.attach(scene.app.stage, scene.app.renderer, () => ({
    url: globalThis.location.search,
    styles: `build ${scene.styles.build}, combat ${scene.styles.combat}`,
    players: String(session.state.players.length),
    graphics: storedGraphics(),
    motion: storedMotion(),
  }));
  let last = performance.now();
  /** Whether the first frame has been drawn, the loading screen faded off it. */
  let boardShown = false;
  /** When the next frame falls due under the Frame rate's cap (`displaySettings.ts`). */
  let due = 0;
  const loop = (now: number): void => {
    // Under the cap, a frame not yet due is skipped whole: the match keeps time by the clock,
    // so the next frame plays the time it missed.
    const capped = frameDue(now, due, frameIntervalMs());
    due = capped.due;
    if (!capped.draw) {
      frame = requestAnimationFrame(loop);
      return;
    }
    const delta = now - last;
    last = now;
    // The board is ready: the first frame takes the screen over it down, and draws the
    // hidden look behind it once (`Scene.warmUp`).
    const first = !boardShown;
    if (first) {
      boardShown = true;
      // Faded off rather than taken down: an opacity's transition runs off the page's thread,
      // through the first frame's warming of the hidden look (`Scene.warmUp`).
      preparing?.classList.add('done');
      setTimeout(() => preparing?.remove(), PREPARING_FADE_MS);
    }

    if (padMatch !== null) {
      const reading = pads.read(now);
      // Paused, the menu open, or the match over, the pad is the menus' (`padLoop.ts`), not the
      // board's — the match going on behind an open menu too. Knocked out and watching, the pad
      // is the menus' too: the strip's way back is a button.
      const free =
        session.pausedBy === null &&
        pause?.open !== true &&
        !session.finished &&
        session.state.players[session.humanPlayer]?.eliminated !== true;
      if (free) pads.claim(now);
      padMatch.update(free ? reading : null, free ? pads.pressed : new Set(), delta, pads.active);
      if (free && pads.pressed.has('zoom')) toggleZoom();
    }

    autopilot?.update(now);
    void swapBoard().catch((error: unknown) => console.error('royale: the swap failed', error));
    preparationPause();
    perf.begin('sim');
    const events = session.advance(delta);
    // A battle royale's guns' aims, kept by their place as they fire (BR7).
    if (hashFrame !== null) {
      for (const event of events) {
        if (event.kind !== 'shot_fired') continue;
        const gun = session.state.cannons.find((c) => c.id === event.shot.cannonId);
        if (gun === undefined) continue;
        const { shot } = event;
        aims.set(
          gunKey(hashFrame, gun.x, gun.y),
          Math.atan2(shot.toX - shot.fromX, -(shot.toY - shot.fromY)),
        );
      }
    }
    if (!session.finished && session.state.round !== roundSeen) {
      roundSeen = session.state.round;
      exits.round?.(roundSeen);
    }
    if (session.finished && !finishedSeen) {
      finishedSeen = true;
      const line = exits.finished?.(session.state);
      if (typeof line === 'string' && line !== '') hud.endScreen.useContext(line);
      if (typeof line === 'object') {
        hud.endScreen.useHeadline(line.headline);
        if (line.line !== '') hud.endScreen.useContext(line.line);
      }
      if (next !== undefined) hud.endScreen.useRematch('mine', nextLabel());
    }
    // Whose the next match is can change as the summary shows: a host who leaves takes it.
    if (next === undefined) hud.endScreen.useRematch(session.rematch, exits.waitLabel);
    pause?.update(
      session.pausedBy,
      session.humanPlayer,
      session.state.players.map((p) => p.name),
      session.finished,
    );
    // The tab (`pageTitle.ts`): paused said in its title, and closing it asked about while the
    // person still has a match to lose — not watching, knocked out, or once it is over.
    showTitle(session.pausedBy !== null && !session.finished ? { kind: 'paused' } : null);
    guardLeaving(
      session.humanPlayer >= 0 &&
        !demo &&
        !session.finished &&
        session.state.players[session.humanPlayer]?.eliminated !== true,
    );
    applyEvents(events);
    matchAudio?.handle(tutorial?.heard(events) ?? events);
    matchAudio?.frame(session.state);
    perf.end('sim');
    perf.begin('hud');
    pointCamera(now);
    drawTransition();
    holdStoreSplit();
    drawIslandBanners();
    drawRoyaleTags();
    // A cleared campaign level: the enemy seen to give up, under a banner, before the end screen.
    const cleared = levelCleared(session.state) && overAt !== null;
    if (cleared && !retreatAnnounced) {
      retreatAnnounced = true;
      hud.callout(
        t(
          retreatReason(session.state) === 'threat'
            ? 'campaign.retreatThreat'
            : 'campaign.retreatRounds',
        ),
        true,
      );
    }
    hud.endScreen.held =
      cleared && now - (overAt ?? now) < defaultConfigBundle.art.campaign.retreatMs;
    if (royale !== null && royaleHud !== null) {
      // Out, whom is watched kept up as they go out, and the board seen from their side.
      const spectating = royale.spectating();
      if (spectating !== null && !spectatorSeated) {
        spectatorSeated = true;
        // Nothing for the mouse or a pad to do on someone else's board.
        controls.detach();
        controls.hoverTile = null;
      }
      const key = `${royale.version}:${session.state.round}:${session.finished}:${JSON.stringify(spectating)}`;
      if (key !== standingsKey) {
        standingsKey = key;
        royaleHud.update(royale.standings(), spectating, royale.over);
        const results = royale.over ? royale.results() : null;
        if (results !== null && !royaleEndHeard) {
          royaleEndHeard = true;
          hud.royaleOver = true;
          matchAudio?.royaleEnded(results.won);
          if (results.won) royaleHud.victory(results);
          // Nothing more to do on the board: the results are clicked, not the board under them.
          if (!spectatorSeated) {
            spectatorSeated = true;
            controls.detach();
            controls.hoverTile = null;
          }
        }
        // A duo's partner gone out while the team plays on, said to both (the users' test).
        const outNow = new Set(royale.outPlayers());
        if (outKnown !== null) {
          const notice = partnerNotice(outKnown, outNow, royale.you, royale.partners);
          if (notice !== null) hud.callout(t(`royale.${notice}`), true);
        }
        outKnown = outNow;
      }
      // Each frame, so a change of language reaches it; the HUD rewrites only on a change.
      hud.royaleLine = royaleHud.barLine();
      // The leaderboard by the board's clock, and the wait before it.
      const shown = royale.leaderboard();
      if (shown === null) royaleBoard?.hide();
      else royaleBoard?.show(shown);
      royaleHud.cover(shown !== null);
      // One's side struck out on the board, heard once (the users' test, 2026-12-14).
      if (shown !== null && royaleBoard?.sayingYouOut === true && outHeardRound !== shown.round) {
        outHeardRound = shown.round;
        matchAudio?.royaleOut();
      }
      royaleBoard?.waiting(shown === null && royale.waiting());
    }
    // A demo is its own strip (`demo.ts`), not the HUD's "Watching".
    hud.update(
      session.state,
      session.humanPlayer,
      demo ? '' : session.status(),
      controls.placingTower,
      session.away?.(),
      session.avatars?.(),
    );
    // A battle royale's out is its own strip, and its end its card (`RoyaleHud`, §8).
    if (royale === null) watching.update(session.state, session.humanPlayer);
    if (tutorial !== null) {
      hideClocks(!tutorial.clockShown());
      tutorial.frame();
    }
    const reading = session.network();
    if (reading !== null) {
      badge?.update(reading, session.state.ruleset.tickRateHz);
      notice?.update(noticeFor(reading.link, session.finished));
    }

    board.crumbleRuins();
    // A ring closed has its ground counted: the hints read it, as after a batch of events.
    if (board.layRings()) hints = buildHints(session.state, session.humanPlayer, board.live);
    perf.end('hud');
    // Once the match is over, fireworks over whoever won it.
    const celebrate =
      (session.state.phase === 'game_over' && (tutorial?.celebrating() ?? true)) || royaleWon()
        ? (royaleWon() && royale !== null ? royale.team : session.state.winners).flatMap((id) => {
            const centre = islandCentre.get(id);
            return centre === undefined ? [] : [{ ...centre, owner: id }];
          })
        : [];
    perf.begin('effects');
    scene.drawEffects(
      session.state,
      session.tickFraction,
      delta,
      {
        build: board.enclosureFor('build').castleEnclosed,
        combat: board.enclosureFor('combat').castleEnclosed,
      },
      board.advanceFloods(),
      session.humanPlayer,
      celebrate,
      board.recentChoices(now),
      board.advanceDrains(now),
    );
    perf.end('effects');
    perf.begin('overlay');
    const shown = {
      ...controls.ghost(session.tickFraction),
      ...hints,
      beat: countdownBeat(session.state, session.tickFraction),
      leaks: [
        ...(leak !== null && session.state.tick < leak.untilTick ? leak.cells : []),
        ...(tutorial?.marks() ?? []),
      ],
    };
    // `&reticle=0` (dev only, the trailer's): no aiming cursor, nor the towers' emblems by it;
    // the pieces' ghosts while building stay (the user, 2026-11-05).
    // Nor under a tutorial's card being read: nothing is to be placed or aimed then.
    const closed = tutorial !== null && !tutorial.inputOpen();
    const ghost =
      (noReticle && shown.aiming) || closed
        ? {
            ...shown,
            tile: null,
            aiming: false,
            reload: null,
            impact: null,
            badges: [],
            nextTower: null,
            ...(closed ? { cells: [], footprint: null, sealing: [] } : {}),
          }
        : shown;
    scene.drawOverlay(session.state, ghost, session.humanPlayer);
    drawCounters(ghost);
    if (flourishes()) flyGuns();
    perf.end('overlay');
    if (first) scene.warmUp();
    perf.beforeRender();
    perf.begin('render');
    // Under a style preview, paused, the board is unseen: the preview has the frame to itself.
    if (!showcaseOpen()) scene.render();
    freeze?.rendered();
    perf.end('render');
    perf.frameDone(now, delta);

    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);
  return cleanup;
}

/**
 * How long an island's banked points stay over it: `pointsBannerMs`, but never past the
 * intermission after the build phase, so they are gone as the cannon phase opens. Held the
 * full eight seconds they covered the island for the first three of placing guns, its clock
 * already running (the user's report, 2026-10-07).
 */
export function pointsHoldMs(ruleset: Ruleset): number {
  const { endOfPhasePauseMs, transitionBannerMs } = ruleset.phases;
  return Math.min(
    defaultConfigBundle.art.hud.pointsBannerMs,
    endOfPhasePauseMs + transitionBannerMs,
  );
}
