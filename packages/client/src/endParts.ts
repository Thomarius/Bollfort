import { botBadge } from './botBadge.js';
import { playerCssColour } from './colours.js';
import { escape } from './html.js';
import { t } from './i18n.js';
import { ICONS } from './icons.js';
import { playerShape, shapeSvg } from './shapes.js';
import { avatarImg } from './steam/avatars.js';

/**
 * The parts every mode's end shares (the end screens made one, 2026-12-11): a match's summary over
 * the board — versus, a campaign level, a battle royale (`endScreen.ts`) — and a run's end as a
 * page — a tournament's ceremony, a campaign's victory or defeat. Markup only, so each is tested
 * without a page. What differs by mode — the tables' columns, the charts, the roads — stays with
 * the mode.
 */

/** One place on a podium: who, in markup already escaped, their points, and their place. */
export interface PodiumStep {
  names: string;
  score?: number | undefined;
  /** The place shown on the block, 1 the best: sides out together share one. */
  place: number;
  you?: boolean;
}

/**
 * The first places on a podium, best first in `steps`, shown 2 1 3 4 — the first raised in the
 * middle and crowned — in the look's own surfaces and accent, the blocks rising third to first.
 * The scores count up where the end screen counts (`data-count`).
 */
export function podiumMarkup(steps: readonly PodiumStep[], label = t('royale.end.podium')): string {
  if (steps.length === 0) return '';
  const n = steps.length;
  const items = steps.map(
    (step, at) =>
      `<li class="step p${at + 1}${step.you === true ? ' you' : ''}" style="--rise:${n - 1 - at}">` +
      (at === 0 ? `<span class="crown">${ICONS.crown}</span>` : '') +
      `<span class="names">${step.names}</span>` +
      (step.score === undefined ? '' : `<b data-count="${step.score}">${step.score}</b>`) +
      `<span class="block">${step.place}</span></li>`,
  );
  const shown = n > 1 ? [items[1], items[0], ...items.slice(2)] : items;
  return `<ol class="podium" aria-label="${escape(label)}">${shown.join('')}</ol>`;
}

/** A figure as a tile: its icon, the figure large, what it counts, and where there is a share, a meter. */
export interface FigureTile {
  value: string;
  label: string;
  icon?: string;
  /** A share from 0 to 1, drawn as a meter under the label. */
  share?: number;
  /** `good` or `bad` colours the figure; anything else is a class of the mode's own. */
  tone?: string;
}

/** Figures as equal tiles in a row: a campaign level's report, a tournament's figures and tab. */
export function figureTiles(tiles: readonly FigureTile[], classes = ''): string {
  const items = tiles.map(
    (f) =>
      `<li class="figure-tile${f.tone === undefined || f.tone === '' ? '' : ` ${f.tone}`}">` +
      `${f.icon ?? ''}<b>${escape(f.value)}</b><small>${escape(f.label)}</small>` +
      (f.share === undefined
        ? ''
        : `<i class="meter"><i style="width:${Math.round(Math.min(1, Math.max(0, f.share)) * 100)}%"></i></i>`) +
      `</li>`,
  );
  return `<ul class="figure-tiles${classes === '' ? '' : ` ${classes}`}" style="--tiles:${tiles.length}">${items.join('')}</ul>`;
}

/** A line under a headline in a pill: what a match's result did to its tournament or campaign. */
export function contextLine(text: string, icon = ''): string {
  return `<p class="context-line">${icon}<span>${escape(text)}</span></p>`;
}

/**
 * Confetti over the winners, in the look's accent and three colours: a fixed scatter, so the page
 * needs no random numbers and every showing is the same. None under Reduced motion.
 */
export function confetti(): string {
  const pieces = Array.from({ length: 36 }, (_, i) => {
    const left = (i * 37) % 100;
    const delay = ((i * 53) % 24) / 10;
    const spin = (i * 71) % 360;
    const hue = i % 4;
    return `<i class="c${hue}" style="left:${left}%;animation-delay:${delay}s;--spin:${spin}deg"></i>`;
  });
  return `<div class="confetti" aria-hidden="true">${pieces.join('')}</div>`;
}

/** A run's end as a page: what goes in it, top to bottom. */
export interface EndingPage {
  /** The page's own classes: its mode's, and whether won. */
  classes: string;
  /** Over the title: an icon in a disc, or the tournament's cup. */
  emblem: string;
  title: string;
  /** The line under the title, escaped here. */
  lead: string;
  /** Markup under the lead: the members, the champion, the total. */
  extra?: string;
  /** The figures: pills, tiles, a podium. */
  body: string;
  /** The run's path: the campaign's levels, the tournament's road. */
  path: string;
  /** The buttons, the way on primary. */
  buttons: string;
  celebrate?: boolean;
}

/**
 * The end of a campaign or a tournament, won or lost, in one layout (the campaign's of 2026-11-30,
 * the tournament's since 2026-12-11): confetti for a win, an emblem over the title, a line, the
 * figures, the run's path and the way on.
 */
export function endingPageMarkup(page: EndingPage): string {
  return `
    <div class="menu ending-page ${page.classes}">
      ${page.celebrate === true ? confetti() : ''}
      <div class="ending-emblem">${page.emblem}</div>
      <h1>${escape(page.title)}</h1>
      ${page.lead === '' ? '' : `<p class="ending-lead">${escape(page.lead)}</p>`}
      ${page.extra ?? ''}
      ${page.body}
      ${page.path}
      <div class="ending-go">${page.buttons}</div>
    </div>`;
}

/** The winner's cell, crowned, or a place's number: the first column of a summary's table. */
export function rankCell(place: number, won: boolean): string {
  return won
    ? `<td class="rank"><span class="crown" data-tip="${escape(t('end.winner'))}" data-tip-side="right">${ICONS.crown}</span></td>`
    : `<td class="rank">${place}</td>`;
}

/** A summary's row: the winner's edged, those out faded, the viewer's banded. */
export function rowClasses(won: boolean, out: boolean, mine: boolean): string {
  return [won ? 'winner' : '', out ? 'out' : '', mine ? 'you' : ''].filter(Boolean).join(' ');
}

/** The charts' own pixels, inside their view box's margins for the scale. */
export const CHART_W = 520;
export const CHART_H = 150;
export const CHART_LEFT = 44;
export const CHART_TOP = 12;
export const CHART_BOX_W = CHART_W + CHART_LEFT + 16;
const CHART_BOX_H = CHART_H + CHART_TOP + 22;

/** Which of `n` rounds a chart numbers along its foot: every one, or every other beyond twelve. */
export function ticked(i: number, n: number): boolean {
  return (i + 1) % (n > 12 ? 2 : 1) === 0 || i === n - 1;
}

/** A round's number on a chart's foot, at `x`. */
export function tickLabel(x: number, text: string | number, anchor = 'middle'): string {
  return `<text x="${x}" y="${CHART_H + 16}" class="scale" text-anchor="${anchor}">${text}</text>`;
}

/** A value on a chart's scale, beside it at `y`. */
export function scaleLabel(y: number | string, text: string | number): string {
  return `<text x="-8" y="${y}" class="scale" text-anchor="end" dominant-baseline="middle">${text}</text>`;
}

/**
 * A summary's chart: its caption, the drawing in the shared frame — a scale down the left, the
 * rounds along the foot — and `after`, what goes beside the drawing (the hover's tip).
 */
export function chartFrame(classes: string, caption: string, svg: string, after = ''): string {
  return (
    `<figure class="score-chart${classes === '' ? '' : ` ${classes}`}"><figcaption>${caption}</figcaption>` +
    `<svg viewBox="-${CHART_LEFT} -${CHART_TOP} ${CHART_BOX_W} ${CHART_BOX_H}" preserveAspectRatio="xMidYMid meet" aria-label="${escape(caption)}">` +
    `${svg}</svg>${after}</figure>`
  );
}

/** A player in a summary's table: their shape in their colour, their picture, a bot's badge, their name. */
export function whoCell(
  player: number,
  name: string,
  isBot: boolean,
  avatar: string | undefined,
): string {
  return (
    `<td class="who">${shapeSvg(playerShape(player), playerCssColour(player))}${avatarImg(avatar)}` +
    `<span class="name">${isBot ? botBadge() : ''}${escape(name)}</span></td>`
  );
}
