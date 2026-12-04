/**
 * The match's menu as a state, apart from its drawing (`pause.ts`), so it can be tested without a
 * page (the user's, 2026-12-04): opening it pauses the match where the match may be paused, and
 * elsewhere opens it for this player alone while the match goes on.
 */
export interface MenuState {
  /** Opened on this page and not yet closed, the match paused or not. */
  readonly open: boolean;
  /** A pause this page asked for and has not yet seen, withdrawn if the menu closes first. */
  readonly asked: boolean;
  /** The match paused — by anyone — as last seen. */
  readonly paused: boolean;
}

export const MENU_CLOSED: MenuState = { open: false, asked: false, paused: false };

/** A state, and the pause to ask for because of the change: true, false, or none. */
export interface MenuStep {
  state: MenuState;
  ask: boolean | null;
}

/** What the overlay shows: nothing, the pause, or the menu with the match going on behind it. */
export type MenuShown = 'closed' | 'paused' | 'running';

export function menuShown(state: MenuState, over: boolean): MenuShown {
  if (over) return 'closed';
  if (state.paused) return 'paused';
  return state.open ? 'running' : 'closed';
}

/** Esc, a pad's Menu or the corner's button: the menu closed if it shows, opened if not. */
export function menuPressed(state: MenuState, canPause: boolean, over: boolean): MenuStep {
  if (over) return { state, ask: null };
  if (menuShown(state, over) !== 'closed') return menuClosed(state);
  return canPause
    ? { state: { ...state, open: true, asked: true }, ask: true }
    : { state: { ...state, open: true }, ask: null };
}

/**
 * The menu closed — by its Resume, or pressed again — and the match resumed for everyone if it is
 * paused, or about to be at this page's word: anyone may resume.
 */
export function menuClosed(state: MenuState): MenuStep {
  return {
    state: { ...state, open: false, asked: false },
    ask: state.paused || state.asked ? false : null,
  };
}

/**
 * The match as seen this frame: anyone's resume closes the menu, as the overlay always went with
 * the pause, and the match over closes it for the end screen.
 */
export function menuSeen(state: MenuState, paused: boolean, over: boolean): MenuState {
  const resumed = state.paused && !paused;
  return {
    open: state.open && !resumed && !over,
    asked: state.asked && !paused && !over,
    paused,
  };
}
