import {
  defaultConfigBundle,
  mutatorsExclude,
  type MutatorId,
  type MutatorsConfig,
  type TextKey,
} from '@bollfort/config';

import { MARKS } from './campaignIcons.js';
import { escape } from './html.js';
import { t } from './i18n.js';

/**
 * Mutators on screen (docs/MUTATORS.md §2): their names and lines, the chips that show a table's
 * or a match's, and the host's window choosing them — a row a mutator, a click turning it on or
 * off at once, one excluded by a chosen one greyed with the reason. Mouse only; Done only closes.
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
 * A table's mutators in the lobby's title line, which must keep its height (the testers',
 * 2026-12-03): one mutator its own pill, several one pill counting them. On hover, each with what
 * it does, a line each, so every one played can be read there — a tournament's too, whose lobby
 * between matches is the place to review them (the user's, 2026-12-03).
 */
export function mutatorSummaryChip(ids: readonly MutatorId[]): string[] {
  if (ids.length <= 1) return mutatorChips(ids);
  const lines = ids.map((id) => `${mutatorName(id)}: ${mutatorWhat(id)}`).join('\n');
  return [
    `<span class="chip mutator-chip" data-tip="${escape(lines)}" data-tip-lines>${MARKS.mutator}` +
      `<span>${escape(t('lobby.mutatorsChip', { n: ids.length }))}</span></span>`,
  ];
}

/** A table's or a match's mutators as pills, each its name with what it does on hover. */
export function mutatorChips(ids: readonly MutatorId[]): string[] {
  // As `chip` makes them, with the line on hover.
  return ids.map(
    (id) =>
      `<span class="chip mutator-chip" data-tip="${escape(mutatorWhat(id))}">${MARKS.mutator}` +
      `<span>${escape(mutatorName(id))}</span></span>`,
  );
}

/**
 * The match's mutators beside the round in the HUD: a flask, counted when there are several, the
 * names on hover. Small, since the bar's room is measured for the players' figures.
 */
export function mutatorMark(ids: readonly MutatorId[]): string {
  if (ids.length === 0) return '';
  const names = ids.map(mutatorName).join(' · ');
  const count = ids.length > 1 ? `<small>${ids.length}</small>` : '';
  return `<span class="mutator-mark" data-tip="${escape(names)}" aria-label="${escape(names)}">${MARKS.mutator}${count}</span>`;
}

/** The chosen one that rules a mutator out, if any. */
function excludedBy(
  id: MutatorId,
  chosen: readonly MutatorId[],
  config: MutatorsConfig,
): MutatorId | null {
  return chosen.find((other) => other !== id && mutatorsExclude(config, id, other)) ?? null;
}

/** The window's rows, for a choice as it stands. */
export function mutatorMenuMarkup(
  chosen: readonly MutatorId[],
  config: MutatorsConfig = CONFIG,
): string {
  const rows = mutatorIds(config).map((id) => {
    const on = chosen.includes(id);
    const blocker = on ? null : excludedBy(id, chosen, config);
    const why =
      blocker === null
        ? ''
        : `<span class="why">${escape(t('mutators.excludedBy', { name: mutatorName(blocker) }))}</span>`;
    return (
      `<button type="button" class="mutator${on ? ' on' : ''}" data-mutator="${id}"` +
      ` aria-pressed="${on}"${blocker === null ? '' : ' disabled'}>` +
      `<span class="tick" aria-hidden="true"></span>` +
      `<span class="name">${escape(mutatorName(id))}</span>` +
      `<span class="what">${escape(mutatorWhat(id))}</span>${why}</button>`
    );
  });
  return `<div class="mutator-list">${rows.join('')}</div>`;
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

export interface MutatorMenuOptions {
  chosen: readonly MutatorId[];
  /** A change made, at once: to be sent to the table. */
  onChoose: (chosen: MutatorId[]) => void;
  click?: () => void;
  /** Whether the menu still has a table to choose for; it closes itself when not. */
  alive?: () => boolean;
}

export function openMutatorMenu(options: MutatorMenuOptions): void {
  let chosen = [...options.chosen];
  const click = options.click ?? ((): void => undefined);
  const root = document.createElement('div');
  root.className = 'mutator-menu';
  root.innerHTML =
    `<div class="panel" role="dialog" aria-label="${escape(t('mutators.title'))}">` +
    `<h2>${escape(t('mutators.title'))}</h2><p class="note">${escape(t('mutators.note'))}</p>` +
    `<div class="choice"></div>` +
    `<div class="foot"><button type="button" class="done" data-back>${escape(t('looks.done'))}</button></div></div>`;
  const list = root.querySelector<HTMLElement>('.choice')!;
  const render = (): void => {
    list.innerHTML = mutatorMenuMarkup(chosen);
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
    const row = target.closest<HTMLButtonElement>('[data-mutator]');
    if (row !== null) {
      if (row.disabled) return;
      const next = toggledMutators(chosen, row.dataset['mutator'] ?? '');
      if (next === null) return;
      click();
      chosen = next;
      options.onChoose(chosen);
      render();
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
