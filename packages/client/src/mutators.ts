import {
  applyMutators,
  defaultConfigBundle,
  defaultRuleset,
  mutatorsExclude,
  type MutatorId,
  type MutatorsConfig,
  type TextKey,
} from '@bollfort/config';

import { CHECK, MARKS } from './campaignIcons.js';
import { escape } from './html.js';
import { t } from './i18n.js';
import { groupedMutators, MUTATOR_DIE, mutatorIcon } from './mutatorIcons.js';

/**
 * Mutators on screen (docs/MUTATORS.md §2): their names, lines and marks, the pills that show a
 * table's or a match's, and the window choosing them — a card a mutator under its group's heading,
 * a click turning it on or off at once, one excluded by a chosen one greyed with the reason; a
 * guest's the same window, the chosen only and nothing to change (the user's, 2026-12-03). Mouse
 * only; Done only closes.
 */

const CONFIG: MutatorsConfig = defaultConfigBundle.mutators;

/** Every mutator the table may choose, in the config's order. */
export function mutatorIds(config: MutatorsConfig = CONFIG): MutatorId[] {
  return Object.keys(config);
}

/** A mutator's name; its id where the locale has none, which `mutators.test.ts` forbids. */
export function mutatorName(id: MutatorId): string {
  return t(`mutator.${id}` as TextKey);
}

/** What a mutator does, in a line. */
export function mutatorWhat(id: MutatorId): string {
  return t(`mutator.${id}.what` as TextKey);
}

/**
 * Several mutators' marks side by side, at most `max` of them and the rest counted, for a pill or
 * a button whose room is fixed.
 */
export function mutatorIconRow(ids: readonly MutatorId[], max: number): string {
  const shown = ids.length > max ? ids.slice(0, max - 1) : ids;
  const more = ids.length - shown.length;
  return (
    `<span class="mutator-icons">${shown.map(mutatorIcon).join('')}` +
    `${more > 0 ? `<small>+${more}</small>` : ''}</span>`
  );
}

/** As many marks as a lobby's pill shows before counting the rest. */
const PILL_ICONS = 5;

/**
 * A table's mutators in the lobby's title line, which must keep its height (the testers',
 * 2026-12-03): one mutator its own pill, its mark and name; several one pill of their marks. On
 * hover, each with what it does, a line each; and a click opens the window to read them, the
 * chosen only (`installMutatorPills`), so a guest and a controller reach them too (the user's,
 * 2026-12-03) — a tournament's as well, whose lobby between matches is the place to review them.
 */
export function mutatorSummaryChip(ids: readonly MutatorId[]): string[] {
  if (ids.length === 0) return [];
  const lines = ids.map((id) => `${mutatorName(id)}: ${mutatorWhat(id)}`).join('\n');
  const names = ids.map(mutatorName).join(', ');
  const face =
    ids.length === 1
      ? `${mutatorIcon(ids[0]!)}<span>${escape(mutatorName(ids[0]!))}</span>`
      : mutatorIconRow(ids, PILL_ICONS);
  return [
    `<button type="button" class="chip mutator-chip" data-mutators-view="${escape(ids.join(','))}"` +
      ` data-tip="${escape(lines)}" data-tip-lines aria-label="${escape(names)}">${face}</button>`,
  ];
}

/** A match's mutators as pills, each its mark and name with what it does on hover. */
export function mutatorChips(ids: readonly MutatorId[]): string[] {
  // As `chip` makes them, with the line on hover.
  return ids.map(
    (id) =>
      `<span class="chip mutator-chip" data-tip="${escape(mutatorWhat(id))}">${mutatorIcon(id)}` +
      `<span>${escape(mutatorName(id))}</span></span>`,
  );
}

/**
 * As many marks as the HUD shows beside the round before it falls back to the flask and a count:
 * the bar's room is measured for eight players' figures at 1024 pixels, and three marks take what
 * the flask and a count did and a little more.
 */
export const HUD_ICONS = 3;

/**
 * The match's mutators beside the round in the HUD: each one's mark while there are few (the
 * user's, 2026-12-03), a flask counting them when there are more, the names on hover.
 */
export function mutatorMark(ids: readonly MutatorId[]): string {
  if (ids.length === 0) return '';
  const names = ids.map(mutatorName).join(' · ');
  const face =
    ids.length <= HUD_ICONS
      ? ids.map(mutatorIcon).join('')
      : `${MARKS.mutator}<small>${ids.length}</small>`;
  return `<span class="mutator-mark" data-tip="${escape(names)}" aria-label="${escape(names)}">${face}</span>`;
}

/** The chosen one that rules a mutator out, if any. */
function excludedBy(
  id: MutatorId,
  chosen: readonly MutatorId[],
  config: MutatorsConfig,
): MutatorId | null {
  return chosen.find((other) => other !== id && mutatorsExclude(config, id, other)) ?? null;
}

/** One mutator's card: its mark, name and line, and a tick in the corner while chosen. */
function card(id: MutatorId, on: boolean, blocker: MutatorId | null, readOnly: boolean): string {
  const why =
    blocker === null
      ? ''
      : `<span class="why">${mutatorIcon(blocker)}${escape(t('mutators.excludedBy', { name: mutatorName(blocker) }))}</span>`;
  const body =
    `<span class="mark">${mutatorIcon(id)}</span>` +
    `<span class="tick" aria-hidden="true">${CHECK}</span>` +
    `<span class="name">${escape(mutatorName(id))}</span>` +
    `<span class="what">${escape(mutatorWhat(id))}</span>${why}`;
  if (readOnly) return `<div class="mutator on">${body}</div>`;
  return (
    `<button type="button" class="mutator${on ? ' on' : ''}" data-mutator="${id}"` +
    ` aria-pressed="${on}"${blocker === null ? '' : ' disabled'}>${body}</button>`
  );
}

/**
 * The window's cards, under their groups' headings, for a choice as it stands; read only, the
 * chosen alone.
 */
export function mutatorMenuMarkup(
  chosen: readonly MutatorId[],
  config: MutatorsConfig = CONFIG,
  readOnly = false,
): string {
  if (readOnly) {
    // A few at most, so a list of its own, no group's heading over each.
    const cards = mutatorIds(config)
      .filter((id) => chosen.includes(id))
      .map((id) => card(id, true, null, true));
    return `<div class="mutator-groups"><div class="mutator-list">${cards.join('')}</div></div>`;
  }
  const offered = mutatorIds(config);
  const groups = groupedMutators(offered).map(([group, ids]) => {
    const cards = ids.map((id) => {
      const on = chosen.includes(id);
      return card(id, on, on ? null : excludedBy(id, chosen, config), readOnly);
    });
    return (
      `<section class="mutator-group"><h3>${escape(t(`mutators.group.${group}` as TextKey))}</h3>` +
      `<div class="mutator-list">${cards.join('')}</div></section>`
    );
  });
  return `<div class="mutator-groups">${groups.join('')}</div>`;
}

/**
 * What a choice makes of the match, for the window's foot: the rounds and lives it will play,
 * which Sprint and Sudden death change over the table's — or that it is the game as always.
 */
export function mutatorSummary(
  chosen: readonly MutatorId[],
  config: MutatorsConfig = CONFIG,
): string {
  if (chosen.length === 0) return escape(t('mutators.summaryNone'));
  const rules = applyMutators(defaultRuleset, chosen, config);
  const { maxRounds } = rules.scoring;
  const facts = [
    ...(maxRounds === null || maxRounds === undefined
      ? []
      : [t('lobby.roundsChip', { n: maxRounds })]),
    t('lobby.livesChip', { n: rules.elimination.continues + 1 }),
  ];
  return `${mutatorIconRow(chosen, 8)}<span>${escape(facts.join(' · '))}</span>`;
}

/**
 * A choice with one mutator turned on or off, kept in the config's order; null when it would
 * pair two that exclude each other, which the window never offers.
 */
export function toggledMutators(
  chosen: readonly MutatorId[],
  id: MutatorId,
  config: MutatorsConfig = CONFIG,
): MutatorId[] | null {
  if (chosen.includes(id)) return chosen.filter((other) => other !== id);
  if (excludedBy(id, chosen, config) !== null) return null;
  return mutatorIds(config).filter((other) => other === id || chosen.includes(other));
}

/**
 * Surprise me: two or three mutators drawn at random, never a pair that excludes each other and
 * never the choice as it stands, in the config's order. The page's own randomness: the choice is
 * sent to the table as any other is, so nothing of the simulation's draws on it.
 */
export function surpriseMutators(
  current: readonly MutatorId[],
  random: () => number = Math.random,
  config: MutatorsConfig = CONFIG,
): MutatorId[] {
  const ids = mutatorIds(config);
  for (let attempt = 0; attempt < 8; attempt++) {
    const want = 2 + Math.floor(random() * 2);
    const pool = [...ids];
    const picked: MutatorId[] = [];
    while (picked.length < want && pool.length > 0) {
      const [id] = pool.splice(Math.floor(random() * pool.length), 1);
      if (id !== undefined && excludedBy(id, picked, config) === null) picked.push(id);
    }
    const drawn = ids.filter((id) => picked.includes(id));
    if (drawn.join() !== current.join()) return drawn;
  }
  return [...current];
}

export interface MutatorMenuOptions {
  chosen: readonly MutatorId[];
  /** A change made, at once: to be sent to the table. Absent, the window only shows the choice. */
  onChoose?: (chosen: MutatorId[]) => void;
  click?: () => void;
  /** Whether the menu still has a table to choose for; it closes itself when not. */
  alive?: () => boolean;
}

export function openMutatorMenu(options: MutatorMenuOptions): void {
  let chosen = [...options.chosen];
  const onChoose = options.onChoose;
  const readOnly = onChoose === undefined;
  const click = options.click ?? ((): void => undefined);
  const root = document.createElement('div');
  root.className = `mutator-menu${readOnly ? ' read-only' : ''}`;
  const tools = readOnly
    ? ''
    : `<button type="button" class="clear" data-clear>${escape(t('mutators.clear'))}</button>` +
      `<button type="button" class="surprise" data-surprise>${MUTATOR_DIE}<span>${escape(t('mutators.surprise'))}</span></button>`;
  root.innerHTML =
    `<div class="panel" role="dialog" aria-label="${escape(t('mutators.title'))}">` +
    `<h2>${escape(t('mutators.title'))}</h2>` +
    `<p class="note">${escape(t(readOnly ? 'mutators.noteGuest' : 'mutators.note'))}</p>` +
    `<div class="choice"></div>` +
    `<div class="foot"><p class="summary"></p>${tools}` +
    `<button type="button" class="done" data-back>${escape(t('looks.done'))}</button></div></div>`;
  const list = root.querySelector<HTMLElement>('.choice')!;
  const summary = root.querySelector<HTMLElement>('.summary')!;
  const clear = root.querySelector<HTMLButtonElement>('[data-clear]');
  const render = (): void => {
    list.innerHTML = mutatorMenuMarkup(chosen, CONFIG, readOnly);
    summary.innerHTML = mutatorSummary(chosen);
    if (clear !== null) clear.disabled = chosen.length === 0;
  };
  const choose = (next: MutatorId[]): void => {
    click();
    chosen = next;
    onChoose?.(chosen);
    render();
  };
  const watch = window.setInterval(() => {
    if (options.alive !== undefined && !options.alive()) close();
  }, 300);
  const close = (): void => {
    window.clearInterval(watch);
    root.remove();
  };
  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === root) {
      close();
      return;
    }
    const row = target.closest<HTMLButtonElement>('button[data-mutator]');
    if (row !== null && !readOnly) {
      if (row.disabled) return;
      const next = toggledMutators(chosen, row.dataset['mutator'] ?? '');
      if (next !== null) choose(next);
      return;
    }
    if (target.closest('[data-clear]') !== null && !readOnly) {
      if (chosen.length > 0) choose([]);
      return;
    }
    if (target.closest('[data-surprise]') !== null && !readOnly) {
      choose(surpriseMutators(chosen));
      return;
    }
    if (target.closest('.done') !== null) {
      click();
      close();
    }
  });
  render();
  document.body.append(root);
}

/**
 * A mutators pill opens the window to read them by (`mutatorSummaryChip`): one listener on the
 * page for every pill, wherever it is drawn — the lobby's title line, a tournament's.
 */
export function installMutatorPills(click: () => void): void {
  document.addEventListener('click', (event) => {
    const pill = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-mutators-view]');
    if (pill === null || pill === undefined) return;
    const known = new Set(mutatorIds());
    const ids = (pill.dataset['mutatorsView'] ?? '').split(',').filter((id) => known.has(id));
    if (ids.length === 0) return;
    click();
    // The lobby is drawn again under the window at every change of the table, the pill with it:
    // the window stays while any pill does.
    openMutatorMenu({
      chosen: ids,
      click,
      alive: () => document.querySelector('[data-mutators-view]') !== null,
    });
  });
}
