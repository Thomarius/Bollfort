import type { UpgradeKind } from '@bollfort/config';

/**
 * The campaign's icons (the menus' polish, 2026-11-30): line drawings on a 24-unit grid in the
 * text's colour, as the menus' own (`icons.ts`), so a chosen card's accent reaches them too. Shared
 * by the graph's badges and the screens' cards, so an upgrade is one mark wherever it is shown.
 */

const SVG = (body: string): string =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Each upgrade's mark; the Special tower card's is its tower's emblem once one is chosen. */
export const UPGRADE_ICONS: Record<UpgradeKind, string> = {
  shotSpeed: SVG('<circle cx="15" cy="12" r="4.5"/><path d="M2 8h6M1 12h7M2 16h6"/>'),
  firstHit: SVG(
    '<path d="M12 2.5l2 5.5 5.5-2-3 5 5 3.5-6 .5.5 6-4-4.5-4 4.5.5-6-6-.5 5-3.5-3-5 5.5 2z"/>',
  ),
  openingCannons: SVG(
    '<circle cx="8" cy="16" r="4"/><path d="M10.5 13 18 7.5"/><path d="M19 2v6M16 5h6"/>',
  ),
  tower: SVG('<path d="M6 21V9h12v12M5 9V4h3v2h2V4h4v2h2V4h3v5M10 21v-4h4v4"/>'),
  // A spiked mine on the waterline.
  seaMines: SVG(
    '<circle cx="12" cy="11" r="5"/><path d="M12 3v3M12 16v0M5 11h2M17 11h2M7 6l1.5 1.5M17 6l-1.5 1.5M2 20c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0 3.5-1 5 0"/>',
  ),
  // An ice crystal split by a block.
  icebreaker: SVG(
    '<path d="M12 2v20M4 7l16 10M20 7 4 17M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5"/><path d="M14 9l-3 3 3 3" stroke-width="2.5"/>',
  ),
  // The minor upgrades (CAMPAIGN §10.2). A hull on the water with a crack through it.
  weakHull: SVG(
    '<path d="M3 13h18l-2.5 5H5.5zM12 13V4l5 6h-5M11 13l1.5 2-1 1.5 1 1.5"/><path d="M2 21c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0 3.5-1 5 0"/>',
  ),
  // A soldier, crossed out.
  fewerGrunts: SVG('<circle cx="12" cy="7" r="3"/><path d="M6 21v-3a6 6 0 0 1 12 0v3M4 4l16 16"/>'),
  // Bricks with a shot glancing off them.
  sturdyMasonry: SVG(
    '<path d="M3 21V13h18v8zM3 17h18M8 13v4M16 13v4M12 17v4"/><path d="M5 3l5 6 5-4" stroke-dasharray="2 2"/>',
  ),
  // A powder keg.
  steadyPowder: SVG(
    '<path d="M7 4h10l1.5 8L17 20H7l-1.5-8z"/><path d="M6 8h12M6 16h12M17 4l2-2"/>',
  ),
  // A spyglass.
  lookouts: SVG(
    '<path d="M3 16l14-8 2.5 4.5-14 8zM8 13.5l1.8 3.2M12 11l1.8 3.2M19.5 9.5l1.5-1"/><path d="M5 21h4"/>',
  ),
  // A small cannon and a plus.
  spareGun: SVG(
    '<circle cx="8" cy="17" r="3.5"/><path d="M10 14.5 16 10"/><path d="M18 3v6M15 6h6"/>',
  ),
  // A chisel on a single block.
  chisel: SVG(
    '<rect x="4" y="13" width="8" height="8" rx="1"/><path d="M13 12l6-6 2 2-6 6zM12 13l1-1"/>',
  ),
};

/** The badge where an upgrade is still to come: a star. */
export const UPGRADE_BADGE = SVG(
  '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" fill="currentColor"/>',
);

/**
 * The badge where a minor upgrade is still to come (CAMPAIGN §10.2): a small diamond, told apart
 * from a major one's star by shape as well as size.
 */
export const MINOR_UPGRADE_BADGE = SVG('<path d="M12 4l7 8-7 8-7-8z" fill="currentColor"/>');

/** A difficulty's facts, each by its mark: continues, upgrades, points, where it starts. */
export const FACT_ICONS = {
  continues: SVG('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>'),
  upgrades: UPGRADE_BADGE,
  points: SVG(
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.5h3.75a1.75 1.75 0 0 1 0 3.5h-2.5a1.75 1.75 0 0 0 0 3.5H14.5"/>',
  ),
  start: SVG('<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>'),
} as const;

/** A head and shoulders, at a place across the box: one for each player of a card. */
function person(x: number, y: number, scale: number): string {
  const r = 3.2 * scale;
  const w = 6.5 * scale;
  return (
    `<circle cx="${x}" cy="${y - 4.5 * scale}" r="${r}"/>` +
    `<path d="M${x - w} ${y + 7 * scale}a${w} ${w * 0.95} 0 0 1 ${2 * w} 0"/>`
  );
}

/** One, two or three people, for the campaign's player count. */
export function playersIcon(n: number): string {
  if (n <= 1) return SVG(person(12, 10, 1));
  if (n === 2) return SVG(person(8, 11, 0.8) + person(16, 11, 0.8));
  return SVG(person(12, 9, 0.7) + person(5.5, 13, 0.62) + person(18.5, 13, 0.62));
}

/** The screens' other marks: the level's facts, the fleet's report and the campaign's ends. */
export const MARKS = {
  map: SVG(
    '<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  ),
  // A soldier in his helmet, a spear at his side.
  soldier: SVG(
    '<circle cx="11" cy="8.5" r="2.6"/><path d="M7.6 7.4a3.6 3.6 0 0 1 6.8 0M5 21v-2.5a6 6 0 0 1 12 0V21M20 3v18M18.5 5.5 20 3l1.5 2.5"/>',
  ),
  castle: SVG(
    '<path d="M4 21V10h3V7h2v3h6V7h2v3h3v11zM10 21v-4a2 2 0 0 1 4 0v4M4 10V7h2v3M18 10V7h2v3"/>',
  ),
  rounds: SVG('<path d="M6 3h12M6 21h12M7 3c0 5 10 7 10 18M17 3c0 5-10 7-10 18"/>'),
  trophy: SVG(
    '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  ),
  // A shield with a plus: every ship reinforced, a hit more to sink (CAMPAIGN §5.1).
  reinforced: SVG(
    '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="M12 9v6M9 12h6"/>',
  ),
  // A shield split down the middle: a level lost.
  broken: SVG(
    '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m12 3-2 5 3 3-2 4 1 6"/>',
  ),
  continues: FACT_ICONS.continues,
  points: FACT_ICONS.points,
  // A flask, bubbling: a mutator, the rules brewed otherwise (docs/MUTATORS.md).
  mutator: SVG(
    '<path d="M9 3h6M10 3v6l-5.4 9.3A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.7L14 9V3M7.2 15h9.6"/><circle cx="11" cy="18" r=".6"/><circle cx="14" cy="17.5" r=".6"/>',
  ),
} as const;

/**
 * A ship seen from the side, its sail in its kind's colour: the fleet's mark on the intro and the
 * level's report, so each kind reads as the board shows it.
 */
export function shipIcon(sail: string): string {
  return (
    `<svg class="icon ship" viewBox="0 0 24 24" aria-hidden="true">` +
    `<path d="M12 3v13" stroke="currentColor" stroke-width="1.6" fill="none"/>` +
    `<path d="M12.8 4.5 19 14h-6.2z" fill="${sail}" stroke="rgb(0 0 0 / 35%)" stroke-width="0.6"/>` +
    `<path d="M11.2 6 6.5 14h4.7z" fill="${sail}" stroke="rgb(0 0 0 / 35%)" stroke-width="0.6" opacity="0.85"/>` +
    `<path d="M3 16.5h18l-2.6 4H5.6z" fill="currentColor"/></svg>`
  );
}

/** A tick, for the chosen card's corner. */
export const CHECK = SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>');
