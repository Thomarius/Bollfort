import { flourishes } from './graphics.js';

/**
 * The menus' flourishes (PLAN §11 item 15, AN2) that need the page's help: where the last click
 * was, so the window it opens grows out from that side (`--from-x`, `--from-y` on the root, read
 * by the stylesheet's `window-from`), and a button's kick as it is let go. The rest is the
 * stylesheet's alone, under `body.flourishes` (`applyFlourishes`).
 */

/**
 * How long a click's place stays the place a window comes from: a window opened later, by a
 * server's answer or a timer, grows from the middle instead.
 */
const FROM_MS = 900;

/** The buttons that kick as they are let go: the menus' and the windows' over them. */
const KICKED = '.menu button, .how-to-play button, .look-gallery button, .tower-menu button';

/**
 * Where a click was, as an offset from the middle of the window in pixels: the pointer's, or
 * for a controller's or the keyboard's press (`detail` 0, no pointer) the middle of the button.
 */
export function clickOffset(
  click: { x: number; y: number; detail: number },
  target: { left: number; top: number; width: number; height: number } | null,
  viewport: { width: number; height: number },
): { x: number; y: number } | null {
  let x = click.x;
  let y = click.y;
  if (click.detail === 0) {
    if (target === null) return null;
    x = target.left + target.width / 2;
    y = target.top + target.height / 2;
  }
  return { x: Math.round(x - viewport.width / 2), y: Math.round(y - viewport.height / 2) };
}

export function installMenuMotion(): void {
  const root = document.documentElement;
  let clear: ReturnType<typeof setTimeout> | null = null;
  document.addEventListener(
    'click',
    (event) => {
      if (!flourishes()) return;
      const button = (event.target as Element | null)?.closest?.('button') ?? null;
      const offset = clickOffset(
        { x: event.clientX, y: event.clientY, detail: event.detail },
        button?.getBoundingClientRect() ?? null,
        { width: innerWidth, height: innerHeight },
      );
      if (offset !== null) {
        root.style.setProperty('--from-x', `${offset.x}px`);
        root.style.setProperty('--from-y', `${offset.y}px`);
        if (clear !== null) clearTimeout(clear);
        clear = setTimeout(() => {
          root.style.removeProperty('--from-x');
          root.style.removeProperty('--from-y');
        }, FROM_MS);
      }
      if (button !== null && !button.disabled && button.matches(KICKED)) kick(button);
    },
    // Before the button's own handler, which may write the next window at once.
    { capture: true },
  );
}

/** The kick, started again by each press. */
function kick(button: HTMLElement): void {
  button.classList.remove('kicked');
  void button.offsetWidth;
  button.classList.add('kicked');
  button.addEventListener('animationend', () => button.classList.remove('kicked'), { once: true });
}
