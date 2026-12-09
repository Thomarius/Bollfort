import type { ArtConfig } from '@bollfort/config';
import type { MatchState } from '@bollfort/sim';

/**
 * Where the camera looks (PLAN 11.11 W6), as pure functions so they are tested rather than
 * watched: headless Chrome cannot drive anything timed. It moves only while nothing is
 * playable — the opening intermission, and game over — so a click always lands on the
 * tile under it; the scene maps input through the camera all the same.
 */
export interface CameraShot {
  /** 1 is the whole map, as fitted to the window. */
  zoom: number;
  /** The tile, in fractional tile units, held at the middle of the board's area. */
  focusX: number;
  focusY: number;
  /**
   * Zoom about the focus where it already stands on screen, rather than bringing it to
   * the middle. The push onto the winner: the middle is where the summary is.
   */
  inPlace?: boolean;
  /**
   * Where on screen, in pixels, the focus is put instead: the island zoom's, which fits the
   * island into the part of the screen the HUD leaves free (`islandZoom.ts`).
   */
  at?: { x: number; y: number };
}

/** The board as fitted to the window at zoom 1 (`Scene.resize`). */
export interface FittedView {
  tile: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/** The camera as applied: its zoom, and the screen offset of the board under it. */
export interface CameraPlacement {
  zoom: number;
  x: number;
  y: number;
}

/**
 * Where a shot puts the board: the focus brought to the board's middle, where it stands, or
 * to `at`, and the offsets kept far enough in that the zoomed view never runs past the edges
 * of the window, where there is nothing drawn.
 */
export function placeShot(
  view: FittedView,
  board: { width: number; height: number },
  shot: CameraShot | null,
): CameraPlacement {
  if (shot === null || shot.zoom <= 1) return { zoom: 1, x: 0, y: 0 };
  const { tile, originX, originY, width, height } = view;
  const z = shot.zoom;
  // The focus on screen as the whole map shows it, and where it is to be put.
  const fx = originX + shot.focusX * tile;
  const fy = originY + shot.focusY * tile;
  const tx = shot.at?.x ?? (shot.inPlace === true ? fx : originX + (tile * board.width) / 2);
  const ty = shot.at?.y ?? (shot.inPlace === true ? fy : originY + (tile * board.height) / 2);
  const clamp = (offset: number, size: number): number =>
    Math.min(0, Math.max(size * (1 - z), offset));
  return { zoom: z, x: clamp(tx - fx * z, width), y: clamp(ty - fy * z, height) };
}

/**
 * The board fitted to a window of this size, the top `topInset` pixels left to the HUD's bar:
 * whole tiles, centred in what is left (`Scene.resize`, which places the board so).
 */
export function fitBoard(
  board: { width: number; height: number },
  width: number,
  height: number,
  topInset = 0,
): FittedView {
  const usable = Math.max(1, height - topInset);
  const tile = Math.max(1, Math.floor(Math.min(width / board.width, usable / board.height)));
  return {
    tile,
    originX: Math.floor((width - tile * board.width) / 2),
    originY: topInset + Math.floor((usable - tile * board.height) / 2),
    width,
    height,
  };
}

type CameraArt = ArtConfig['camera'];

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Between two shots; zoom in proportion, so the pull feels even from close to far. */
export function between(from: CameraShot, to: CameraShot, t: number): CameraShot {
  const e = smoothstep(t);
  return {
    zoom: from.zoom * (to.zoom / from.zoom) ** e,
    focusX: from.focusX + (to.focusX - from.focusX) * e,
    focusY: from.focusY + (to.focusY - from.focusY) * e,
  };
}

function whole(state: MatchState): CameraShot {
  return { zoom: 1, focusX: state.width / 2, focusY: state.height / 2 };
}

/**
 * The opening: on the viewer's own island as the match begins — seats are shuffled onto
 * islands, so this is where they learn which is theirs — held a moment, then out to the
 * whole map before the castle choice opens. A pure function of the sim clock, so a client
 * joining part-way picks it up where it is. Null outside the opening intermission, or
 * with no island of one's own to start on.
 */
export function openingShot(
  state: MatchState,
  tickFraction: number,
  island: { x: number; y: number } | undefined,
  art: CameraArt,
): CameraShot | null {
  if (state.phase !== 'intermission' || state.pendingPhase !== 'castle_select') return null;
  if (state.round !== 0 || island === undefined || state.phaseEndTick <= 0) return null;
  const t = (state.tick + tickFraction) / state.phaseEndTick;
  const pull = (t - art.openingHold) / (1 - art.openingHold);
  const close = { zoom: art.openingZoom, focusX: island.x + 0.5, focusY: island.y + 0.5 };
  return between(close, whole(state), pull);
}

/**
 * Game over: a slow push onto the winners' islands, over `winnerPushMs` from the moment
 * the match ended, and held there — about the islands where they stand, since the middle
 * of the screen is the summary's, and pushed there they sat behind it. `peek`, from 0 to 1,
 * pulls back out to the whole map while the end screen's Show the board has it folded
 * (`peekTowards`): the board is shown to be looked at whole (the user's, 2026-10-30). Null
 * for a draw, or nobody to push onto.
 *
 * `from`, the camera as it stood as the match ended, and `view`, the board fitted to the window:
 * the push starts there rather than from the whole map (the user's, 2026-11-20 — zoomed in on
 * their island for the last build, the view snapped out to the whole map and then pushed in).
 * The winners' middle glides from where that camera showed it to where the whole map does, as
 * the zoom goes from that camera's to `winnerZoom`: the same view at the end as ever, and from the
 * whole map, at zoom 1, the same push as ever.
 *
 * `over`: the match at game over, or a battle royale won (BATTLE_ROYALE §12), whose board never
 * reaches game over — the game ends between its boards.
 */
export function winnerShot(
  over: boolean,
  sinceOverMs: number,
  winners: readonly { x: number; y: number }[],
  art: CameraArt,
  peek = 0,
  from: CameraPlacement | null = null,
  view: FittedView | null = null,
): CameraShot | null {
  if (!over || winners.length === 0) return null;
  const x = winners.reduce((sum, w) => sum + w.x, 0) / winners.length + 0.5;
  const y = winners.reduce((sum, w) => sum + w.y, 0) / winners.length + 0.5;
  const t = sinceOverMs / art.winnerPushMs;
  if (from !== null && view !== null && from.zoom > 1) {
    // Where the whole map shows the middle, which is where the push ends (`inPlace`), and where
    // the camera as the match ended showed it, where the push starts.
    const home = { x: view.originX + x * view.tile, y: view.originY + y * view.tile };
    const start = { x: from.x + home.x * from.zoom, y: from.y + home.y * from.zoom };
    const e = smoothstep(t);
    const pushed = between(
      { zoom: from.zoom, focusX: x, focusY: y },
      { zoom: art.winnerZoom, focusX: x, focusY: y },
      t,
    );
    const { zoom } = between(pushed, { zoom: 1, focusX: x, focusY: y }, peek);
    const at = { x: start.x + (home.x - start.x) * e, y: start.y + (home.y - start.y) * e };
    return { zoom, focusX: x, focusY: y, at };
  }
  const pushed = between(
    { zoom: 1, focusX: x, focusY: y },
    { zoom: art.winnerZoom, focusX: x, focusY: y },
    t,
  );
  const { zoom } = between(pushed, { zoom: 1, focusX: x, focusY: y }, peek);
  return { zoom, focusX: x, focusY: y, inPlace: true };
}

/**
 * How far the camera has pulled out for Show the board, eased towards 1 while the board is
 * shown and back to 0 with the summary, over `peekMs` either way — so the push resumes where
 * it stands rather than jumping.
 */
export function peekTowards(
  peek: number,
  peeking: boolean,
  elapsedMs: number,
  art: CameraArt,
): number {
  const step = elapsedMs / art.peekMs;
  return peeking ? Math.min(1, peek + step) : Math.max(0, peek - step);
}
