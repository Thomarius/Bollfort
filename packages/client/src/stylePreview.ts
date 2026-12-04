import { defaultArtConfig, type ArtStyle } from '@bollfort/config';
import { styleArt, stylesFor } from './styles/registry.js';
import { SUPPORTER_STYLES } from './styles/supporter.js';
import { applyEnclosure, computeEnclosure, stateFromAscii, type MatchState } from '@bollfort/sim';

import { renderResolution, storedGraphics } from './graphics.js';
import { motionReduced } from './motion.js';
import { loadPictures, savePicture } from './pictureStore.js';
import { roseSpot } from './render/corner.js';
import { createTheme, Scene } from './render/scene.js';
import { timerSpot } from './timerSpot.js';
import { builtSupporterStamp, builtVersion } from './version.js';

/**
 * A small picture of each style beside the menu's look choices (PLAN 11.16 S1), drawn by
 * the style's own theme through a real `Scene`, so it is the look itself and not a
 * likeness. One fixed island — a sealed ring with guns and the crowned main castle, a
 * second castle outside it, sea round it all — rendered once per style, kept as an image, by a
 * renderer the pictures queued together share and thrown away when they are taken: the menu
 * stays quick, and no WebGL context outlives its pictures.
 */
export const PREVIEW_BOARD = `
  ..............
  ..,,,,,,,,,,..
  .,,########,,.
  .,,#,,,,,,#,,.
  .,,#**@@**#,,.
  .,,#**@@**#,,.
  .,,#,,,,,,#@@.
  .,,########@@.
  ..,,,,,,,,,,..
  ..............
`;

/** A seed whose weather is clear and whose light is noon's, so every style shows plainly. */
const PREVIEW_SEED = 5;
const PREVIEW_ROUND = 5;

export function previewState(): MatchState {
  const state = stateFromAscii(PREVIEW_BOARD);
  state.seed = PREVIEW_SEED;
  state.round = PREVIEW_ROUND;
  state.phase = 'build';
  const player = state.players[0];
  if (player !== undefined) player.startingCastleId = 0;
  applyEnclosure(state);
  return state;
}

/**
 * The picture's size: sixteen pixels a tile, the pixel style's own, so its sprites are not
 * resampled; the menu shows it at half that, which keeps it crisp on a dense screen.
 */
export const PREVIEW_SIZE = { width: 224, height: 160 } as const;

const cache = new Map<ArtStyle, Promise<string>>();
/** One at a time: each takes a WebGL context, which browsers ration. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * While something is to play smoothly over the gallery — the style preview (`styleShowcase.ts`) —
 * the pictures still to make wait: each makes a renderer of its own, compiling its shaders and
 * reading its pixels back, and with the gallery just opened they had gone on making them for
 * seconds under the preview, its opening and first banner stuttering (2026-11-21). Holds nest.
 */
let holds = 0;
let resume: (() => void) | null = null;
let resumed: Promise<void> = Promise.resolve();

/** Holds the pictures still to make until the returned release is called. */
export function holdPreviews(): () => void {
  if (holds++ === 0) resumed = new Promise((done) => (resume = done));
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--holds === 0) resume?.();
  };
}

/**
 * The steps a picture's making yields between, so the page is drawn while it goes on: its look
 * made, its look put up, its twelve frames. Medieval's and Night's pictures each held the page
 * 400 to 700 ms in one piece — the look put up, then the frames, thousands of tiles — and the
 * loading screen's bar, moving only as a picture was done, stood still through two seconds of
 * them (2026-12-04). Each step is told to `stepped`, the loading screen's bar while it is up.
 */
const PICTURE_STEPS = 14;
let stepped: (() => void) | null = null;

/**
 * A moment for the page to draw itself, as a task of its own: by a message, never a timer,
 * which a page out of sight would hold a second at a time.
 */
function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/** One step of a picture done: told, then the page let draw. */
function step(): Promise<void> {
  stepped?.();
  return yieldToPage();
}

/** Pictures queued and not yet taken; the shared renderer goes when none are left. */
let waiting = 0;

/** A picture's making, in its turn: one at a time, as each needs the shared renderer. */
function enqueue<T>(make: () => Promise<T>): Promise<T> {
  waiting++;
  const made = queue.then(make).finally(() => {
    if (--waiting === 0) release();
  });
  queue = made.catch(() => undefined);
  return made;
}

/** The style's picture as a data URL, rendered the first time it is asked for. */
export function stylePreview(style: ArtStyle): Promise<string> {
  let image = cache.get(style);
  if (image === undefined) {
    // Asked whether held as its turn comes, not as it is queued.
    image = remembered(style, 'look', () => enqueue(() => resumed.then(() => render(style))));
    cache.set(style, image);
  }
  return image;
}

/**
 * The beginning of the key every picture is kept under between visits (`pictureStore.ts`):
 * everything a picture is drawn by but its style — the build, the graphics' level (the glow's
 * bloom), the renderer's density, reduced motion, and the supporter package's stamp where the
 * build carries one — so a picture is only ever shown where it would be drawn the same. Null where none are kept: the dev server, whose build's stamp
 * stays as the code under it changes, and a build with no stamp.
 */
export function pictureKeyPrefix(
  version: string | null = builtVersion(),
  dev: boolean = import.meta.env.DEV,
  supporter: string | null = builtSupporterStamp(),
): string | null {
  if (dev || version === null) return null;
  const motion = motionReduced() ? 'still' : 'moving';
  const stamp = supporter === null ? '' : `+${supporter}`;
  return `${version}${stamp}|${storedGraphics()}|${renderResolution()}|${motion}|`;
}

/**
 * Whether a style's pictures are kept between starts, where any are: a supporter style's only in
 * a build stamped with its package (`pictureKeyPrefix`), since the package changes with no change
 * to the build's own stamp, and an old picture would stay.
 */
function keptStyle(style: ArtStyle): boolean {
  return builtSupporterStamp() !== null || !SUPPORTER_STYLES.some((s) => s.id === style);
}

/** The pictures kept, read once for the session. */
let kept: Promise<Map<string, string>> | null = null;

/** A picture kept from an earlier visit, or else made and kept (`keptStyle`). */
function remembered<T extends string | null>(
  style: ArtStyle,
  kind: 'look' | 'corner',
  make: () => Promise<T>,
): Promise<T | string> {
  const prefix = pictureKeyPrefix();
  if (prefix === null || !keptStyle(style)) return make();
  const key = `${prefix}${kind}|${style}`;
  kept ??= loadPictures(prefix);
  return kept.then((pictures) => {
    const picture = pictures.get(key);
    if (picture !== undefined) return picture;
    return make().then((made) => {
      if (made !== null) void savePicture(key, made);
      return made;
    });
  });
}

/**
 * Every style's pictures, its look's and its corner's, behind the loading screen: kept ones
 * read, the rest made and kept, so the menu never makes one while it is to move smoothly.
 * Only the first start of a build has any to make. `progress` hears the share done.
 */
export async function preparePictures(progress: (done: number) => void): Promise<void> {
  // Where none are kept, made at every start for nothing: the dev server's every reload.
  if (pictureKeyPrefix() === null) {
    progress(1);
    return;
  }
  // The supporter styles shown too (`?supporter=1`, the desktop app's `--supporter`), kept under
  // their package's stamp; a build without one would make theirs at every start for nothing,
  // and leaves them to the menu to ask for.
  const styles = [...new Set([...stylesFor('build'), ...stylesFor('combat')])].filter(keptStyle);
  const pictures = styles.flatMap((style) => [stylePreview(style), cornerPicture(style)]);
  // Whole pictures and the steps of the one being made, one at a time (`enqueue`).
  let done = 0;
  let partial = 0;
  const report = (): void => progress((done + partial / PICTURE_STEPS) / pictures.length);
  stepped = () => {
    partial = Math.min(partial + 1, PICTURE_STEPS - 1);
    report();
  };
  const counted = (): void => {
    done++;
    partial = 0;
    report();
  };
  try {
    // A picture that fails is missing in the menu too, as it was before; the rest still come.
    await Promise.all(pictures.map((picture) => picture.then(counted, counted)));
  } finally {
    stepped = null;
  }
}

function render(style: ArtStyle): Promise<string> {
  return draw(style, previewState(), PREVIEW_SIZE.width, PREVIEW_SIZE.height, (canvas) =>
    canvas.toDataURL('image/png'),
  );
}

/**
 * The renderer the queued pictures share, made for the first and let go when the queue is
 * empty, so no WebGL context outlives its pictures. One renderer a picture, as once, spent
 * about half of each picture making it: 13 ms for the context and 33 for its first render,
 * which compiles its shaders, against 1 to 5 ms for a render once they are (2026-12-03).
 */
let shared: Scene | null = null;

function release(): void {
  // Not `destroy(true)`, which also releases what every renderer on the page shares: a
  // picture made for the gallery over a running match (ARCHIVE 12b) took the match's
  // pooled batches with it, and its next frame failed.
  shared?.app.destroy({ removeView: true });
  shared = null;
}

/**
 * A board in a style through a real `Scene`, its picture taken by `take` from the canvas once
 * drawn. The look replaces the last picture's on the shared renderer, and the board is drawn
 * whole, so nothing of the picture before shows.
 */
async function draw(
  style: ArtStyle,
  state: MatchState,
  width: number,
  height: number,
  take: (canvas: HTMLCanvasElement) => string,
): Promise<string> {
  const art = styleArt(defaultArtConfig, style);
  const look = { theme: await createTheme(style, PREVIEW_SEED), art };
  const looks = { build: look, combat: look };
  await step();
  try {
    let scene = shared;
    if (scene === null) {
      scene = new Scene();
      shared = scene;
      const canvas = document.createElement('canvas');
      await scene.init(canvas, looks, defaultArtConfig);
    } else {
      await scene.replaceLooks(looks);
    }
    await step();
    const enclosure = computeEnclosure(state);
    scene.resize(state, width, height);
    scene.showLooks({ from: 'build', to: 'build', lineY: null });
    scene.drawTerrain(state);
    scene.drawTerritory(state, { build: enclosure.territory, combat: enclosure.territory });
    scene.drawStructures(state);
    // A few long frames, so the flags are hoisted and anything that settles has settled.
    for (let k = 0; k < 12; k++) {
      scene.drawEffects(state, 0, 250, {
        build: enclosure.castleEnclosed,
        combat: enclosure.castleEnclosed,
      });
      await step();
    }
    scene.render();
    return take(scene.app.canvas);
  } catch (error) {
    // A renderer left halfway through a picture is not trusted with the next.
    release();
    throw error;
  }
}

/**
 * The open sea a style's corner piece stands in (PLAN §11 item 4, MS4): a small island in the
 * far corner, for the themes to have one, and water everywhere else, wide enough for the
 * largest piece in the bottom-right corner clear of the big timer's place.
 */
export const CORNER_BOARD = `
  ..................
  .,,,,.............
  .,@@,.............
  .,@@,.............
  .,,,,.............
  ..................
  ..................
  ..................
  ..................
  ..................
  ..................
  ..................
`;

export function cornerState(): MatchState {
  const state = stateFromAscii(CORNER_BOARD);
  state.seed = PREVIEW_SEED;
  state.round = PREVIEW_ROUND;
  state.phase = 'build';
  const player = state.players[0];
  if (player !== undefined) player.startingCastleId = 0;
  applyEnclosure(state);
  return state;
}

/** Pixels a tile for the corner's picture: larger than the looks', as it is shown larger. */
const CORNER_TILE = 24;

const corners = new Map<ArtStyle, Promise<string | null>>();

/**
 * A style's corner piece as a data URL — the buoy, the compass rose, the Ferris wheel… —
 * rendered once by the style's own theme on open sea and cut out at the place the theme
 * puts it (`roseSpot`, clear of the timer, as in a match), in the queue the looks' pictures
 * share. Null where there is no room for one.
 */
export function cornerPicture(style: ArtStyle): Promise<string | null> {
  let image = corners.get(style);
  if (image === undefined) {
    image = remembered(style, 'corner', () => enqueue(() => renderCorner(style)));
    corners.set(style, image);
  }
  return image;
}

async function renderCorner(style: ArtStyle): Promise<string | null> {
  const state = cornerState();
  // The whole board fills the canvas, so there is no sea beyond it: none to the right or below.
  const spot = roseSpot(state, 0, 0, timerSpot(state));
  if (spot === null) return null;
  const width = state.width * CORNER_TILE;
  const height = state.height * CORNER_TILE;
  return draw(style, state, width, height, (canvas) => {
    // The piece's square and three quarters of a tile round it, for what reaches past it.
    const ratio = canvas.width / width;
    const half = (spot.size / 2 + 0.75) * CORNER_TILE * ratio;
    const side = Math.round(half * 2);
    const out = document.createElement('canvas');
    out.width = side;
    out.height = side;
    out
      .getContext('2d')
      ?.drawImage(
        canvas,
        Math.round(spot.x * CORNER_TILE * ratio - half),
        Math.round(spot.y * CORNER_TILE * ratio - half),
        side,
        side,
        0,
        0,
        side,
        side,
      );
    return out.toDataURL('image/png');
  });
}
