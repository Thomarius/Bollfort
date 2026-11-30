import { CHECK } from './campaignIcons.js';
import { escape } from './html.js';

/**
 * The menus' shared parts (the menus' polish, 2026-11-30), first made for the campaign's screens
 * and since used by the tournament's, the lobby's and the windows: a choice as a tile, a fact as a
 * pill, a rank as pips. Markup only, so a screen's choices are tested without a page.
 */

/**
 * A choice's tile: one size whether chosen or not — the choosing shown by its edge, its tint and a
 * tick in its corner, never by a change of lettering, which had made the chosen one grow (the
 * user's).
 */
export function tile(classes: string, data: string, on: boolean, inside: string): string {
  return (
    `<button type="button" class="tile ${classes}${on ? ' chosen' : ''}" ${data} aria-pressed="${on}"${on ? ' data-main' : ''}>` +
    `<span class="tile-check">${CHECK}</span>${inside}</button>`
  );
}

/**
 * A fact as a pill, its icon and its words: a screen says where things stand in a row of these
 * rather than in a line of small print.
 */
export function chip(icon: string, text: string, extra = ''): string {
  return `<span class="chip${extra}">${icon}<span>${escape(text)}</span></span>`;
}

/** A rank as pips, `level` of `count` lit (counted from 0): how much at a glance. */
export function rankPips(level: number, count: number): string {
  const pips = Array.from({ length: count }, (_, i) => `<i${i <= level ? ' class="on"' : ''}></i>`);
  return `<span class="rank" aria-hidden="true">${pips.join('')}</span>`;
}
