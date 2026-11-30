import { defaultArtConfig } from '@bollfort/config';

import { escape } from './html.js';
import { t } from './i18n.js';
import { shapeSvg } from './shapes.js';
import { store, stored } from './storage.js';

/**
 * A campaign player's colour (the user's, 2026-11-29): a slot of the players' palette, its shape
 * with it, chosen where a level is set — a solo level's intro, a co-op room, each seat's its own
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
 * The swatches (the menus' polish, 2026-11-30): one strip of equal cells, each tinted in its colour
 * with its shape centred on it, the chosen one ringed in its own colour and lifted; one another
 * seat holds is dimmed and struck through, not to be clicked (`taken`, its holder's name its tip).
 * Shown where a level is set — a solo level's intro and a co-op room alike — never in the
 * campaign's menu, so the colour is chosen in one place whatever the mode.
 */
export function colourPickerMarkup(
  chosen: number,
  /** The colours other seats hold, each with its holder's name. */
  taken: ReadonlyMap<number, string> = new Map(),
): string {
  const swatches = defaultArtConfig.players.map((palette, k) => {
    const shape = defaultArtConfig.playerShapes[k % defaultArtConfig.playerShapes.length]!;
    const off = taken.has(k);
    const holder = taken.get(k) ?? '';
    const classes = [
      'colour-choice',
      ...(k === chosen ? ['chosen'] : []),
      ...(off ? ['taken'] : []),
    ];
    const label = off && holder !== '' ? t('campaign.colourHeld', { name: holder }) : '';
    return (
      `<button type="button" class="${classes.join(' ')}" data-colour="${k}" style="--swatch:${escape(palette.base)}"${off ? ' disabled' : ''}` +
      ` aria-pressed="${k === chosen}" aria-label="${escape(t('campaign.colourN', { n: k + 1 }))}"` +
      `${label === '' ? '' : ` data-tip="${escape(label)}"`}>${shapeSvg(shape, palette.base)}</button>`
    );
  });
  return (
    `<div class="colour-picker"><span class="colour-label">${escape(t('campaign.colour'))}</span>` +
    `<div class="colour-swatches" role="group" aria-label="${escape(t('campaign.colour'))}">${swatches.join('')}</div></div>`
  );
}
