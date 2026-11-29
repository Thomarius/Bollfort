import { defaultArtConfig } from '@bollfort/config';

import { escape } from './html.js';
import { t } from './i18n.js';
import { shapeSvg } from './shapes.js';
import { store, stored } from './storage.js';

/**
 * A campaign player's colour (the user's, 2026-11-29): a slot of the players' palette, its shape
 * with it, chosen in the campaign's menu for a solo run and in a co-op room, each seat's its own
 * there. The last chosen is remembered on this computer and asked for again where it is free.
 */

const COLOUR_KEY = 'bollfort.colour';

/** The slots to choose from: the players' palette, as every match draws it. */
export const COLOUR_SLOTS = defaultArtConfig.players.length;

/** The colour last chosen here, or the first. */
export function storedColour(): number {
  const n = Number(stored(COLOUR_KEY));
  return Number.isInteger(n) && n >= 0 && n < COLOUR_SLOTS ? n : 0;
}

export function saveColour(colour: number): void {
  store(COLOUR_KEY, String(colour));
}

/**
 * The swatches: each slot's colour and shape, the chosen one marked, those another seat holds
 * greyed and not to be clicked (`taken`).
 */
export function colourPickerMarkup(chosen: number, taken: ReadonlySet<number> = new Set()): string {
  const swatches = defaultArtConfig.players.map((palette, k) => {
    const shape = defaultArtConfig.playerShapes[k % defaultArtConfig.playerShapes.length]!;
    const off = taken.has(k);
    const classes = [
      'colour-choice',
      ...(k === chosen ? ['chosen'] : []),
      ...(off ? ['taken'] : []),
    ];
    return (
      `<button class="${classes.join(' ')}" data-colour="${k}"${off ? ' disabled' : ''}` +
      ` aria-pressed="${k === chosen}" aria-label="${escape(t('campaign.colourN', { n: k + 1 }))}">` +
      `${shapeSvg(shape, palette.base)}</button>`
    );
  });
  return (
    `<div class="colour-picker"><span class="note">${escape(t('campaign.colour'))}</span>` +
    `<div class="colour-swatches">${swatches.join('')}</div></div>`
  );
}
