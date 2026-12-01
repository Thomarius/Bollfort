import { SHIP } from './decor.js';
import { flourishes } from './graphics.js';

/**
 * The campaign's screens' flourishes that need the page (PLAN §11 item 15, AN3): the ship on the
 * campaign's route, and the shine over an upgrade's card as it is chosen. The cards' dealing and
 * the cleared level's fanfare are the stylesheet's alone, under `body.flourishes`.
 */

/** How long the chosen card shines before the next screen takes its place. */
export const SHINE_MS = 520;

/** The route last sailed, so a co-op room drawn again at every change does not sail it again. */
let sailed = '';

/**
 * A ship on the route, parked over the level to be played next, having sailed there from the
 * level last cleared the first time this route is shown so (`key`: the campaign and its stage).
 * Nothing at Graphics Low or under Reduced motion, where the route marks the next level as before.
 */
export function sailRoute(root: ParentNode, key: string): void {
  if (!flourishes()) return;
  const path = root.querySelector<HTMLElement>('.campaign-path');
  const next = path?.querySelector<HTMLElement>('.path-stage.next') ?? null;
  if (path === null || path === undefined || next === null) return;
  const stages = [...path.querySelectorAll<HTMLElement>('.path-stage')];
  const from = stages
    .slice(0, stages.indexOf(next))
    .reverse()
    .find((stage) => stage.classList.contains('cleared'));
  const ship = document.createElement('span');
  ship.className = 'route-ship';
  ship.setAttribute('aria-hidden', 'true');
  ship.innerHTML = SHIP;
  const base = path.getBoundingClientRect();
  const middle = (stage: HTMLElement): number => {
    const rect = stage.getBoundingClientRect();
    return rect.left + rect.width / 2 - base.left;
  };
  ship.style.left = `${middle(next)}px`;
  ship.style.top = `${next.getBoundingClientRect().top - base.top}px`;
  if (from !== undefined && sailed !== key) {
    ship.style.setProperty('--sail-from', `${middle(from) - middle(next)}px`);
    ship.classList.add('sailing');
  }
  sailed = key;
  path.append(ship);
}

/**
 * A card chosen: it shines and the others fall back, and only then does `go` take the screen
 * on; at once at Graphics Low and under Reduced motion.
 */
export function chooseWithShine(card: HTMLElement, go: () => void): void {
  if (!flourishes()) {
    go();
    return;
  }
  const row = card.closest<HTMLElement>('.choice-cards');
  if (row?.classList.contains('choosing') === true) return;
  row?.classList.add('choosing');
  card.classList.add('chosen');
  setTimeout(go, SHINE_MS);
}
