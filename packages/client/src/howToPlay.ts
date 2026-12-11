import {
  defaultArtConfig,
  defaultRoyale,
  defaultRuleset,
  type SpecialKind,
  type TextKey,
} from '@bollfort/config';
import {
  Structure,
  Terrain,
  computeEnclosure,
  stateFromAscii,
  type Castle,
  type EnclosureResult,
  type MatchState,
} from '@bollfort/sim';

import { escape } from './html.js';
import { t, type TextParams } from './i18n.js';
import { withIcon } from './icons.js';
import { padText, pads } from './pads.js';

/** The captions that speak of the wheel, and theirs where it zooms (`mouseWheelSetting.ts`). */
const WHEEL_ZOOM_CAPTIONS: Partial<Record<TextKey, TextKey>> = {
  'howTo.mouse': 'howTo.mouseWheelZoom',
  'howTo.zoom': 'howTo.zoomWheel',
};

function mouseCaption(key: TextKey): TextKey {
  return (wheelZooms() ? WHEEL_ZOOM_CAPTIONS[key] : undefined) ?? key;
}

/** The captions that speak of the mouse, and theirs for a controller (STEAM.md §8, C4). */
const PAD_CAPTIONS: Partial<Record<TextKey, TextKey>> = {
  'howTo.mouse': 'howTo.padMouse',
  'howTo.towerSwitch': 'howTo.padTowerSwitch',
  'howTo.fire': 'howTo.padFire',
  'howTo.zoom': 'howTo.padZoom',
  'howTo.skip': 'howTo.padSkip',
};
import { motionReduced } from './motion.js';
import { wheelZooms } from './mouseWheelSetting.js';
import { store, stored } from './storage.js';
import { EMBLEMS } from './towerIcons.js';
import { howToPageShown } from './steam/achievements.js';

/**
 * How to play (PLAN 11.16 H1): a few pages opened from the menu and the pause menu, each a
 * small looping picture and a caption of a few words — nobody reads a manual, the user's
 * rule. Drawn on
 * a canvas in the Minimal look's colours. The boards of the sealing pages are real boards,
 * judged by the sim's own `computeEnclosure`, so the flood and the leak are exactly what
 * the game does; a test holds them to it. Under reduced motion each page stands still at
 * its key moment.
 *
 * The pages are in six sections, each a tab (ARCHIVE 14zq): the basics — the round, the
 * mouse, what is won and lost — then building, combat and the extras. The goal comes before
 * the controls, and the extras, special towers and tournaments among them, after the game
 * itself, then the campaign's (CA13) and last the battle royale's. The pause menu opens them at
 * the section of the phase being played, a campaign level at the campaign's, a battle royale at
 * its own.
 */

/** One page: a caption, the length of its loop, where it stands still, and its picture. */
export interface HowToPage {
  /** Looked up as the page is shown, so it is in the language in use then. */
  caption: TextKey;
  /** What the caption's placeholders are filled with, its controller's caption's too. */
  params?: TextParams;
  loopMs: number;
  stillMs: number;
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, ms: number): void;
}

const art = defaultArtConfig;
const pal = art.palette;
const RED = art.players[0]!;
const BLUE = art.players[1]!;
const INK = pal.uiInk;
const ACCENT = pal.uiAccent;
const GOOD = pal.uiValid;
const BAD = pal.uiInvalid;

/** 0 to 1 across a span of a loop, clamped. */
export function span(ms: number, from: number, to: number): number {
  return Math.max(0, Math.min(1, (ms - from) / (to - from)));
}

/** Smoothly in and out. */
const ease = (t: number): number => t * t * (3 - 2 * t);

// ------------------------------------------------------------------------ boards

/** A board for a page: its state, its enclosure, and the order sealed ground floods in. */
/**
 * Where in its loop a page is, `now` a frame's timestamp and `since` when the page was shown.
 * A frame's timestamp is when the frame began, which may be before a click in it set `since`:
 * negative, the towers page looked up the tower before the first and threw.
 */
export function loopTime(now: number, since: number, loopMs: number): number {
  return Math.max(0, now - since) % loopMs;
}

export interface Board {
  state: MatchState;
  enclosure: EnclosureResult;
  /** Steps from the castle, by tile, for sealed ground; -1 elsewhere. */
  flood: Int32Array;
  floodSteps: number;
}

export function board(picture: string, islands?: string): Board {
  const state = stateFromAscii(picture, undefined, islands);
  const enclosure = computeEnclosure(state);
  const { width: w } = state;
  const flood = new Int32Array(state.terrain.length).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < flood.length; i++) {
    if (state.structure[i] === Structure.Castle && enclosure.territory[i] !== 0) {
      flood[i] = 0;
      queue.push(i);
    }
  }
  let steps = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head] as number;
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (j < 0 || j >= flood.length || flood[j] !== -1 || enclosure.territory[j] === 0) continue;
      if (Math.abs((j % w) - (i % w)) > 1) continue;
      flood[j] = (flood[i] as number) + 1;
      steps = Math.max(steps, flood[j] as number);
      queue.push(j);
    }
  }
  return { state, enclosure, flood, floodSteps: steps };
}

/** A ring round a castle with one block missing; the piece goes in at `SEAL_GAP`. */
export const SEAL_OPEN = board(`
  ..........
  .,,,,,,,,.
  .,######,.
  .,#,,,,#,.
  .,#,@@,#,.
  .,#,@@,,,.
  .,#,,,,#,.
  .,######,.
  .,,,,,,,,.
  ..........
`);
export const SEAL_GAP = { x: 7, y: 5 };
export const SEAL_CLOSED = board(`
  ..........
  .,,,,,,,,.
  .,######,.
  .,#,,,,#,.
  .,#,@@,#,.
  .,#,@@,#,.
  .,#,,,,#,.
  .,######,.
  .,,,,,,,,.
  ..........
`);

/** The top-right corner joined only at a point: the sea gets in. */
export const CORNER_DIAGONAL = board(`
  ..........
  .,,,,,,,,.
  .,#####,,.
  .,#,,,,#,.
  .,#,@@,#,.
  .,#,@@,#,.
  .,######,.
  .,,,,,,,,.
  ..........
`);
/** The same with the corner turned: sealed. */
export const CORNER_TURNED = board(`
  ..........
  .,,,,,,,,.
  .,######,.
  .,#,,,,#,.
  .,#,@@,#,.
  .,#,@@,#,.
  .,######,.
  .,,,,,,,,.
  ..........
`);

/** A gun inside sealed ground and one outside it. */
export const GUNS = board(`
  ..............
  .,,,,,,,,,,,,.
  .,########,,,.
  .,#,,,,,,#,,,.
  .,#,@@,**#,**.
  .,#,@@,**#,**.
  .,#,,,,,,#,,,.
  .,########,,,.
  .,,,,,,,,,,,,.
  ..............
`);

/** An island of three castles, before one is chosen, and the ring the chosen one is given. */
export const CHOOSE_BARE = board(`
  ....................
  .,,,,,,,,,,,,,,,,,,.
  .,,,,,,,,,,,,,,,,,,.
  .,,@@,,,,,,,,,,@@,,.
  .,,@@,,,,,,,,,,@@,,.
  .,,,,,,,,,,,,,,,,,,.
  .,,,,,,,,@@,,,,,,,,.
  .,,,,,,,,@@,,,,,,,,.
  .,,,,,,,,,,,,,,,,,,.
  .,,,,,,,,,,,,,,,,,,.
  ....................
`);
export const CHOOSE_RING = board(`
  ....................
  .,,,,,,,,,,,,,,,,,,.
  .,,,,,,,,,,,,,,,,,,.
  .,,@@,,,,,,,,,,@@,,.
  .,,@@,,######,,@@,,.
  .,,,,,,#,,,,#,,,,,,.
  .,,,,,,#,@@,#,,,,,,.
  .,,,,,,#,@@,#,,,,,,.
  .,,,,,,#,,,,#,,,,,,.
  .,,,,,,######,,,,,,.
  ....................
`);
/** The castle chosen, by index in `state.castles`: the lower one, in the middle. */
export const CHOOSE_PICK = 2;

/** Two sealed castles, the crowned one with two guns and the other with one. */
export const CASTLES = board(`
  ......................
  .,,,,,,,,,,,,,,,,,,,,.
  .,########,,########,.
  .,#,,,,,,#,,#,,,,,,#,.
  .,#,@@,**#,,#,,@@,,#,.
  .,#,@@,**#,,#,,@@,,#,.
  .,#,**,,,#,,#,,,**,#,.
  .,#,**,,,#,,#,,,**,#,.
  .,#,,,,,,#,,#,,,,,,#,.
  .,########,,########,.
  .,,,,,,,,,,,,,,,,,,,,.
  ......................
`);

/**
 * A sealed ring with no room left for a gun: eight guns a tile apart round the castle, so no
 * two-by-two of free ground remains. (Guns touching would be read as one by `stateFromAscii`.)
 */
export const SKIP_FULL = board(`
  ..............
  .,,,,,,,,,,,,.
  .,##########,.
  .,#**,**,**#,.
  .,#**,**,**#,.
  .,#,,,,,,,,#,.
  .,#**,@@,**#,.
  .,#**,@@,**#,.
  .,#,,,,,,,,#,.
  .,#**,**,**#,.
  .,#**,**,**#,.
  .,##########,.
  .,,,,,,,,,,,,.
  ..............
`);
/** Where the page clicks, the ghost's top left: a free row between guns, where none fits. */
export const SKIP_CLICK = { x: 4, y: 5 };

/**
 * Two islands of one team, red's ring sealed and blue's open by a block; then the block laid
 * by red seals blue's castle, as teammates may.
 */
const TEAM_ISLANDS = `
  ....................
  .11111111..22222222.
  .11111111..22222222.
  .11111111..22222222.
  .11111111..22222222.
  .11111111..22222222.
  .11111111..22222222.
  .11111111..22222222.
  .11111111..22222222.
  ....................
`;
export const TEAM_OPEN = board(
  `
  ....................
  .,,,,,,,,..,,,,,,,,.
  .,######,..,######,.
  .,#,,,,#,..,#,,,,#,.
  .,#,@@,#,..,#,@@,#,.
  .,#,@@,#,..,#,@@,,,.
  .,#,,,,#,..,#,,,,#,.
  .,######,..,######,.
  .,,,,,,,,..,,,,,,,,.
  ....................
`,
  TEAM_ISLANDS,
);
export const TEAM_GAP = { x: 17, y: 5 };
export const TEAM_CLOSED = board(
  `
  ....................
  .,,,,,,,,..,,,,,,,,.
  .,######,..,######,.
  .,#,,,,#,..,#,,,,#,.
  .,#,@@,#,..,#,@@,#,.
  .,#,@@,#,..,#,@@,#,.
  .,#,,,,#,..,#,,,,#,.
  .,######,..,######,.
  .,,,,,,,,..,,,,,,,,.
  ....................
`,
  TEAM_ISLANDS,
);

/** Order in which the sea pours into a leaking ring, from the border, by tile. */
function seaOrder(b: Board): Int32Array {
  const { state } = b;
  const w = state.width;
  const h = state.height;
  const order = new Int32Array(state.terrain.length).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < order.length; i++) {
    const x = i % w;
    const y = (i - x) / w;
    if (state.terrain[i] !== Terrain.Land && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) {
      order[i] = 0;
      queue.push(i);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head] as number;
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (order[j] !== -1 || state.structure[j] === Structure.Wall) continue;
        if (state.structure[j] !== Structure.Empty) continue;
        order[j] = (order[i] as number) + 1;
        queue.push(j);
      }
    }
  }
  return order;
}
/**
 * The sea pouring in, shown only where it gets in: the open corner and the ring's inside,
 * which the turned corner seals. Washing the whole island outside the wall in water read
 * as the land flooding.
 */
const CORNER_SEA = ((): Int32Array => {
  const order = seaOrder(CORNER_DIAGONAL);
  const corner = 2 * CORNER_DIAGONAL.state.width + 7;
  return order.map((step, i) =>
    i === corner || (CORNER_TURNED.flood[i] as number) >= 0 ? step : -1,
  );
})();

// ----------------------------------------------------------------------- drawing

interface BoardLook {
  /** Tiles of sealed ground to show, by flood step; Infinity for all. */
  floodTo?: number;
  /** The one island `floodTo` holds back, every other's sealed ground shown whole. */
  floodIsland?: number;
  /** Tiles to leave out of the wall, by index. */
  missing?: ReadonlySet<number>;
  /** Water pouring in, by sea step, up to this one. */
  seaTo?: number;
  sea?: Int32Array;
  /** Guns to grey out, by index in `state.cannons`. */
  silent?: ReadonlySet<number>;
  /** How many of `state.cannons` to draw, in order; all by default. */
  guns?: number;
}

/** Fits a board into a box, returning the tile size and its top left. */
function fit(
  b: Board,
  x: number,
  y: number,
  w: number,
  h: number,
): { t: number; ox: number; oy: number } {
  const t = Math.floor(Math.min(w / b.state.width, h / b.state.height));
  return {
    t,
    ox: Math.round(x + (w - t * b.state.width) / 2),
    oy: Math.round(y + (h - t * b.state.height) / 2),
  };
}

function drawBoard(
  ctx: CanvasRenderingContext2D,
  b: Board,
  at: { t: number; ox: number; oy: number },
  look: BoardLook = {},
): void {
  const { state } = b;
  const { t, ox, oy } = at;
  const w = state.width;
  for (let i = 0; i < state.terrain.length; i++) {
    const x = i % w;
    const y = (i - x) / w;
    const px = ox + x * t;
    const py = oy + y * t;
    const land = state.terrain[i] === Terrain.Land;
    const colour = state.islandId[i] === 2 ? BLUE : RED;
    ctx.fillStyle = land ? colour.dark : pal.waterMid;
    ctx.globalAlpha = land ? 0.55 : 1;
    ctx.fillRect(px, py, t, t);
    ctx.globalAlpha = 1;
    if (!land) continue;
    const step = b.flood[i] as number;
    const held = look.floodIsland === undefined || state.islandId[i] === look.floodIsland;
    if (step >= 0 && step <= (held ? (look.floodTo ?? Infinity) : Infinity)) {
      ctx.fillStyle = colour.light;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(px, py, t, t);
      ctx.globalAlpha = 1;
    }
    const sea = look.sea?.[i] ?? -1;
    if (look.sea !== undefined && sea > 0 && sea <= (look.seaTo ?? -1)) {
      ctx.fillStyle = pal.waterShallow;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(px, py, t, t);
      ctx.globalAlpha = 1;
    }
    if (state.structure[i] === Structure.Wall && !look.missing?.has(i)) {
      ctx.fillStyle = colour.base;
      ctx.fillRect(px + 1, py + 1, t - 2, t - 2);
    }
  }
  for (const castle of state.castles) {
    const px = ox + castle.x * t;
    const py = oy + castle.y * t;
    const colour = castle.islandId === 2 ? BLUE : RED;
    ctx.fillStyle = colour.base;
    ctx.fillRect(px + 1, py + 1, castle.w * t - 2, castle.h * t - 2);
    ctx.fillStyle = colour.dark;
    ctx.fillRect(px + t * 0.6, py + t * 0.6, castle.w * t - t * 1.2, castle.h * t - t * 1.2);
  }
  state.cannons.forEach((cannon, k) => {
    if (k >= (look.guns ?? Infinity)) return;
    const cx = ox + (cannon.x + 1) * t;
    const cy = oy + (cannon.y + 1) * t;
    const silent = look.silent?.has(k) === true;
    const colour = state.islandId[cannon.y * w + cannon.x] === 2 ? BLUE : RED;
    ctx.fillStyle = silent ? pal.rockMid : colour.base;
    ctx.beginPath();
    ctx.arc(cx, cy, t * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = silent ? pal.rockDark : colour.dark;
    ctx.beginPath();
    ctx.arc(cx, cy, t * 0.4, 0, Math.PI * 2);
    ctx.fill();
    if (silent) {
      ctx.strokeStyle = BAD;
      ctx.lineWidth = Math.max(2, t * 0.15);
      ctx.beginPath();
      ctx.moveTo(cx - t * 0.8, cy + t * 0.8);
      ctx.lineTo(cx + t * 0.8, cy - t * 0.8);
      ctx.stroke();
    }
  });
}

/** A big tick or cross under a board, so the verdict needs no words. */
function verdict(
  ctx: CanvasRenderingContext2D,
  good: boolean,
  x: number,
  y: number,
  size: number,
): void {
  ctx.strokeStyle = good ? GOOD : BAD;
  ctx.lineWidth = Math.max(3, size * 0.18);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (good) {
    ctx.moveTo(x - size * 0.4, y);
    ctx.lineTo(x - size * 0.1, y + size * 0.3);
    ctx.lineTo(x + size * 0.45, y - size * 0.35);
  } else {
    ctx.moveTo(x - size * 0.35, y - size * 0.35);
    ctx.lineTo(x + size * 0.35, y + size * 0.35);
    ctx.moveTo(x + size * 0.35, y - size * 0.35);
    ctx.lineTo(x - size * 0.35, y + size * 0.35);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** The piece most shown, an L of three, at a tile size. */
function drawPiece(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  angle: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = RED.base;
  for (const [cx, cy] of [
    [-1, 0],
    [0, 0],
    [0, -1],
  ] as const) {
    ctx.fillRect(cx * t - t / 2 + 1, cy * t - t / 2 + 1, t - 2, t - 2);
  }
  ctx.restore();
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size: number,
  colour: string,
): void {
  ctx.fillStyle = colour;
  ctx.font = `700 ${Math.round(size)}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

/** The main castle's crown, over a castle of a board, and its top's centre for what goes above. */
function drawCrown(
  ctx: CanvasRenderingContext2D,
  castle: Castle,
  at: { t: number; ox: number; oy: number },
): { x: number; y: number } {
  const t = at.t;
  const cx = at.ox + (castle.x + castle.w / 2) * t;
  const cy = at.oy + castle.y * t - t * 0.4;
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.moveTo(cx - t * 0.7, cy + t * 0.3);
  ctx.lineTo(cx - t * 0.7, cy - t * 0.3);
  ctx.lineTo(cx - t * 0.35, cy);
  ctx.lineTo(cx, cy - t * 0.45);
  ctx.lineTo(cx + t * 0.35, cy);
  ctx.lineTo(cx + t * 0.7, cy - t * 0.3);
  ctx.lineTo(cx + t * 0.7, cy + t * 0.3);
  ctx.fill();
  return { x: cx, y: cy - t * 0.45 };
}

/** The mouse pointer, its tip at a point. */
function drawPointer(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const shape = [0, 0, 0, 1, 0.27, 0.76, 0.44, 1.1, 0.58, 1.04, 0.42, 0.7, 0.74, 0.7];
  ctx.beginPath();
  for (let i = 0; i < shape.length; i += 2) {
    const px = x + (shape[i] as number) * size;
    const py = y + (shape[i + 1] as number) * size;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.strokeStyle = pal.waterDeep;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
}

// ------------------------------------------------------------------------- pages

/** The mouse: left places and fires, right or the wheel turns, Esc pauses. */
const mousePage: HowToPage = {
  caption: 'howTo.mouse',
  loopMs: 4000,
  stillMs: 1000,
  draw(ctx, w, h, ms) {
    const cx = w * 0.32;
    const cy = h * 0.5;
    const mw = h * 0.42;
    const mh = h * 0.68;
    const left = ms < 2000;
    const pressed = ms % 2000 > 600 && ms % 2000 < 900;
    // The mouse, two buttons and a wheel between them.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(cx - mw / 2, cy - mh / 2, mw, mh, mw / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - mw / 2, cy - mh * 0.12);
    ctx.lineTo(cx + mw / 2, cy - mh * 0.12);
    ctx.moveTo(cx, cy - mh / 2);
    ctx.lineTo(cx, cy - mh * 0.12);
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    ctx.globalAlpha = pressed ? 0.95 : 0.45;
    ctx.beginPath();
    if (left) {
      ctx.moveTo(cx - 2, cy - mh * 0.14);
      ctx.lineTo(cx - mw / 2 + 2, cy - mh * 0.14);
      ctx.arc(cx, cy - mh / 2 + mw / 2, mw / 2 - 2, Math.PI, Math.PI * 1.5);
      ctx.lineTo(cx - 2, cy - mh / 2 + 2);
    } else {
      ctx.moveTo(cx + 2, cy - mh * 0.14);
      ctx.lineTo(cx + mw / 2 - 2, cy - mh * 0.14);
      ctx.arc(cx, cy - mh / 2 + mw / 2, mw / 2 - 2, 0, -Math.PI * 0.5, true);
      ctx.lineTo(cx + 2, cy - mh / 2 + 2);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = left ? INK : ACCENT;
    ctx.fillRect(cx - 3, cy - mh * 0.4, 6, mh * 0.18);
    // What it does: a piece dropping into place, or turning.
    const t = h * 0.11;
    const px = w * 0.7;
    const py = h * 0.5;
    if (left) {
      const fall = ease(span(ms % 2000, 600, 1000));
      ctx.globalAlpha = 0.25;
      drawPiece(ctx, px, py, t, 0);
      ctx.globalAlpha = 1;
      drawPiece(ctx, px, py - (1 - fall) * t * 2, t, 0);
    } else {
      const turn = ease(span(ms % 2000, 600, 1000));
      drawPiece(ctx, px, py, t, (Math.PI / 2) * turn);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, t * 2.1, -Math.PI * 0.4, Math.PI * 0.1);
      ctx.stroke();
    }
    // Esc, the one key: it pauses.
    const kx = w * 0.88;
    const ky = h * 0.84;
    ctx.strokeStyle = pal.rockMid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(kx - h * 0.09, ky - h * 0.06, h * 0.18, h * 0.12, 4);
    ctx.stroke();
    text(ctx, 'Esc', kx, ky, h * 0.06, pal.rockLight);
    text(ctx, '❚❚', kx - h * 0.17, ky, h * 0.06, pal.rockLight);
  },
};

/** The round: choose a castle, place cannons, fire, rebuild — ten times. */
const roundPage: HowToPage = {
  caption: 'howTo.round',
  loopMs: 4800,
  stillMs: 2500,
  draw(ctx, w, h, ms) {
    const lit = Math.floor(ms / 1200) % 4;
    const y = h * 0.45;
    const size = h * 0.2;
    const xs = [0.14, 0.38, 0.62, 0.86].map((f) => f * w);
    xs.forEach((x, k) => {
      ctx.globalAlpha = k === lit ? 1 : 0.35;
      ctx.strokeStyle = k === lit ? ACCENT : pal.rockMid;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      if (k === 0) {
        // A castle.
        ctx.fillStyle = RED.base;
        ctx.fillRect(x - size * 0.45, y - size * 0.35, size * 0.9, size * 0.8);
        for (let b = 0; b < 3; b++)
          ctx.fillRect(x - size * 0.45 + b * size * 0.35, y - size * 0.55, size * 0.2, size * 0.25);
      } else if (k === 1) {
        // A cannon.
        ctx.fillStyle = RED.base;
        ctx.beginPath();
        ctx.arc(x, y + size * 0.1, size * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = RED.dark;
        ctx.save();
        ctx.translate(x, y + size * 0.1);
        ctx.rotate(-Math.PI / 4);
        ctx.fillRect(-size * 0.1, -size * 0.75, size * 0.2, size * 0.6);
        ctx.restore();
      } else if (k === 2) {
        // A cannonball on its arc.
        ctx.strokeStyle = INK;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(x - size * 0.6, y + size * 0.4);
        ctx.quadraticCurveTo(x, y - size * 0.8, x + size * 0.6, y + size * 0.4);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(x + size * 0.15, y - size * 0.15, size * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Wall blocks.
        ctx.fillStyle = RED.base;
        for (let b = 0; b < 3; b++)
          ctx.fillRect(x - size * 0.6 + b * size * 0.42, y - size * 0.2, size * 0.36, size * 0.36);
        ctx.fillRect(x - size * 0.6, y + size * 0.2, size * 0.36, size * 0.36);
      }
      ctx.globalAlpha = 1;
      if (k < 3) {
        ctx.strokeStyle = pal.rockMid;
        ctx.lineWidth = 2;
        ctx.beginPath();
        const tip = xs[k + 1]! - size * 0.9;
        ctx.moveTo(x + size * 0.9, y);
        ctx.lineTo(tip, y);
        ctx.moveTo(tip - size * 0.18, y - size * 0.15);
        ctx.lineTo(tip, y);
        ctx.lineTo(tip - size * 0.18, y + size * 0.15);
        ctx.stroke();
      }
    });
    // Back round again, ten times.
    ctx.strokeStyle = pal.rockMid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const top = y + size * 0.95;
    ctx.moveTo(xs[3]!, top);
    ctx.lineTo(xs[3]!, h * 0.85);
    ctx.lineTo(w / 2 + h * 0.12, h * 0.85);
    ctx.moveTo(w / 2 - h * 0.12, h * 0.85);
    ctx.lineTo(xs[0]!, h * 0.85);
    ctx.lineTo(xs[0]!, top);
    ctx.moveTo(xs[0]! - size * 0.15, top + size * 0.18);
    ctx.lineTo(xs[0]!, top);
    ctx.lineTo(xs[0]! + size * 0.15, top + size * 0.18);
    ctx.stroke();
    text(ctx, '×10', w / 2, h * 0.85, h * 0.09, ACCENT);
  },
};

/** The blocks of the chosen castle's ring in the order they go up: round from the top. */
const CHOOSE_WALL = ((): readonly number[] => {
  const { state } = CHOOSE_RING;
  const castle = state.castles[CHOOSE_PICK]!;
  const cx = castle.x + castle.w / 2;
  const cy = castle.y + castle.h / 2;
  const angle = (i: number): number => {
    const x = (i % state.width) + 0.5 - cx;
    const y = Math.floor(i / state.width) + 0.5 - cy;
    return (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
  };
  const walls = [...state.structure.keys()].filter((i) => state.structure[i] === Structure.Wall);
  return walls.sort((a, b) => angle(a) - angle(b));
})();

/** Where the pointer is, by the castle it rests on: two looked at, then the one chosen. */
const CHOOSE_PATH: readonly (readonly [ms: number, castle: number])[] = [
  [0, 0],
  [700, 0],
  [1200, 1],
  [1700, 1],
  [2200, CHOOSE_PICK],
];

/**
 * Choosing a castle at the start, and again after a continue: the pointer weighs two, settles on
 * the third and clicks; its ring goes up block by block, it is crowned, and its ground floods.
 */
const choosePage: HowToPage = {
  caption: 'howTo.choose',
  loopMs: 5600,
  stillMs: 4600,
  draw(ctx, w, h, ms) {
    const at = fit(CHOOSE_RING, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    const castles = CHOOSE_RING.state.castles;
    const centre = (k: number): { x: number; y: number } => {
      const c = castles[k]!;
      return { x: at.ox + (c.x + c.w / 2) * at.t, y: at.oy + (c.y + c.h / 2) * at.t };
    };
    const picked = ms >= 2500;
    const built = Math.floor(span(ms, 2500, 3500) * CHOOSE_WALL.length);
    drawBoard(ctx, picked ? CHOOSE_RING : CHOOSE_BARE, at, {
      missing: new Set(CHOOSE_WALL.slice(built)),
      floodTo: ms < 3600 ? -1 : span(ms, 3600, 4400) * CHOOSE_RING.floodSteps,
    });
    // The pointer, resting on a castle or on its way to the next.
    let stop = 0;
    while (stop + 1 < CHOOSE_PATH.length && ms >= CHOOSE_PATH[stop + 1]![0]) stop++;
    const [from, castle] = CHOOSE_PATH[stop]!;
    const ahead = CHOOSE_PATH[stop + 1];
    let { x, y } = centre(castle);
    const moving = ahead !== undefined && ahead[1] !== castle;
    if (moving) {
      const to = centre(ahead[1]);
      const f = ease(span(ms, from, ahead[0]));
      x += (to.x - x) * f;
      y += (to.y - y) * f;
    }
    if (!moving && built < CHOOSE_WALL.length) {
      // The castle under the pointer outlined, pressed in as it is clicked.
      const c = castles[castle]!;
      const click = ms > 2300 && ms < 2500;
      const inset = click ? at.t * 0.25 : -at.t * 0.2;
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      ctx.strokeRect(
        at.ox + c.x * at.t + inset,
        at.oy + c.y * at.t + inset,
        c.w * at.t - inset * 2,
        c.h * at.t - inset * 2,
      );
    }
    const crown = ease(span(ms, 3500, 3900));
    if (crown > 0) {
      ctx.globalAlpha = crown;
      drawCrown(ctx, castles[CHOOSE_PICK]!, at);
      ctx.globalAlpha = 1;
    }
    drawPointer(ctx, x + at.t * 0.3, y + at.t * 0.3, at.t * 1.1);
  },
};

const gapIndex = SEAL_GAP.y * SEAL_OPEN.state.width + SEAL_GAP.x;

/** Close the wall round a castle: the last piece drops in, the ground floods. */
const sealPage: HowToPage = {
  caption: 'howTo.seal',
  loopMs: 4500,
  stillMs: 3200,
  draw(ctx, w, h, ms) {
    const at = fit(SEAL_CLOSED, w * 0.15, h * 0.04, w * 0.7, h * 0.92);
    const fall = ease(span(ms, 700, 1200));
    const landed = ms >= 1200;
    const b = landed ? SEAL_CLOSED : SEAL_OPEN;
    drawBoard(ctx, b, at, {
      floodTo: landed ? span(ms, 1300, 2600) * SEAL_CLOSED.floodSteps : -1,
      missing: landed ? new Set() : new Set([gapIndex]),
    });
    if (!landed) {
      // The block falling into the gap from above.
      const x = at.ox + SEAL_GAP.x * at.t;
      const y = at.oy + (SEAL_GAP.y - 3 * (1 - fall)) * at.t;
      ctx.fillStyle = RED.base;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(x + 1, y + 1, at.t - 2, at.t - 2);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      ctx.strokeRect(
        at.ox + SEAL_GAP.x * at.t + 1,
        at.oy + SEAL_GAP.y * at.t + 1,
        at.t - 2,
        at.t - 2,
      );
    }
  },
};

/** Walls must turn their corners: a join at a point lets the sea in. */
const cornerPage: HowToPage = {
  caption: 'howTo.corners',
  loopMs: 4000,
  stillMs: 2600,
  draw(ctx, w, h, ms) {
    const left = fit(CORNER_DIAGONAL, w * 0.03, h * 0.02, w * 0.45, h * 0.78);
    const right = fit(CORNER_TURNED, w * 0.52, h * 0.02, w * 0.45, h * 0.78);
    const maxSea = Math.max(...CORNER_SEA);
    const firstSea = Math.min(...[...CORNER_SEA].filter((s) => s >= 0));
    drawBoard(ctx, CORNER_DIAGONAL, left, {
      sea: CORNER_SEA,
      seaTo: firstSea + span(ms, 400, 2400) * (maxSea - firstSea),
      floodTo: -1,
    });
    drawBoard(ctx, CORNER_TURNED, right, {
      floodTo: span(ms, 400, 1800) * CORNER_TURNED.floodSteps,
    });
    // Ring the two corners being compared.
    for (const [b, at] of [
      [CORNER_DIAGONAL, left],
      [CORNER_TURNED, right],
    ] as const) {
      void b;
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(at.ox + 7.5 * at.t, at.oy + 2.5 * at.t, at.t * 1.3, 0, Math.PI * 2);
      ctx.stroke();
    }
    verdict(ctx, false, w * 0.25, h * 0.89, h * 0.13);
    verdict(ctx, true, w * 0.75, h * 0.89, h * 0.13);
  },
};

/**
 * The island zoom (`islandZoom.ts`): the magnifier on the corner of the player's island is
 * pressed, and the island grows to fill the picture; pressed again, the whole map comes back.
 */
const zoomPage: HowToPage = {
  caption: 'howTo.zoom',
  loopMs: 4600,
  stillMs: 2400,
  draw(ctx, w, h, ms) {
    const whole = fit(TEAM_OPEN, w * 0.03, h * 0.04, w * 0.94, h * 0.92);
    // The red island and a tile of sea round it, tiles 0 to 9, fitted to the picture.
    const t = Math.min((w * 0.94) / 10, (h * 0.92) / 10);
    const close = { t, ox: (w - 10 * t) / 2, oy: (h - 10 * t) / 2 };
    const f = ease(span(ms, 900, 1500)) * (1 - ease(span(ms, 3400, 4000)));
    const at = {
      t: whole.t * (close.t / whole.t) ** f,
      ox: whole.ox + (close.ox - whole.ox) * f,
      oy: whole.oy + (close.oy - whole.oy) * f,
    };
    drawBoard(ctx, TEAM_OPEN, at, { floodTo: TEAM_OPEN.floodSteps });
    // The magnifier, on the island's bottom-right corner, lit while pressed.
    const pressed = (ms > 700 && ms < 950) || (ms > 3200 && ms < 3450);
    const zoomedIn = ms >= 950 && ms < 3450;
    const r = h * 0.07;
    const cx = Math.min(at.ox + 9 * at.t, w - r - 4);
    const cy = Math.min(at.oy + 9 * at.t, h - r - 4);
    ctx.fillStyle = '#0e111a';
    ctx.strokeStyle = pressed ? ACCENT : INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = pressed ? ACCENT : INK;
    ctx.beginPath();
    ctx.arc(cx - r * 0.12, cy - r * 0.12, r * 0.42, 0, Math.PI * 2);
    ctx.moveTo(cx + r * 0.2, cy + r * 0.2);
    ctx.lineTo(cx + r * 0.55, cy + r * 0.55);
    ctx.moveTo(cx - r * 0.34, cy - r * 0.12);
    ctx.lineTo(cx + r * 0.1, cy - r * 0.12);
    if (!zoomedIn) {
      ctx.moveTo(cx - r * 0.12, cy - r * 0.34);
      ctx.lineTo(cx - r * 0.12, cy + r * 0.1);
    }
    ctx.stroke();
  },
};

/** Guns fire only from sealed ground: the one outside it greyed and struck through. */
const gunsPage: HowToPage = {
  caption: 'howTo.guns',
  loopMs: 2400,
  stillMs: 900,
  draw(ctx, w, h, ms) {
    const at = fit(GUNS, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    const silent = new Set(GUNS.enclosure.cannonActive.flatMap((on, k) => (on ? [] : [k])));
    drawBoard(ctx, GUNS, at, { silent });
    // The live gun fires: a ball arcing up and away, off the board.
    GUNS.state.cannons.forEach((cannon, k) => {
      if (silent.has(k)) return;
      const t = span(ms, 300, 1500);
      if (t <= 0 || t >= 1) return;
      const x0 = at.ox + (cannon.x + 1) * at.t;
      const y0 = at.oy + (cannon.y + 1) * at.t;
      const x = x0 + t * at.t * 3;
      const y = y0 - Math.sin(Math.PI * t) * at.t * 3.5 - t * at.t * 3;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x, y, at.t * 0.3, 0, Math.PI * 2);
      ctx.fill();
      if (t < 0.2) {
        ctx.fillStyle = ACCENT;
        ctx.globalAlpha = 1 - t * 5;
        ctx.beginPath();
        ctx.arc(x0, y0, at.t * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
  },
};

/**
 * Every sealed castle earns guns for the next round, the crowned one two (`firstCastleReward`)
 * and every other one (`perAdditionalCastleReward`): the counts rise over the castles, then
 * the guns stand on the sealed ground, the crowned castle's two first.
 */
const castlesPage: HowToPage = {
  caption: 'howTo.castles',
  loopMs: 4400,
  stillMs: 3200,
  draw(ctx, w, h, ms) {
    const at = fit(CASTLES, w * 0.04, h * 0.1, w * 0.92, h * 0.88);
    const appear = [1700, 2000, 2500];
    const shown = appear.filter((from) => ms >= from).length;
    drawBoard(ctx, CASTLES, at, { guns: shown });
    // A flash round each gun as it is placed.
    CASTLES.state.cannons.forEach((cannon, k) => {
      const flash = span(ms, appear[k] as number, (appear[k] as number) + 400);
      if (flash <= 0 || flash >= 1) return;
      ctx.strokeStyle = ACCENT;
      ctx.globalAlpha = 1 - flash;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        at.ox + (cannon.x + 1) * at.t,
        at.oy + (cannon.y + 1) * at.t,
        at.t * (0.9 + flash),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
    const [crowned, other] = CASTLES.state.castles as [Castle, Castle];
    const top = drawCrown(ctx, crowned, at);
    ctx.globalAlpha = ease(span(ms, 300, 800));
    text(ctx, '+2', top.x, top.y - at.t * 0.8, at.t * 1.1, ACCENT);
    ctx.globalAlpha = ease(span(ms, 1000, 1500));
    const ox = at.ox + (other.x + other.w / 2) * at.t;
    text(ctx, '+1', ox, at.oy + other.y * at.t - at.t * 1.2, at.t * 1.1, ACCENT);
    ctx.globalAlpha = 1;
  },
};

/** Refused cannon clicks in a row that give up the cannons left (PLAN §11 item 16). */
const SKIP_AFTER = defaultRuleset.cannons.skipAfterMisses;
/** When the page's clicks land, and how long the outcome is held after the last. */
const SKIP_FIRST_CLICK = 700;
const SKIP_CLICK_GAP = 450;

/**
 * Skipping the cannons left (`cannons.skipAfterMisses`): a full ring, two cannons still to place,
 * and the cursor clicking where none fits. Each refusal lights a pip of the meter the game shows
 * by the cursor (`skipMeterHtml`), hidden until the first, as in play; at the last the two
 * cannons left are given up.
 */
function skipPage(limit: number): HowToPage {
  const clicks = Array.from({ length: limit }, (_, k) => SKIP_FIRST_CLICK + k * SKIP_CLICK_GAP);
  const done = clicks[limit - 1] as number;
  return {
    caption: 'howTo.skip',
    params: { n: limit },
    loopMs: done + 3200,
    stillMs: done + 900,
    draw(ctx, w, h, ms) {
      const at = fit(SKIP_FULL, w * 0.04, h * 0.04, w * 0.56, h * 0.92);
      drawBoard(ctx, SKIP_FULL, at);
      const made = clicks.filter((click) => ms >= click).length;
      const skipped = made >= limit;
      // The ghost where no cannon fits, red, flashing with each refused click; gone once the
      // phase is over.
      const gx = at.ox + SKIP_CLICK.x * at.t;
      const gy = at.oy + SKIP_CLICK.y * at.t;
      if (!skipped) {
        const flash = clicks.some((click) => ms >= click && ms < click + 180);
        ctx.fillStyle = BAD;
        ctx.globalAlpha = flash ? 0.6 : 0.3;
        ctx.fillRect(gx, gy, at.t * 2, at.t * 2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = BAD;
        ctx.lineWidth = 2;
        ctx.strokeRect(gx, gy, at.t * 2, at.t * 2);
      }
      drawPointer(ctx, gx + at.t * 1.2, gy + at.t * 1.2, at.t * 1.6);
      // Beside the board, the cannons still to place, and under them the meter.
      const px = w * 0.66;
      const r = h * 0.06;
      const gone = ease(span(ms, done, done + 500));
      for (let k = 0; k < 2; k++) {
        const x = px + r + k * r * 2.6;
        const y = h * 0.36;
        ctx.globalAlpha = 1 - gone * 0.75;
        drawGun(ctx, x, y, r);
        ctx.globalAlpha = 1;
        if (gone > 0) {
          ctx.strokeStyle = BAD;
          ctx.lineWidth = Math.max(2, r * 0.2);
          ctx.beginPath();
          ctx.moveTo(x - r * gone, y + r * gone);
          ctx.lineTo(x + r * gone, y - r * gone);
          ctx.stroke();
        }
      }
      if (made === 0) return;
      const my = h * 0.58;
      const s = r * 1.1;
      ctx.fillStyle = skipped ? BAD : INK;
      ctx.beginPath();
      for (const dx of [0, s * 0.75]) {
        ctx.moveTo(px + dx, my - s / 2);
        ctx.lineTo(px + dx + s * 0.75, my);
        ctx.lineTo(px + dx, my + s / 2);
        ctx.closePath();
      }
      ctx.fill();
      const pip = r * 0.32;
      for (let k = 0; k < limit; k++) {
        const x = px + s * 1.9 + pip + k * pip * 2.8;
        ctx.beginPath();
        ctx.arc(x, my, pip, 0, Math.PI * 2);
        if (k < made) {
          ctx.fillStyle = BAD;
          ctx.fill();
        } else {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
  };
}

/**
 * Teams: red lays the block that seals blue's castle — it lands in blue, a block belonging to
 * the island it is laid on — and the ground it seals counts for one score, joined over the two
 * islands beside one pool of lives.
 */
const teamsPage: HowToPage = {
  caption: 'howTo.teams',
  loopMs: 4600,
  stillMs: 3400,
  draw(ctx, w, h, ms) {
    const at = fit(TEAM_CLOSED, w * 0.03, h * 0.24, w * 0.94, h * 0.74);
    const landed = ms >= 1500;
    drawBoard(ctx, landed ? TEAM_CLOSED : TEAM_OPEN, at, {
      floodIsland: 2,
      floodTo: landed ? span(ms, 1600, 2600) * TEAM_CLOSED.floodSteps : -1,
    });
    if (!landed) {
      // Red's block, from over red's island across to the gap in blue's ring.
      const f = ease(span(ms, 300, 1500));
      const x = at.ox + (4 + (TEAM_GAP.x - 4) * f) * at.t;
      const y = at.oy + (TEAM_GAP.y * f - Math.sin(Math.PI * f) * 2.5) * at.t;
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      ctx.strokeRect(
        at.ox + TEAM_GAP.x * at.t + 1,
        at.oy + TEAM_GAP.y * at.t + 1,
        at.t - 2,
        at.t - 2,
      );
      ctx.fillStyle = RED.base;
      ctx.fillRect(x + 1, y + 1, at.t - 2, at.t - 2);
    }
    // One score and one pool of lives, joined over both islands.
    const redX = at.ox + 5 * at.t;
    const blueX = at.ox + 15 * at.t;
    const top = h * 0.17;
    ctx.strokeStyle = pal.rockMid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(redX, at.oy - 4);
    ctx.lineTo(redX, top);
    ctx.lineTo(blueX, top);
    ctx.lineTo(blueX, at.oy - 4);
    ctx.stroke();
    const score = Math.round(80 + 36 * ease(span(ms, 2000, 2800)));
    text(ctx, String(score), w * 0.42, h * 0.08, h * 0.09, INK);
    ctx.fillStyle = INK;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(w * 0.55 + k * h * 0.07, h * 0.08, h * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }
    const rise = span(ms, 1700, 2700);
    if (rise > 0 && rise < 1) {
      ctx.globalAlpha = 1 - rise;
      text(ctx, '+36', blueX, at.oy + 4.5 * at.t - rise * at.t * 4, h * 0.08, ACCENT);
      ctx.globalAlpha = 1;
    }
  },
};

/**
 * A gun as the pages draw one, a disc in the player's colour, and a special tower as the game
 * badges one: a dark disc with its emblem (`towerIcons.ts`) and a pip a cannon it cost.
 */
function drawGun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = RED.base;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = RED.dark;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.47, 0, Math.PI * 2);
  ctx.fill();
}

function drawTower(
  ctx: CanvasRenderingContext2D,
  kind: SpecialKind,
  cost: number,
  x: number,
  y: number,
  r: number,
): void {
  ctx.fillStyle = '#0a0a12';
  ctx.strokeStyle = RED.light;
  ctx.lineWidth = Math.max(2, r * 0.1);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const size = r * 2 * 0.68;
  ctx.fillStyle = RED.light;
  for (const part of EMBLEMS[kind]) {
    ctx.beginPath();
    for (let i = 0; i < part.length; i += 2) {
      const px = x - size / 2 + (part[i] as number) * size;
      const py = y - size / 2 + (part[i + 1] as number) * size;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.fill();
  }
  const gap = r * 0.5;
  for (let k = 0; k < cost; k++) {
    ctx.beginPath();
    ctx.arc(x + (k - (cost - 1) / 2) * gap, y + r * 1.35, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The towers in turn, at both costs between them. */
const TOWER_ROUND: readonly { kind: SpecialKind; cost: number }[] = [
  { kind: 'bertha', cost: 3 },
  { kind: 'architect', cost: 2 },
  { kind: 'lightning', cost: 2 },
  { kind: 'biggest', cost: 3 },
  { kind: 'laser', cost: 2 },
  { kind: 'frost', cost: 3 },
  { kind: 'lullaby', cost: 2 },
  { kind: 'subwoofer', cost: 3 },
  { kind: 'drone', cost: 2 },
  { kind: 'fortified', cost: 3 },
  { kind: 'firering', cost: 2 },
  { kind: 'haunted', cost: 3 },
];
const TOWER_MS = 3000;

/**
 * Special towers, where the table plays them: two or three cannons draw together and become
 * one tower, each in turn. What each does is told in the tower menu, where it is
 * chosen, so not here.
 */
const towersPage: HowToPage = {
  caption: 'howTo.towers',
  loopMs: TOWER_MS * TOWER_ROUND.length,
  stillMs: 2500,
  draw(ctx, w, h, ms) {
    const { kind, cost } = TOWER_ROUND[Math.floor(ms / TOWER_MS)] as (typeof TOWER_ROUND)[number];
    const at = ms % TOWER_MS;
    const cx = w * 0.5;
    const cy = h * 0.45;
    const r = h * 0.1;
    const merge = ease(span(at, 900, 1700));
    ctx.globalAlpha = 1 - span(at, 1300, 1700);
    for (let k = 0; k < cost; k++) {
      const x = cx + (k - (cost - 1) / 2) * r * 2.8 * (1 - merge);
      drawGun(ctx, x, cy, r);
    }
    ctx.globalAlpha = 1;
    const grow = ease(span(at, 1500, 2100));
    if (grow > 0) {
      ctx.globalAlpha = grow;
      drawTower(ctx, kind, cost, cx, cy, r * (1.1 + 0.4 * grow));
      ctx.globalAlpha = 1;
    }
  },
};

/** The mouse, its right button lit while `pressed`. */
function drawMouse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  mh: number,
  pressed: boolean,
): void {
  const mw = mh * 0.62;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(cx - mw / 2, cy - mh / 2, mw, mh, mw / 2);
  ctx.moveTo(cx - mw / 2, cy - mh * 0.12);
  ctx.lineTo(cx + mw / 2, cy - mh * 0.12);
  ctx.moveTo(cx, cy - mh / 2);
  ctx.lineTo(cx, cy - mh * 0.12);
  ctx.stroke();
  ctx.fillStyle = ACCENT;
  ctx.globalAlpha = pressed ? 0.95 : 0.45;
  ctx.beginPath();
  ctx.moveTo(cx + 2, cy - mh * 0.14);
  ctx.lineTo(cx + mw / 2 - 2, cy - mh * 0.14);
  ctx.arc(cx, cy - mh / 2 + mw / 2, mw / 2 - 2, 0, -Math.PI * 0.5, true);
  ctx.lineTo(cx + 2, cy - mh / 2 + 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * In the cannon phase the next click places the player's tower while they may buy it, and the right
 * button switches it to a cannon and back, as the hint beside the cursor says: the ghost's square
 * holds the tower, then a gun, then the tower again.
 */
const switchPage: HowToPage = {
  caption: 'howTo.towerSwitch',
  loopMs: 4000,
  stillMs: 2000,
  draw(ctx, w, h, ms) {
    const pressed = (ms > 800 && ms < 1100) || (ms > 2800 && ms < 3100);
    drawMouse(ctx, w * 0.24, h * 0.5, h * 0.5, pressed);
    // A patch of the player's sealed ground, and the ghost's square on it.
    const t = h * 0.12;
    const gx = w * 0.64;
    const gy = h * 0.5;
    ctx.fillStyle = RED.dark;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(gx - t * 2.5, gy - t * 2.5, t * 5, t * 5);
    ctx.fillStyle = RED.light;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(gx - t * 2.5, gy - t * 2.5, t * 5, t * 5);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = GOOD;
    ctx.lineWidth = Math.max(2, t * 0.12);
    ctx.fillStyle = GOOD;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(gx - t, gy - t, t * 2, t * 2);
    ctx.globalAlpha = 1;
    ctx.strokeRect(gx - t, gy - t, t * 2, t * 2);
    const tower = !(ms >= 1100 && ms < 3100);
    if (tower) drawTower(ctx, 'bertha', 3, gx, gy - t * 0.15, t * 0.75);
    else drawGun(ctx, gx, gy, t * 0.8);
    // The hint beside it: a turning arrow, and what a right click would switch to.
    const hx = gx + t * 2.1;
    const hy = gy - t * 1.6;
    text(ctx, '\u21BB', hx, hy, t * 0.8, ACCENT);
    if (tower) drawGun(ctx, hx + t * 0.85, hy, t * 0.32);
    else drawTower(ctx, 'bertha', 3, hx + t * 0.85, hy - t * 0.08, t * 0.32);
  },
};

/** Click to fire: a ball arcs onto an opponent's wall and one block breaks out. */
export const COMBAT = board(
  `
  ..............
  .,,,,,..,,,,,.
  .,,,,,..,#,,,.
  .,**,,..,#,,,.
  .,**,,..,#,,,.
  .,,,,,..,#,,,.
  .,,,,,..,,,,,.
  ..............
`,
  `
  ..............
  ........22222.
  ........22222.
  ........22222.
  ........22222.
  ........22222.
  ........22222.
  ..............
`,
);
export const COMBAT_TARGET = { x: 9, y: 3 };
const combatPage: HowToPage = {
  caption: 'howTo.fire',
  loopMs: 3600,
  stillMs: 1900,
  draw(ctx, w, h, ms) {
    const at = fit(COMBAT, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    const hit = ms >= 1700;
    const target = COMBAT_TARGET.y * COMBAT.state.width + COMBAT_TARGET.x;
    drawBoard(ctx, COMBAT, at, { missing: hit ? new Set([target]) : new Set() });
    const tx = at.ox + (COMBAT_TARGET.x + 0.5) * at.t;
    const ty = at.oy + (COMBAT_TARGET.y + 0.5) * at.t;
    // The cursor on the target, then the click.
    const click = ms > 300 && ms < 600;
    ctx.strokeStyle = click ? ACCENT : INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, at.t * (click ? 0.6 : 0.8), 0, Math.PI * 2);
    ctx.moveTo(tx - at.t, ty);
    ctx.lineTo(tx + at.t, ty);
    ctx.moveTo(tx, ty - at.t);
    ctx.lineTo(tx, ty + at.t);
    ctx.stroke();
    // The ball on its way.
    const flight = span(ms, 500, 1700);
    if (flight > 0 && flight < 1) {
      const x0 = at.ox + 3 * at.t;
      const y0 = at.oy + 4 * at.t;
      const x = x0 + (tx - x0) * flight;
      const y = y0 + (ty - y0) * flight - Math.sin(Math.PI * flight) * at.t * 3;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x, y, at.t * 0.3 * (1 + 0.5 * Math.sin(Math.PI * flight)), 0, Math.PI * 2);
      ctx.fill();
    }
    // The block breaking out: a flash and pieces flying.
    const burst = span(ms, 1700, 2500);
    if (burst > 0 && burst < 1) {
      ctx.fillStyle = ACCENT;
      ctx.globalAlpha = 1 - burst;
      ctx.beginPath();
      ctx.arc(tx, ty, at.t * (0.5 + burst), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = BLUE.base;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const d = at.t * 1.6 * burst;
        ctx.fillRect(
          tx + Math.cos(a) * d - at.t * 0.15,
          ty + Math.sin(a) * d - at.t * 0.15 + burst * burst * at.t,
          at.t * 0.3,
          at.t * 0.3,
        );
      }
    }
  },
};

/** Score and lives: sealed ground and its guns score; a ring left open costs a life. */
const scorePage: HowToPage = {
  caption: 'howTo.score',
  loopMs: 4400,
  stillMs: 3000,
  draw(ctx, w, h, ms) {
    const left = fit(SEAL_CLOSED, w * 0.02, h * 0.18, w * 0.46, h * 0.64);
    const right = fit(SEAL_OPEN, w * 0.52, h * 0.18, w * 0.46, h * 0.64);
    drawBoard(ctx, SEAL_CLOSED, left);
    drawBoard(ctx, SEAL_OPEN, right, { missing: new Set([gapIndex]), floodTo: -1 });
    // Points rising off the sealed ring into the score.
    const rise = span(ms, 300, 1500);
    const score = Math.round(60 + 64 * ease(span(ms, 900, 1800)));
    text(ctx, String(score), w * 0.25, h * 0.09, h * 0.1, INK);
    if (rise > 0 && rise < 1) {
      ctx.globalAlpha = 1 - rise;
      text(ctx, '+64', w * 0.25, h * 0.5 - rise * h * 0.35, h * 0.08, ACCENT);
      ctx.globalAlpha = 1;
    }
    // Lives under the open ring: the last of three goes dark, with a flash of red.
    const lost = ms >= 2000;
    for (let k = 0; k < 3; k++) {
      const x = w * 0.75 + (k - 1) * h * 0.09;
      const y = h * 0.09;
      const on = k < 2 || !lost;
      ctx.fillStyle = on ? INK : 'transparent';
      ctx.strokeStyle = on ? INK : BAD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, h * 0.03, 0, Math.PI * 2);
      if (on) ctx.fill();
      ctx.stroke();
    }
    const flash = span(ms, 2000, 2700);
    if (flash > 0 && flash < 1) {
      ctx.strokeStyle = BAD;
      ctx.globalAlpha = 1 - flash;
      ctx.lineWidth = 4;
      ctx.strokeRect(
        right.ox,
        right.oy,
        right.t * SEAL_OPEN.state.width,
        right.t * SEAL_OPEN.state.height,
      );
      ctx.globalAlpha = 1;
    }
    verdict(ctx, true, w * 0.25, h * 0.92, h * 0.11);
    verdict(ctx, false, w * 0.75, h * 0.92, h * 0.11);
  },
};

/**
 * Tournaments (ARCHIVE 13w): a bracket of eight, the player's team in blue winning
 * its way along to the final, each other match's winner going on in grey, the cup lit last.
 */
const tournamentPage: HowToPage = {
  caption: 'howTo.tournament',
  loopMs: 5200,
  stillMs: 4200,
  draw(ctx, w, h, ms) {
    const rounds = [8, 4, 2, 1];
    const boxW = w * 0.14;
    const boxH = h * 0.075;
    const columnX = (r: number): number => w * (0.06 + r * 0.24);
    const rowY = (r: number, i: number): number => {
      const n = rounds[r] as number;
      return h * 0.1 + ((i + 0.5) * (h * 0.8)) / n;
    };
    // The player's team is the third of the first round; it wins every match.
    const mine = (r: number): number => Math.floor(2 / 2 ** r);
    // A round's winners come in one after the other, the player's last of all.
    const reached = (r: number): number => span(ms, 600 + (r - 1) * 1200, 1300 + (r - 1) * 1200);
    rounds.forEach((n, r) => {
      for (let i = 0; i < n; i++) {
        const x = columnX(r);
        const y = rowY(r, i);
        const shown = r === 0 ? 1 : reached(r);
        if (r > 0) {
          // The lines from the two boxes of the round before.
          ctx.strokeStyle = INK;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 2;
          for (const from of [2 * i, 2 * i + 1]) {
            ctx.beginPath();
            ctx.moveTo(columnX(r - 1) + boxW, rowY(r - 1, from));
            ctx.lineTo(x - w * 0.03, rowY(r - 1, from));
            ctx.lineTo(x - w * 0.03, y);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        if (shown <= 0) continue;
        const ours = i === mine(r);
        ctx.globalAlpha = shown;
        ctx.fillStyle = ours ? BLUE.base : 'rgba(255,255,255,0.18)';
        ctx.fillRect(x, y - boxH / 2, boxW, boxH);
        if (ours) {
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y - boxH / 2, boxW, boxH);
        }
        ctx.globalAlpha = 1;
      }
    });
    // The cup over the final, once the player's team is in it and has won it.
    const cup = span(ms, 4000, 4600);
    if (cup > 0) {
      ctx.globalAlpha = cup;
      text(ctx, '\u{1F3C6}', columnX(3) + boxW / 2, rowY(3, 0) - h * 0.14, h * 0.13, ACCENT);
      ctx.globalAlpha = 1;
    }
  },
};

// ---------------------------------------------------------------------- campaign

/**
 * The campaign's pages (docs/CAMPAIGN.md CA13): the fleet and how to hit it, which ship first,
 * the soldiers, and what clears a level. Ships and soldiers drawn as the plain campaign layer
 * draws them, in the art config's colours, the same in every look (§14.2).
 */
const FLEET_ART = art.campaign;

/** A ring by the coast, two guns in it, the sea to the right. */
export const COAST = board(`
  ,,,,,,,,,,......
  ,########,......
  ,#,,,,,,#,......
  ,#,@@,**#,......
  ,#,@@,**#,......
  ,#,,,,,,#,......
  ,########,......
  ,,,,,,,,,,......
  ,,,,,,,,,,......
`);

/** A ship of a kind, its middle at a point, sailing `angle` from up, sunk by `sink` (0 to 1). */
function drawShip(
  ctx: CanvasRenderingContext2D,
  kind: 'raider' | 'transport' | 'frostship',
  x: number,
  y: number,
  t: number,
  angle = 0,
  sink = 0,
): void {
  const long = t * 1.8 * FLEET_ART.lengths[kind];
  const wide = t * 0.9;
  ctx.save();
  ctx.translate(x, y + sink * t * 0.4);
  ctx.rotate(angle + sink * 0.5);
  ctx.globalAlpha = 1 - sink;
  ctx.fillStyle = FLEET_ART.hull;
  ctx.beginPath();
  ctx.moveTo(0, -long / 2);
  ctx.quadraticCurveTo(wide / 2, -long / 4, wide / 2, long / 2);
  ctx.lineTo(-wide / 2, long / 2);
  ctx.quadraticCurveTo(-wide / 2, -long / 4, 0, -long / 2);
  ctx.fill();
  ctx.fillStyle = FLEET_ART.deck;
  ctx.fillRect(-wide * 0.3, -long * 0.15, wide * 0.6, long * 0.55);
  ctx.fillStyle = FLEET_ART.sails[kind];
  ctx.fillRect(-wide * 0.75, -long * 0.05, wide * 1.5, t * 0.32);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** A soldier ashore, standing on a point, `gone` (0 to 1) as it is beaten: a puff where it stood. */
function drawGrunt(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, gone = 0): void {
  if (gone > 0) {
    ctx.fillStyle = INK;
    ctx.globalAlpha = 0.6 * (1 - gone);
    ctx.beginPath();
    ctx.arc(x, y, t * (0.3 + 0.5 * gone), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  const { tunic, skin, club } = FLEET_ART.grunt;
  ctx.fillStyle = tunic;
  ctx.fillRect(x - t * 0.22, y - t * 0.15, t * 0.44, t * 0.45);
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(x, y - t * 0.3, t * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = club;
  ctx.lineWidth = Math.max(2, t * 0.1);
  ctx.beginPath();
  ctx.moveTo(x + t * 0.22, y);
  ctx.lineTo(x + t * 0.42, y - t * 0.35);
  ctx.stroke();
}

/** A tile of a frost ship's ice. */
function drawIce(ctx: CanvasRenderingContext2D, px: number, py: number, t: number): void {
  ctx.fillStyle = FLEET_ART.sails.frostship;
  ctx.fillRect(px + 1, py + 1, t - 2, t - 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, t * 0.08);
  ctx.beginPath();
  ctx.moveTo(px + t * 0.25, py + t * 0.7);
  ctx.lineTo(px + t * 0.7, py + t * 0.25);
  ctx.stroke();
}

/** The aiming cross at a point, drawn as the combat page draws it; `click` as it is pressed. */
function drawAim(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  click: boolean,
): void {
  ctx.strokeStyle = click ? ACCENT : INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, t * (click ? 0.6 : 0.8), 0, Math.PI * 2);
  ctx.moveTo(x - t, y);
  ctx.lineTo(x + t, y);
  ctx.moveTo(x, y - t);
  ctx.lineTo(x, y + t);
  ctx.stroke();
}

/** A ball in flight from one point to another, `share` of the way, arcing as the game's do. */
function drawBall(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  share: number,
  t: number,
): void {
  if (share <= 0 || share >= 1) return;
  const x = from.x + (to.x - from.x) * share;
  const y = from.y + (to.y - from.y) * share - Math.sin(Math.PI * share) * t * 2.5;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(x, y, t * 0.28 * (1 + 0.5 * Math.sin(Math.PI * share)), 0, Math.PI * 2);
  ctx.fill();
}

/** A flash where a shot lands, `share` of the way through it. */
function drawFlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  share: number,
): void {
  if (share <= 0 || share >= 1) return;
  ctx.fillStyle = ACCENT;
  ctx.globalAlpha = 1 - share;
  ctx.beginPath();
  ctx.arc(x, y, t * (0.5 + share), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** A tile's middle on a fitted board. */
function middle(
  at: { t: number; ox: number; oy: number },
  x: number,
  y: number,
): { x: number; y: number } {
  return { x: at.ox + (x + 0.5) * at.t, y: at.oy + (y + 0.5) * at.t };
}

/**
 * Ships: one sails down the coast and fires at the wall, which breaks; a gun fires ahead of it,
 * the ball and the ship arriving together, and it sinks.
 */
const shipsPage: HowToPage = {
  caption: 'howTo.ships',
  loopMs: 5600,
  stillMs: 3450,
  draw(ctx, w, h, ms) {
    const at = fit(COAST, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    const t = at.t;
    // Down the sea, a tile and a bit a second, until it is hit.
    const hitAt = 3300;
    const shipY = (m: number): number => 0.2 + (Math.min(m, hitAt) / 1000) * 1.3;
    const ship = (m: number): { x: number; y: number } => middle(at, 12.5, shipY(m));
    const wallTile = 2 * COAST.state.width + 8;
    const broken = ms >= 1500;
    drawBoard(ctx, COAST, at, { missing: broken ? new Set([wallTile]) : new Set() });
    // Its shot at the wall.
    drawBall(ctx, ship(600), middle(at, 8, 2), span(ms, 600, 1500), t);
    drawFlash(ctx, middle(at, 8, 2).x, middle(at, 8, 2).y, t, span(ms, 1500, 2100));
    // The person's: aimed where the ship will be, not where it is.
    const target = ship(hitAt);
    if (ms > 1700 && ms < 2300) drawAim(ctx, target.x, target.y, t, ms > 2000);
    drawBall(ctx, middle(at, 6.5, 3.5), target, span(ms, 2100, hitAt), t);
    drawFlash(ctx, target.x, target.y, t, span(ms, hitAt, hitAt + 600));
    const at0 = ship(ms);
    drawShip(ctx, 'raider', at0.x, at0.y, t, Math.PI, span(ms, hitAt + 200, hitAt + 1400));
  },
};

/**
 * Which ship first: a transport at the coast lands soldiers, one after another; a frost ship's
 * shot leaves ice, where a piece is refused.
 */
const kindsPage: HowToPage = {
  caption: 'howTo.shipKinds',
  loopMs: 5600,
  stillMs: 4200,
  draw(ctx, w, h, ms) {
    const at = fit(COAST, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    const t = at.t;
    drawBoard(ctx, COAST, at);
    // The transport by the shore, its soldiers stepping off.
    const boat = middle(at, 10.5, 7.5);
    drawShip(ctx, 'transport', boat.x, boat.y, t, -Math.PI / 2);
    const landed = [
      { at: 700, x: 9, y: 7 },
      { at: 1500, x: 9, y: 8 },
      { at: 2300, x: 8, y: 7 },
    ];
    for (const g of landed) {
      if (ms < g.at) continue;
      const p = middle(at, g.x, g.y);
      drawGrunt(ctx, p.x, p.y + t * 0.1, t);
    }
    // The frost ship, its shot leaving ice by the wall.
    const frost = middle(at, 12.5, 2);
    drawShip(ctx, 'frostship', frost.x, frost.y, t, Math.PI);
    const ice = { x: 9, y: 3 };
    drawBall(ctx, frost, middle(at, ice.x, ice.y), span(ms, 1600, 2600), t);
    if (ms >= 2600) drawIce(ctx, at.ox + ice.x * t, at.oy + ice.y * t, t);
    // A piece brought over it, and refused.
    if (ms >= 3400) {
      const p = middle(at, ice.x, ice.y);
      ctx.globalAlpha = 0.75;
      drawPiece(ctx, p.x, p.y, t, 0);
      ctx.globalAlpha = 1;
      if (ms >= 3900) verdict(ctx, false, p.x + t * 1.6, p.y - t * 1.2, t * 1.4);
    }
  },
};

/** Inland, a ring with its castle and a gun, and the ground a soldier walks up to it over. */
export const MARCH = board(`
  ,,,,,,,,,,,,,,,,
  ,,,,,,,,,,,,,,,,
  ,,,,,,,########,
  ,,,,,,,#,,,,,,#,
  ,,,,,,,#,@@**,#,
  ,,,,,,,#,@@**,#,
  ,,,,,,,#,,,,,,#,
  ,,,,,,,########,
  ,,,,,,,,,,,,,,,,
`);

/**
 * Soldiers: one walks up to the wall while the walls are built, then, the battle on, is shot where
 * it stands before it can strike.
 */
const gruntsPage: HowToPage = {
  caption: 'howTo.grunts',
  loopMs: 5200,
  stillMs: 2850,
  draw(ctx, w, h, ms) {
    const at = fit(MARCH, w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    const t = at.t;
    drawBoard(ctx, MARCH, at);
    // A step a tile at a time, as they walk, to the wall's side.
    const steps = Math.min(5, Math.floor(ms / 400));
    const glide = Math.min(1, (ms % 400) / 250);
    const x = 1 + Math.min(5, steps + (steps < 5 ? glide : 0));
    const p = middle(at, x, 4);
    const hit = 3400;
    drawGrunt(ctx, p.x, p.y + t * 0.1, t, span(ms, hit, hit + 700));
    if (ms > 2400 && ms < 2900) drawAim(ctx, p.x, p.y, t, ms > 2650);
    drawBall(ctx, middle(at, 11.5, 4.5), p, span(ms, 2700, hit), t);
    drawFlash(ctx, p.x, p.y, t, span(ms, hit, hit + 500));
  },
};

/**
 * What clears a level: the fleet's threat as a gauge falling as ships go down, until it is under
 * the line.
 */
const threatPage: HowToPage = {
  caption: 'howTo.threat',
  loopMs: 5000,
  stillMs: 3800,
  draw(ctx, w, h, ms) {
    const t = Math.round(h / 10);
    // The gauge, full to the line and beyond, falling a step at each ship sunk.
    const x0 = w * 0.12;
    const width = w * 0.76;
    const y0 = h * 0.22;
    const line = 0.25;
    const sunk = [1000, 2000, 3000].filter((at) => ms >= at + 600).length;
    const level = 1 - sunk * 0.28;
    ctx.fillStyle = pal.rockDark;
    ctx.fillRect(x0, y0, width, t * 0.8);
    ctx.fillStyle = level < line ? GOOD : BAD;
    ctx.fillRect(x0, y0, width * level, t * 0.8);
    ctx.fillStyle = INK;
    ctx.fillRect(x0 + width * line - 1, y0 - t * 0.3, 3, t * 1.4);
    // The ships beneath it, each sinking in turn.
    [1000, 2000, 3000].forEach((at, k) => {
      const x = x0 + width * (0.2 + 0.3 * k);
      const kind = (['raider', 'transport', 'frostship'] as const)[k]!;
      drawFlash(ctx, x, h * 0.6, t, span(ms, at, at + 500));
      drawShip(ctx, kind, x, h * 0.6, t * 1.2, Math.PI / 2, span(ms, at + 100, at + 900));
    });
    if (level < line) verdict(ctx, true, w / 2, h * 0.86, t * 1.4);
  },
};

/** A person, head and shoulders, in a player's colour: the campaign's team. */
function drawPerson(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colour: string,
): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y - size * 0.35, size * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.42, size * 0.5, size * 0.4, 0, Math.PI, 0);
  ctx.fill();
}

/** A level on the campaign's path: a small island, cleared, lost, next or ahead. */
function drawLevel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  state: 'cleared' | 'lost' | 'next' | 'ahead',
): void {
  ctx.fillStyle = state === 'ahead' ? pal.waterMid : RED.dark;
  ctx.strokeStyle =
    state === 'cleared' ? GOOD : state === 'lost' ? BAD : state === 'next' ? ACCENT : pal.rockMid;
  ctx.lineWidth = state === 'next' ? 3 : 2;
  ctx.setLineDash(state === 'ahead' ? [4, 4] : []);
  ctx.beginPath();
  ctx.roundRect(x - size / 2, y - size / 2, size, size, size * 0.22);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  if (state === 'cleared') verdict(ctx, true, x, y, size * 0.55);
  if (state === 'lost') verdict(ctx, false, x, y, size * 0.5);
}

/** A crown in the accent, over the final level. */
function drawFinalCrown(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.moveTo(x - size / 2, y + size * 0.3);
  ctx.lineTo(x - size / 2, y - size * 0.25);
  ctx.lineTo(x - size / 4, y);
  ctx.lineTo(x, y - size * 0.35);
  ctx.lineTo(x + size / 4, y);
  ctx.lineTo(x + size / 2, y - size * 0.25);
  ctx.lineTo(x + size / 2, y + size * 0.3);
  ctx.closePath();
  ctx.fill();
}

/** The six levels' path across the picture, `cleared` of them done, the next lit. */
function drawPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  size: number,
  states: readonly ('cleared' | 'lost' | 'next' | 'ahead')[],
): number[] {
  const xs = states.map((_, k) => w * (0.12 + (0.76 * k) / (states.length - 1)));
  ctx.lineWidth = 2;
  xs.slice(1).forEach((x, k) => {
    ctx.strokeStyle = states[k] === 'cleared' ? GOOD : pal.rockMid;
    ctx.setLineDash(states[k] === 'cleared' ? [] : [4, 4]);
    ctx.beginPath();
    ctx.moveTo(xs[k]! + size * 0.6, y);
    ctx.lineTo(x - size * 0.6, y);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  states.forEach((state, k) => {
    const last = k === states.length - 1;
    drawLevel(ctx, xs[k]!, y, last ? size * 1.25 : size, state);
  });
  drawFinalCrown(ctx, xs.at(-1)!, y - size * 1.15, size * 0.55);
  return xs;
}

/**
 * The campaign (the menus' polish, 2026-11-30, in place of a page of words): one to three people
 * together, and six levels on a path, cleared one after another to the final under its crown,
 * while the fleet sails by.
 */
const campaignPage: HowToPage = {
  caption: 'howTo.campaignRules',
  loopMs: 6400,
  stillMs: 4700,
  draw(ctx, w, h, ms) {
    const t = Math.round(h / 10);
    // The team, one more each beat to three.
    const people = 1 + Math.min(2, Math.floor(ms / 900));
    const colours = [RED.base, BLUE.base, art.players[2]!.base];
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = k < people ? 1 : 0.2;
      drawPerson(ctx, w / 2 + (k - 1) * t * 1.3, h * 0.17, t, colours[k]!);
    }
    ctx.globalAlpha = 1;
    // The levels, one cleared every beat after the team is in.
    const cleared = Math.max(0, Math.min(6, Math.floor((ms - 1200) / 600)));
    const states = Array.from({ length: 6 }, (_, k) =>
      k < cleared ? 'cleared' : k === cleared ? 'next' : 'ahead',
    ) as ('cleared' | 'next' | 'ahead')[];
    drawPath(ctx, w, h * 0.5, t * 1.2, states);
    // The fleet sailing by beneath.
    const x = w * (-0.1 + 1.2 * ((ms % 6400) / 6400));
    drawShip(ctx, 'raider', x, h * 0.82, t, Math.PI / 2);
    drawShip(ctx, 'transport', x - t * 2.6, h * 0.82, t, Math.PI / 2);
    drawShip(ctx, 'frostship', x - t * 5.2, h * 0.82, t, Math.PI / 2);
  },
};

/**
 * No lives: a lost level is played again from its start, and a continue goes for it — three pips,
 * one going out, and the level back to be played.
 */
const continuesPage: HowToPage = {
  caption: 'howTo.continues',
  loopMs: 5200,
  stillMs: 3300,
  draw(ctx, w, h, ms) {
    const t = Math.round(h / 10);
    const lost = ms >= 900 && ms < 2600;
    const states = [0, 1, 2, 3, 4, 5].map((k) =>
      k < 2 ? 'cleared' : k === 2 ? (lost ? 'lost' : 'next') : 'ahead',
    ) as ('cleared' | 'lost' | 'next' | 'ahead')[];
    const xs = drawPath(ctx, w, h * 0.62, t * 1.2, states);
    // The way back to the level's start, an arrow round to it.
    if (ms >= 1700) {
      ctx.globalAlpha = span(ms, 1700, 2100);
      text(ctx, '\u21BB', xs[2]!, h * 0.62 + t * 1.6, t * 1.4, ACCENT);
      ctx.globalAlpha = 1;
    }
    // The continues, three pips, one spent as the level begins again.
    const spent = span(ms, 2300, 2900);
    for (let k = 0; k < 3; k++) {
      const x = w / 2 + (k - 1) * t * 1.1;
      const out = k === 2 ? spent : 0;
      ctx.fillStyle = out > 0.5 ? pal.rockDark : ACCENT;
      ctx.strokeStyle = pal.rockMid;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, h * 0.2, t * 0.38 * (1 - 0.25 * out), 0, Math.PI * 2);
      ctx.fill();
      if (out > 0.5) ctx.stroke();
    }
  },
};

/** An upgrade's card, its mark drawn in it, picked or passed over. */
function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  state: 'open' | 'picked' | 'passed',
  mark: (x: number, y: number, size: number) => void,
): void {
  ctx.globalAlpha = state === 'passed' ? 0.35 : 1;
  ctx.fillStyle = pal.waterMid;
  ctx.strokeStyle = state === 'picked' ? ACCENT : pal.rockMid;
  ctx.lineWidth = state === 'picked' ? 3 : 2;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 10);
  ctx.fill();
  ctx.stroke();
  mark(x, y - h * 0.05, h * 0.45);
  if (state === 'picked') {
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(x + w / 2 - 14, y - h / 2 + 14, 9, 0, Math.PI * 2);
    ctx.fill();
    // The tick dark on the accent's disc, as a chosen tile's.
    const cx = x + w / 2 - 14;
    const cy = y - h / 2 + 14;
    ctx.strokeStyle = pal.waterDeep;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy);
    ctx.lineTo(cx - 1, cy + 3);
    ctx.lineTo(cx + 4.5, cy - 3.5);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  ctx.globalAlpha = 1;
}

/**
 * Upgrades: after a level two cards, faster shots and more guns; the mouse goes to one and picks
 * it, the other passed over, kept for the whole campaign.
 */
const upgradesPage: HowToPage = {
  caption: 'howTo.upgrades',
  loopMs: 5000,
  stillMs: 3000,
  draw(ctx, w, h, ms) {
    const t = Math.round(h / 10);
    const picked = ms >= 2000;
    const cardW = w * 0.3;
    const cardH = h * 0.6;
    const left = { x: w * 0.32, y: h * 0.48 };
    const right = { x: w * 0.68, y: h * 0.48 };
    // Faster shots: a ball with its speed lines.
    drawCard(ctx, left.x, left.y, cardW, cardH, picked ? 'passed' : 'open', (x, y, size) => {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x + size * 0.15, y, size * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const dy of [-0.22, 0, 0.22]) {
        ctx.beginPath();
        ctx.moveTo(x - size * 0.6, y + dy * size);
        ctx.lineTo(x - size * 0.25, y + dy * size);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    });
    // More guns: a cannon and a plus.
    drawCard(ctx, right.x, right.y, cardW, cardH, picked ? 'picked' : 'open', (x, y, size) => {
      ctx.fillStyle = RED.base;
      ctx.beginPath();
      ctx.arc(x - size * 0.1, y + size * 0.1, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = RED.dark;
      ctx.beginPath();
      ctx.arc(x - size * 0.1, y + size * 0.1, size * 0.14, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, '+1', x + size * 0.42, y - size * 0.3, size * 0.4, ACCENT);
    });
    // The mouse from below to the right card, pressed as it picks.
    const go = ease(span(ms, 400, 1700));
    const px = w * 0.5 + (right.x - w * 0.5) * go;
    const py = h * 0.95 + (right.y + cardH * 0.1 - h * 0.95) * go;
    const pressed = ms >= 1850 && ms < 2150;
    if (pressed) drawFlash(ctx, px, py, t, span(ms, 1850, 2150));
    drawPointer(ctx, px, py, t * (pressed ? 0.9 : 1));
  },
};

// ------------------------------------------------------------------------ battle royale

/**
 * The battle royale's pages (docs/BATTLE_ROYALE.md; the user's, 2026-12-09): the goal, the build
 * alone and the battles together, no lives, the cut, duos, and watching once out. Islands drawn as
 * small tokens in the players' colours, since what matters here is how many and who, not walls.
 */
const PLAYERS = art.players;

/** A player's colour by seat, round the eight. */
const seatColour = (k: number) => PLAYERS[k % PLAYERS.length]!;

/**
 * An island as a token: land in the player's colour, a ring of wall and a castle in it. Out, it is
 * rubble, grey and crossed; `out` fades between the two. `alpha` fades the whole token.
 */
function drawIsle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seat: number,
  out = 0,
  alpha = 1,
): void {
  const colour = seatColour(seat);
  const half = size / 2;
  ctx.globalAlpha = alpha * (1 - 0.6 * out);
  ctx.fillStyle = out >= 1 ? pal.rockDark : colour.dark;
  ctx.beginPath();
  ctx.roundRect(x - half, y - half, size, size, size * 0.28);
  ctx.fill();
  ctx.strokeStyle = out >= 1 ? pal.rockMid : colour.base;
  ctx.lineWidth = Math.max(2, size * 0.09);
  ctx.strokeRect(x - size * 0.27, y - size * 0.27, size * 0.54, size * 0.54);
  ctx.fillStyle = out >= 1 ? pal.rockMid : colour.base;
  ctx.fillRect(x - size * 0.11, y - size * 0.11, size * 0.22, size * 0.22);
  ctx.globalAlpha = 1;
  if (out > 0) {
    ctx.globalAlpha = alpha * out;
    verdict(ctx, false, x, y, size * 0.7);
    ctx.globalAlpha = 1;
  }
}

/** The order the sixteen go out in, and when: four beats, the last one standing crowned. */
const ROYALE_OUTS = [
  [3, 9, 14, 6],
  [0, 12, 7],
  [10, 2, 15, 4],
  [13, 8],
  [1, 11],
] as const;

/**
 * The goal: sixteen islands, each a player's own, going out a few at a time until one is left,
 * crowned.
 */
const royalePage: HowToPage = {
  caption: 'howTo.royaleRules',
  loopMs: 6400,
  stillMs: 5200,
  draw(ctx, w, h, ms) {
    const size = h * 0.15;
    const gap = size * 1.45;
    const x0 = w / 2 - gap * 1.5;
    const y0 = h * 0.5 - gap * 1.5;
    const outAt = new Map<number, number>();
    ROYALE_OUTS.forEach((beat, k) => {
      for (const seat of beat) outAt.set(seat, 900 + k * 800);
    });
    for (let seat = 0; seat < 16; seat++) {
      const at = outAt.get(seat);
      const out = at === undefined ? 0 : span(ms, at, at + 400);
      drawIsle(ctx, x0 + (seat % 4) * gap, y0 + Math.floor(seat / 4) * gap, size, seat, out);
    }
    // The one left: player 5, crowned once the last beat has gone.
    const crown = span(ms, 900 + ROYALE_OUTS.length * 800, 1300 + ROYALE_OUTS.length * 800);
    if (crown > 0) {
      ctx.globalAlpha = crown;
      drawFinalCrown(ctx, x0 + gap, y0 + gap - size * 0.75, size * 0.55);
      ctx.globalAlpha = 1;
    }
  },
};

/**
 * Alone, then together: the player's island large, a piece going in; the camera pulls out onto a
 * battlefield of eight, shots crossing; then back in to the island alone.
 */
const royaleBoardsPage: HowToPage = {
  caption: 'howTo.royaleBoards',
  loopMs: 6400,
  stillMs: 3600,
  draw(ctx, w, h, ms) {
    // How far out the camera is: 0 on the island alone, 1 over the battlefield.
    const out = ease(span(ms, 1500, 2600)) * (1 - ease(span(ms, 4700, 5800)));
    const small = h * 0.2;
    const large = h * 0.56;
    const size = large + (small - large) * out;
    const gap = small * 1.55;
    // The battlefield's slots, four by two; the player's the second of the top row.
    const slot = (k: number) => ({
      x: w / 2 + ((k % 4) - 1.5) * gap,
      y: h * 0.5 + (Math.floor(k / 4) - 0.5) * gap,
    });
    const mine = slot(1);
    const mx = w / 2 + (mine.x - w / 2) * out;
    const my = h * 0.5 + (mine.y - h * 0.5) * out;
    // The seven others, each in a colour of their own (seats 1 to 7), faded in as the camera pulls
    // out.
    for (let k = 0, seat = 1; k < 8; k++) {
      if (k === 1) continue;
      const at = slot(k);
      drawIsle(ctx, at.x, at.y, small, seat++, 0, out);
    }
    drawIsle(ctx, mx, my, size, 0);
    // Building alone: a piece dropping in beside the castle.
    if (ms < 1400) {
      const f = ease(span(ms, 200, 1100));
      drawPiece(ctx, mx + size * 0.27, my - size * 0.7 + f * size * 0.43, size * 0.12, 0);
    }
    // The battle: shots between islands, out and back.
    if (out >= 1) {
      for (const [from, to, at] of [
        [1, 6, 2800],
        [4, 1, 3200],
        [2, 5, 3500],
        [1, 3, 3900],
      ] as const) {
        const f = span(ms, at, at + 600);
        if (f <= 0 || f >= 1) continue;
        const a = slot(from);
        const b = slot(to);
        const x = a.x + (b.x - a.x) * f;
        const y = a.y + (b.y - a.y) * f - Math.sin(Math.PI * f) * small * 0.8;
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(x, y, small * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
};

/**
 * No lives: a ring with a gap as the clock runs down, then the island out at once — where the
 * base game's page loses a life, here three empty pips say there are none.
 */
const royaleOutPage: HowToPage = {
  caption: 'howTo.royaleOut',
  loopMs: 4400,
  stillMs: 3200,
  draw(ctx, w, h, ms) {
    const at = fit(SEAL_OPEN, w * 0.25, h * 0.2, w * 0.5, h * 0.64);
    const out = ms >= 2200;
    drawBoard(ctx, SEAL_OPEN, at, { missing: new Set([gapIndex]), floodTo: -1 });
    // The clock running out over the board.
    const left = 1 - span(ms, 0, 2200);
    ctx.fillStyle = pal.rockMid;
    ctx.fillRect(w * 0.3, h * 0.1, w * 0.4, h * 0.035);
    ctx.fillStyle = left < 0.3 ? BAD : INK;
    ctx.fillRect(w * 0.3, h * 0.1, w * 0.4 * left, h * 0.035);
    if (out) {
      ctx.globalAlpha = 0.55 * span(ms, 2200, 2500);
      ctx.fillStyle = pal.waterDeep;
      ctx.fillRect(at.ox, at.oy, at.t * SEAL_OPEN.state.width, at.t * SEAL_OPEN.state.height);
      ctx.globalAlpha = span(ms, 2200, 2500);
      verdict(ctx, false, w / 2, h * 0.52, h * 0.3);
      ctx.globalAlpha = 1;
    }
    // No lives to spend: three empty pips.
    ctx.strokeStyle = pal.rockMid;
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(w / 2 + (k - 1) * h * 0.09, h * 0.92, h * 0.03, 0, Math.PI * 2);
      ctx.stroke();
    }
  },
};

/** The leaderboard's eight: points before the round, the round's gain, the player red, seat 0. */
const CUT_ROWS = [
  { seat: 3, before: 610, gain: 120 },
  { seat: 0, before: 540, gain: 210 },
  { seat: 5, before: 520, gain: 90 },
  { seat: 1, before: 470, gain: 160 },
  { seat: 6, before: 450, gain: 60 },
  { seat: 2, before: 420, gain: 140 },
  { seat: 4, before: 400, gain: 70 },
  { seat: 7, before: 380, gain: 50 },
] as const;

/**
 * The cut: the leaderboard as the game shows it between building and cannons — the points count
 * up, the rows slide to their new places, the line drops, the lowest two struck and gone.
 */
const royaleCutPage: HowToPage = {
  caption: 'howTo.royaleCut',
  loopMs: 6400,
  stillMs: 4300,
  draw(ctx, w, h, ms) {
    const count = ease(span(ms, 500, 1700));
    const slide = ease(span(ms, 1900, 2700));
    const after = [...CUT_ROWS].sort((a, b) => b.before + b.gain - (a.before + a.gain));
    const rowH = h * 0.1;
    const top = h * 0.1;
    const x0 = w * 0.18;
    const width = w * 0.64;
    const cut = 2;
    const line = span(ms, 2900, 3400);
    const strike = span(ms, 3700, 4100);
    const gone = span(ms, 4900, 5500);
    CUT_ROWS.forEach((row, before) => {
      const place = after.indexOf(row);
      const y = top + (before + (place - before) * slide) * rowH;
      const below = place >= after.length - cut;
      ctx.globalAlpha = below ? 1 - gone : 1;
      const mine = row.seat === 0;
      ctx.fillStyle = below && line >= 1 ? 'rgba(220,60,60,0.25)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(x0, y + 2, width, rowH - 4);
      if (mine) {
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 2;
        ctx.strokeRect(x0, y + 2, width, rowH - 4);
      }
      ctx.fillStyle = seatColour(row.seat).base;
      ctx.fillRect(x0 + 6, y + rowH * 0.25, rowH * 0.5, rowH * 0.5);
      const points = Math.round(row.before + row.gain * count);
      text(ctx, String(points), x0 + width * 0.45, y + rowH / 2, rowH * 0.5, INK);
      if (count > 0 && slide < 1) {
        ctx.globalAlpha = (below ? 1 - gone : 1) * (1 - slide);
        text(ctx, `+${row.gain}`, x0 + width * 0.78, y + rowH / 2, rowH * 0.42, GOOD);
      }
      if (below && strike > 0) {
        ctx.globalAlpha = 1 - gone;
        ctx.strokeStyle = BAD;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x0 + 4, y + rowH / 2);
        ctx.lineTo(x0 + 4 + (width - 8) * strike, y + rowH / 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    // The cut line, dropping in from the top to above the last two.
    if (line > 0) {
      const y = top + (after.length - cut) * rowH;
      const from = top - rowH;
      ctx.globalAlpha = 1 - gone;
      ctx.strokeStyle = BAD;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      const ly = from + (y - from) * ease(line);
      ctx.moveTo(x0 - w * 0.06, ly);
      ctx.lineTo(x0 + width + w * 0.06, ly);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  },
};

/**
 * Duos: two islands side by side under one team score; the partner's castle falls, their island
 * rubble beside the other, which plays on and still adds to the team's points.
 */
const royaleDuosPage: HowToPage = {
  caption: 'howTo.royaleDuos',
  loopMs: 5600,
  stillMs: 4200,
  draw(ctx, w, h, ms) {
    const size = h * 0.4;
    const left = { x: w * 0.33, y: h * 0.58 };
    const right = { x: w * 0.67, y: h * 0.58 };
    const fell = span(ms, 1200, 1700);
    drawIsle(ctx, left.x, left.y, size, 0);
    drawIsle(ctx, right.x, right.y, size, 1, fell);
    // One score over both, joined as the teams page joins them.
    const top = h * 0.2;
    ctx.strokeStyle = pal.rockMid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y - size * 0.6);
    ctx.lineTo(left.x, top);
    ctx.lineTo(right.x, top);
    ctx.lineTo(right.x, right.y - size * 0.6);
    ctx.stroke();
    // Both players' points kept: the score falls by nothing, then the one left adds to it.
    const score = 480 + Math.round(90 * ease(span(ms, 2600, 3400)));
    text(ctx, String(score), w / 2, h * 0.1, h * 0.1, INK);
    const rise = span(ms, 2400, 3400);
    if (rise > 0 && rise < 1) {
      ctx.globalAlpha = 1 - rise;
      text(ctx, '+90', left.x, left.y - rise * size * 0.9, h * 0.08, ACCENT);
      ctx.globalAlpha = 1;
    }
  },
};

/** The arrows of the spectating strip, ‹ and ›, either side of a point. */
function drawArrows(ctx: CanvasRenderingContext2D, x: number, y: number, apart: number): void {
  text(ctx, '‹', x - apart, y, apart * 0.5, INK);
  text(ctx, '›', x + apart, y, apart * 0.5, INK);
}

/**
 * Out, and watching: one's own island small and crossed in the corner, another player's large, and
 * the mouse clicking › to watch the next.
 */
const royaleWatchPage: HowToPage = {
  caption: 'howTo.royaleWatch',
  loopMs: 5200,
  stillMs: 1400,
  draw(ctx, w, h, ms) {
    drawIsle(ctx, w * 0.1, h * 0.14, h * 0.13, 0, 1);
    const switched = ms >= 2600;
    const fade = switched ? span(ms, 2600, 3000) : 1 - span(ms, 2300, 2600);
    ctx.globalAlpha = Math.max(0, Math.min(1, fade));
    drawIsle(ctx, w / 2, h * 0.47, h * 0.5, switched ? 4 : 2);
    ctx.globalAlpha = 1;
    drawArrows(ctx, w / 2, h * 0.88, w * 0.12);
    // The mouse to ›, pressed as the view changes.
    const go = ease(span(ms, 800, 2000));
    const px = w * 0.8 + (w / 2 + w * 0.12 - w * 0.8) * go;
    const py = h * 0.6 + (h * 0.88 - h * 0.6) * go;
    const pressed = ms >= 2150 && ms < 2450;
    if (pressed) drawFlash(ctx, px, py, h * 0.1, span(ms, 2150, 2450));
    drawPointer(ctx, px, py, h * 0.1 * (pressed ? 0.9 : 1));
  },
};

/** A section of the pages, a tab of its own. */
export type HowToSection = 'basics' | 'building' | 'combat' | 'extras' | 'campaign' | 'royale';

export interface HowToChapter {
  id: HowToSection;
  title: TextKey;
  pages: readonly HowToPage[];
}

/**
 * The goal and what is at stake first, then the round's phases in their order, then what only
 * some tables play: teams, special towers, tournaments; then the modes of their own, the campaign
 * and the battle royale — the battle royale's only while the menu offers it
 * (`royale.menuButton`, experimental), so the pages never explain a mode nobody can reach.
 */
export const HOW_TO_PLAY: readonly HowToChapter[] = howToChapters(defaultRoyale.menuButton);

/** Every section, the battle royale's where it is played. Exported for the tests. */
export function howToChapters(royale: boolean): HowToChapter[] {
  return [
    { id: 'basics', title: 'howTo.section.basics', pages: [roundPage, mousePage, scorePage] },
    {
      id: 'building',
      title: 'howTo.section.building',
      pages: [choosePage, sealPage, cornerPage, zoomPage],
    },
    {
      id: 'combat',
      title: 'howTo.section.combat',
      // Skipping after the guns a castle earns: more guns, and the way to refuse them. Only
      // while the default rules skip at all.
      pages: [
        gunsPage,
        castlesPage,
        ...(SKIP_AFTER === null ? [] : [skipPage(SKIP_AFTER)]),
        combatPage,
      ],
    },
    {
      id: 'extras',
      title: 'howTo.section.extras',
      pages: [teamsPage, towersPage, switchPage, tournamentPage],
    },
    // A mode of its own, after everything versus play has (CA13).
    {
      id: 'campaign',
      title: 'howTo.section.campaign',
      pages: [
        campaignPage,
        shipsPage,
        kindsPage,
        gruntsPage,
        threatPage,
        continuesPage,
        upgradesPage,
      ],
    },
    // The other mode of its own, after the campaign (2026-12-09).
    ...(royale
      ? [
          {
            id: 'royale' as const,
            title: 'howTo.section.royale' as const,
            pages: [
              royalePage,
              royaleBoardsPage,
              royaleOutPage,
              royaleCutPage,
              royaleDuosPage,
              royaleWatchPage,
            ],
          },
        ]
      : []),
  ];
}

/**
 * The section about the phase a match is in, for the pause menu to open at; an intermission by
 * the phase it leads to, since its banner announces that one. A campaign level's is the
 * campaign's own, whatever its phase, and a battle royale's board the battle royale's.
 */
export function howToSectionFor(
  state: Pick<MatchState, 'phase' | 'pendingPhase'> &
    Partial<Pick<MatchState, 'campaign'>> & { ruleset?: { royale?: true | undefined } },
): HowToSection {
  if (state.campaign !== undefined && state.campaign !== null) return 'campaign';
  if (state.ruleset?.royale === true && HOW_TO_PLAY.some((c) => c.id === 'royale')) return 'royale';
  const phase = state.phase === 'intermission' ? state.pendingPhase : state.phase;
  switch (phase) {
    case 'castle_select':
    case 'build':
      return 'building';
    case 'cannon_place':
    case 'combat':
      return 'combat';
    default:
      return 'basics';
  }
}

// ----------------------------------------------------------------------- overlay

const SEEN_KEY = 'bollfort.howToPlaySeen';

/** Whether the pages have ever been opened here: until then the menu's button stands out. */
export function howToPlaySeen(): boolean {
  return stored(SEEN_KEY) === '1';
}

/**
 * Opens the pages over whatever is on screen, at a section's first page. Mouse only: the
 * sections' tabs, Back and Next through every page, a dot a page of the section shown, Close,
 * and a click outside the panel closes it too. Returns its closing, for the pause menu to close
 * it as the match resumes; a second call does nothing.
 */
export function openHowToPlay(
  onClose: () => void = () => {},
  click: () => void = () => {},
  section: HowToSection = 'basics',
): () => void {
  store(SEEN_KEY, '1');
  const pages = HOW_TO_PLAY.flatMap((chapter) => chapter.pages.map((page) => ({ chapter, page })));
  const root = document.createElement('div');
  root.className = 'how-to-play pages';
  root.innerHTML = `
    <div class="panel">
      <div class="tabs">${HOW_TO_PLAY.map(
        (chapter) =>
          `<button class="tab" data-section="${chapter.id}">${t(chapter.title)}</button>`,
      ).join('')}</div>
      <canvas width="480" height="300"></canvas>
      <p class="caption"></p>
      <div class="nav">
        <button class="back" aria-label="${t('howTo.back')}">‹</button>
        <span class="dots">${pages
          .map(
            ({ page }, i) =>
              `<button class="dot" data-page="${i}" aria-label="${escape(t(page.caption, page.params))}"></button>`,
          )
          .join('')}</span>
        <button class="next" aria-label="${t('howTo.next')}" data-main>›</button>
      </div>
      <button class="close quiet" data-back>${withIcon('close', t('howTo.close'))}</button>
    </div>`;
  document.body.append(root);
  const canvas = root.querySelector('canvas')!;
  const caption = root.querySelector<HTMLElement>('.caption')!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.tab')];
  const dots = [...root.querySelectorAll<HTMLButtonElement>('.dot')];
  const back = root.querySelector<HTMLButtonElement>('.back')!;
  const next = root.querySelector<HTMLButtonElement>('.next')!;
  const ratio = Math.max(1, Math.round(globalThis.devicePixelRatio ?? 1));
  const cssW = 480;
  const cssH = 300;
  canvas.width = cssW * ratio;
  canvas.height = cssH * ratio;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d')!;
  let at = 0;
  let since = performance.now();
  let frame = 0;
  let closed = false;

  /** The page's caption, the mouse's words or, with a pad in use, its buttons' (C4). */
  const writeCaption = (): void => {
    const { page } = pages[at]!;
    const padKey = PAD_CAPTIONS[page.caption];
    const params = page.params ?? {};
    const html =
      padKey === undefined ? null : padText((marks) => t(padKey, { ...params, ...marks }));
    if (html === null) caption.textContent = t(mouseCaption(page.caption), params);
    else caption.innerHTML = html;
  };
  const show = (to: number): void => {
    at = Math.max(0, Math.min(pages.length - 1, to));
    since = performance.now();
    const { chapter, page } = pages[at]!;
    howToPageShown(
      page.caption,
      pages.map((p) => p.page.caption),
    );
    writeCaption();
    for (const tab of tabs) tab.classList.toggle('on', tab.dataset.section === chapter.id);
    // The dots of the section shown only, its page's lit.
    dots.forEach((dot, i) => {
      dot.hidden = pages[i]!.chapter !== chapter;
      dot.classList.toggle('on', i === at);
    });
    back.disabled = at === 0;
    next.disabled = at === pages.length - 1;
  };
  const draw = (now: number): void => {
    const { page } = pages[at]!;
    const ms = motionReduced() ? page.stillMs : loopTime(now, since, page.loopMs);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = pal.waterDeep;
    ctx.fillRect(0, 0, cssW, cssH);
    page.draw(ctx, cssW, cssH, ms);
    frame = requestAnimationFrame(draw);
  };
  const stopPad = pads.onChange(() => writeCaption());
  const close = (): void => {
    if (closed) return;
    closed = true;
    stopPad();
    cancelAnimationFrame(frame);
    root.remove();
    onClose();
  };
  const first = (id: HowToSection): number => pages.findIndex(({ chapter }) => chapter.id === id);
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      click();
      show(first(tab.dataset.section as HowToSection));
    });
  }
  for (const dot of dots) {
    dot.addEventListener('click', () => {
      click();
      show(Number(dot.dataset.page));
    });
  }
  back.addEventListener('click', () => {
    click();
    show(at - 1);
  });
  next.addEventListener('click', () => {
    click();
    show(at + 1);
  });
  root.querySelector('.close')?.addEventListener('click', () => {
    click();
    close();
  });
  root.addEventListener('click', (event) => {
    if (event.target === root) close();
  });
  show(first(section));
  frame = requestAnimationFrame(draw);
  return close;
}
