import { describe, expect, it } from 'vitest';

import {
  MENU_CLOSED,
  menuClosed,
  menuPressed,
  menuSeen,
  menuShown,
  type MenuState,
} from './menuState.js';

/** A frame: the match as the page sees it, paused or not. */
const frame = (state: MenuState, paused: boolean, over = false): MenuState =>
  menuSeen(state, paused, over);

describe('the match menu', () => {
  it('where the match may be paused, pauses it as it opens and resumes it as it closes', () => {
    const opened = menuPressed(MENU_CLOSED, true, false);
    expect(opened.ask).toBe(true);
    // Shown at once, before the server's word.
    expect(menuShown(opened.state, false)).toBe('running');
    const paused = frame(opened.state, true);
    expect(menuShown(paused, false)).toBe('paused');
    const closed = menuPressed(paused, true, false);
    expect(closed.ask).toBe(false);
    expect(menuShown(frame(closed.state, false), false)).toBe('closed');
  });

  it('where it may not, opens for this player alone and the match goes on', () => {
    const opened = menuPressed(MENU_CLOSED, false, false);
    expect(opened.ask).toBeNull();
    // Frames pass with the match running: the menu stays open over it.
    const later = frame(frame(opened.state, false), false);
    expect(menuShown(later, false)).toBe('running');
    // Closed again with nothing to resume.
    const closed = menuClosed(later);
    expect(closed.ask).toBeNull();
    expect(menuShown(closed.state, false)).toBe('closed');
  });

  it('a pause the server refused leaves the menu open, the match going on', () => {
    // Asked for — the page guessed it alone — and never granted: the menu says the match goes on.
    const opened = menuPressed(MENU_CLOSED, true, false).state;
    const later = frame(frame(opened, false), false);
    expect(menuShown(later, false)).toBe('running');
    // Closing withdraws the pause asked for, in case it lands late.
    expect(menuClosed(later).ask).toBe(false);
  });

  it('shows somebody else’s pause, and closes with anyone’s resume', () => {
    const paused = frame(MENU_CLOSED, true);
    expect(menuShown(paused, false)).toBe('paused');
    // Pressed here: it resumes for everyone, as anyone may.
    expect(menuPressed(paused, false, false).ask).toBe(false);
    // Resumed elsewhere: the menu goes with the pause.
    const mine = frame(menuPressed(MENU_CLOSED, true, false).state, true);
    expect(menuShown(frame(mine, false), false)).toBe('closed');
  });

  it('closes as the match ends, and does not open after', () => {
    const open = menuPressed(MENU_CLOSED, false, false).state;
    const over = frame(open, false, true);
    expect(menuShown(over, true)).toBe('closed');
    expect(menuPressed(over, true, true)).toEqual({ state: over, ask: null });
  });
});
