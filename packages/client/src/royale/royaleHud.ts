import { onLanguageChange, t } from '../i18n.js';
import type { Standings } from './standings.js';

/**
 * A battle royale's own HUD (docs/BATTLE_ROYALE.md §6.3): the standings — the rank among those
 * left, the cut line, who went out last — and the end, one's place and points with the way back,
 * in place of a match's summary, which a board of the game never reaches. Nobody else is seen
 * while building, so this is the mode's tension.
 *
 * The rank and the cut are a line in the bar (`barLine`, the HUD's `royaleLine`). A panel below
 * the bar held the rest once and covered the top-left island, then a card in the pause before each
 * battle, of whom it brings and the standings' details, which was hard to take in as the players
 * changed (the users' tests, 2026-12-07): who is met is now a banner over each island as the
 * battlefield comes in (`royaleTags.ts`).
 */
export class RoyaleHud {
  private readonly end = document.createElement('div');
  private shown = '';
  private standings: Standings | null = null;
  private readonly stopListening: () => void;

  constructor(leave: () => void) {
    this.end.className = 'royale-end';
    this.end.hidden = true;
    this.end.innerHTML =
      '<h2></h2><p class="royale-place"></p><p class="royale-score"></p>' +
      `<button class="royale-leave">${t('watching.back')}</button>`;
    this.end.querySelector('button')?.addEventListener('click', leave);
    this.stopListening = onLanguageChange(() => {
      const button = this.end.querySelector('button');
      if (button !== null) button.textContent = t('watching.back');
      this.shown = '';
    });
    document.body.append(this.end);
  }

  /**
   * The bar's line: rank among those left (only how many are left before any points, when a rank
   * is only the draw that breaks ties) and how many go out this round, red below the line. Empty
   * once out, the end card saying the rest.
   */
  barLine(): string {
    const standings = this.standings;
    if (standings === null || standings.final !== null) return '';
    const rank = standings.scored
      ? t('royale.rank', { rank: standings.rank, alive: standings.alive })
      : t('royale.alive', { alive: standings.alive });
    const cut = standings.cut > 0 ? t('royale.barCut', { n: standings.cut }) : t('royale.barNoCut');
    return (
      `<span class="royale-line${standings.danger ? ' royale-danger' : ''}">` +
      `${escapeText(rank)} · ${escapeText(cut)}</span>`
    );
  }

  update(standings: Standings): void {
    this.standings = standings;
    const key = JSON.stringify(standings);
    if (key === this.shown) return;
    this.shown = key;
    const { final } = standings;
    this.end.hidden = final === null;
    if (final !== null) {
      this.setText('h2', final.won ? t('royale.won') : t('royale.out'));
      this.setText(
        '.royale-place',
        t('end.yourPlace', { place: final.place, of: standings.total }),
      );
      this.setText('.royale-score', t('royale.points', { n: final.score }));
    }
  }

  private setText(selector: string, text: string): void {
    const node = this.end.querySelector(selector);
    if (node !== null) node.textContent = text;
  }

  destroy(): void {
    this.stopListening();
    this.end.remove();
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
