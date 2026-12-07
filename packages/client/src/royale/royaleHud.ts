import { onLanguageChange, t } from '../i18n.js';
import type { Standings } from './standings.js';

/**
 * A battle royale's own HUD (docs/BATTLE_ROYALE.md §6.3): the standings — the rank among those
 * left, the cut line, who went out last — and the end, one's place and points with the way back,
 * in place of a match's summary, which a board of the game never reaches. Nobody else is seen
 * while building, so this is the mode's tension.
 *
 * The rank and the cut are a line in the bar (`barLine`, the HUD's `royaleLine`); the rest — the
 * cut said whole, the archnemesis, who went out — is on the card of the pause before each battle,
 * when nobody is aiming. A panel below the bar held it all once and covered the top-left island
 * (the test, 2026-12-07).
 */
export class RoyaleHud {
  private readonly card = document.createElement('div');
  private cardTimer: ReturnType<typeof setTimeout> | null = null;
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
    this.card.className = 'royale-card';
    this.card.hidden = true;
    document.body.append(this.end, this.card);
  }

  /**
   * The card of the pause before a battle (BR7): who the person meets there, each in their colour
   * on that battlefield with their rank, so they are known as the camera pulls out; below them the
   * standings' details. Taken down after `ms`, or as the next is shown.
   */
  showOpponents(
    title: string,
    rows: readonly { name: string; rank: number | null; colour: string; nemesis: boolean }[],
    ms: number,
  ): void {
    const items = rows
      .map(
        (row) =>
          `<li${row.nemesis ? ' class="nemesis"' : ''}><i style="background:${row.colour}"></i>` +
          `<span>${escapeText(row.name)}</span><b>${row.rank === null ? '' : escapeText(t('royale.rankShort', { rank: row.rank }))}</b></li>`,
      )
      .join('');
    this.card.innerHTML = `<h3>${escapeText(title)}</h3><ul>${items}</ul>${this.details()}`;
    this.card.hidden = false;
    this.card.classList.remove('shown');
    void this.card.offsetWidth;
    this.card.classList.add('shown');
    if (this.cardTimer !== null) clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => {
      this.card.classList.remove('shown');
      this.cardTimer = setTimeout(() => {
        this.card.hidden = true;
      }, 500);
    }, ms);
  }

  /** The standings' details for the card: the cut said whole, the archnemesis, who went out. */
  private details(): string {
    const standings = this.standings;
    if (standings === null || standings.final !== null) return '';
    const lines = [
      `<p class="${standings.danger ? 'royale-danger' : ''}">${escapeText(
        standings.cut > 0 ? t('royale.cut', { n: standings.cut }) : t('royale.noCut'),
      )}${standings.danger ? ` — ${escapeText(t('royale.danger'))}` : ''}</p>`,
      ...(standings.nemesis === null
        ? []
        : [
            `<p class="royale-nemesis">${escapeText(
              standings.nemesis.rank === null
                ? t('royale.nemesisOut', { name: standings.nemesis.name })
                : t('royale.nemesis', {
                    name: standings.nemesis.name,
                    rank: standings.nemesis.rank,
                  }),
            )}</p>`,
          ]),
      ...standings.lastOut.map(
        (p) =>
          `<small>${escapeText(t(p.by === 'cut' ? 'royale.outCut' : 'royale.outFailed', { name: p.name }))}</small>`,
      ),
    ];
    return `<div class="royale-details">${lines.join('')}</div>`;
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
    if (this.cardTimer !== null) clearTimeout(this.cardTimer);
    this.end.remove();
    this.card.remove();
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
