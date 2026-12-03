import type { MutatorId } from '@bollfort/config';

import { MARKS, UPGRADE_ICONS } from './campaignIcons.js';

/**
 * Each mutator's mark (the mutators' polish, 2026-12-03): line drawings on the campaign's 24-unit
 * grid in the text's colour, so the window's cards, the lobby's pills, the HUD and the end screen
 * show one mutator by one mark. Where a mutator is a thing the campaign already draws, it wears
 * that mark: Grunts the campaign's soldier, Arsenal the Opening cannons upgrade's gun and plus.
 * `?icons=mutators` shows them all at the sizes they are used.
 */

const SVG = (body: string): string =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** A tile of a piece, as the pieces' marks draw them. */
const cell = (x: number, y: number, size = 6): string =>
  `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="1"/>`;

export const MUTATOR_ICONS: Record<string, string> = {
  // A skull: one life.
  suddenDeath: SVG(
    '<path d="M12 3a7.5 7.5 0 0 0-7.5 7.5c0 2.6 1.3 4.5 3 5.5V20h9v-4c1.7-1 3-2.9 3-5.5A7.5 7.5 0 0 0 12 3z"/>' +
      '<circle cx="9.2" cy="11" r="1.4" fill="currentColor"/><circle cx="14.8" cy="11" r="1.4" fill="currentColor"/>' +
      '<path d="M10.5 20v-2.5M13.5 20v-2.5"/>',
  ),
  // A stopwatch: half the time to build.
  rushHour: SVG(
    '<circle cx="12" cy="13.5" r="7.5"/><path d="M10 2.5h4M12 2.5V6M12 13.5l3.2-3.2M18.6 6.4l1.4-1.4"/>',
  ),
  // Skip to the end: a short match. Not an hourglass, which is the rounds' pill.
  sprint: SVG('<path d="M3 6v12l7.5-6zM11 6v12l7.5-6zM21 6v12"/>'),
  // A coin marked ×2.
  goldenRound: SVG(
    '<circle cx="12" cy="12" r="9"/><path d="M7 9.5l3.5 5M10.5 9.5l-3.5 5M13 10.2a1.8 1.8 0 0 1 3.6 0c0 1.6-3.6 2.8-3.6 4.3h3.6"/>',
  ),
  // A gun on its wheel rolling free, its barrel raised.
  looseCannons: SVG(
    '<circle cx="12" cy="16" r="4"/><path d="M14.5 13 21 8.5"/><path d="M2.5 12.5h4M3.5 16h3M2.5 19.5h4"/>',
  ),
  // Two blocks meeting at a corner, which seals under this mutator.
  sloppyMasonry: SVG(
    '<rect x="3.5" y="3.5" width="8.5" height="8.5" rx="1"/><rect x="12" y="12" width="8.5" height="8.5" rx="1"/>',
  ),
  arsenal: UPGRADE_ICONS.openingCannons,
  // One tile dropped into a one-tile gap in a wall.
  easyPatching: SVG(
    '<path d="M2.5 21v-7.5H9V17h6v-3.5h6.5V21z"/>' +
      cell(9, 2.5) +
      '<path d="M12 10.5v3M10.3 12l1.7 1.8 1.7-1.8"/>',
  ),
  // The four-tile T, the only piece dealt.
  purist: SVG(cell(3, 6) + cell(9, 6) + cell(15, 6) + cell(9, 12)),
  // An L-piece under a padlock: it cannot be turned.
  stiffPieces: SVG(
    cell(2.5, 2.5) +
      cell(2.5, 8.5) +
      cell(8.5, 8.5) +
      '<rect x="13.5" y="15" width="8" height="6.5" rx="1"/><path d="M15.5 15v-2.2a2 2 0 0 1 4 0V15"/>',
  ),
  // An eight-tile stair, with a spark: the odd piece.
  crazyTiles: SVG('<path d="M3 21v-5h4v-4h4V8h4V4h5v4h-4v4h-4v4H8v5z"/><path d="M5 4v4M3 6h4"/>'),
  // A wall of blocks, cracked through.
  earthquake: SVG(
    '<path d="M3 5h18v14H3z"/><path d="M3 12h6.5M15 12h6"/><path d="M13 5l-2.5 4 3.5 3-3 3.5 1.5 3.5" stroke-width="2.4"/>',
  ),
  // A snowflake.
  iceAge: SVG(
    '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8"/>' +
      '<path d="M9.8 4.3 12 6.3l2.2-2M9.8 19.7l2.2-2 2.2 2M4.2 10.9 6.9 10l-.6-2.9M17.7 16.9l-.6-2.9 2.7-.9M4.2 13.1l2.7.9-.6 2.9M17.7 7.1l-.6 2.9 2.7.9"/>',
  ),
  grunts: MARKS.soldier,
};

/** A die, for the window's Surprise me. */
export const MUTATOR_DIE = SVG(
  '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/>' +
    ['8.5 8.5', '15.5 8.5', '12 12', '8.5 15.5', '15.5 15.5']
      .map((at) => {
        const [x, y] = at.split(' ');
        return `<circle cx="${x}" cy="${y}" r="1.3" fill="currentColor" stroke="none"/>`;
      })
      .join(''),
);

/** A mutator's mark; the flask for one the table has no mark for. */
export function mutatorIcon(id: MutatorId): string {
  return MUTATOR_ICONS[id] ?? MARKS.mutator;
}

/**
 * The window's groups, in their order (the user's, 2026-12-03): the mutators each holds, by the
 * part of the game they change. Every mutator the config offers is in one, which
 * `mutators.test.ts` holds; one the client does not know yet joins the last.
 */
export const MUTATOR_GROUPS = [
  { id: 'pace', mutators: ['rushHour', 'sprint', 'suddenDeath', 'goldenRound'] },
  { id: 'pieces', mutators: ['easyPatching', 'purist', 'stiffPieces', 'crazyTiles'] },
  { id: 'guns', mutators: ['looseCannons', 'sloppyMasonry', 'arsenal'] },
  { id: 'hazards', mutators: ['earthquake', 'iceAge', 'grunts'] },
] as const;

export type MutatorGroupId = (typeof MUTATOR_GROUPS)[number]['id'];

/** The ids offered, grouped, each group's in its order; any unknown to the groups in the last. */
export function groupedMutators(offered: readonly MutatorId[]): [MutatorGroupId, MutatorId[]][] {
  const placed = new Set<string>(MUTATOR_GROUPS.flatMap((group) => group.mutators));
  const groups = MUTATOR_GROUPS.map((group): [MutatorGroupId, MutatorId[]] => [
    group.id,
    group.mutators.filter((id) => offered.includes(id)),
  ]);
  const unplaced = offered.filter((id) => !placed.has(id));
  groups[groups.length - 1]![1].push(...unplaced);
  return groups.filter(([, ids]) => ids.length > 0);
}

/** A page of every mutator's mark at the sizes it is shown (`?icons=mutators`). */
export function showMutatorIconSheet(names: (id: MutatorId) => string): void {
  const sizes = [14, 15, 24, 48];
  const rows = Object.keys(MUTATOR_ICONS).map(
    (id) =>
      `<tr><th>${names(id)}</th>${sizes.map((s) => `<td style="--s:${s}px">${mutatorIcon(id)}</td>`).join('')}</tr>`,
  );
  document.body.innerHTML =
    `<style>body{background:#1d1f27;color:#e8e4da;font:14px sans-serif;padding:16px}` +
    `table{border-collapse:collapse}th{text-align:left;padding:4px 16px 4px 0;font-weight:600}` +
    `td{padding:4px 14px;color:#f0b44c}td svg{width:var(--s);height:var(--s);display:block}` +
    `.light td{color:#3a3020}.light{background:#efe6d2}</style>` +
    `<table>${rows.join('')}</table><table class="light">${rows.join('')}</table>`;
}
