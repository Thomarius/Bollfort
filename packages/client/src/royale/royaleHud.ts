import { onLanguageChange, t } from '../i18n.js';
import type { Standings } from './standings.js';

/**
 * A battle royale's own HUD (docs/BATTLE_ROYALE.md §6.3): the standings in a panel below the
 * bar — the rank among those left, the cut line, who went out last — and the end, one's place and
 * points with the way back, in place of a match's summary, which a board of the game never
 * reaches. Nobody else is seen while building, so this is the mode's tension.
 */
export class RoyaleHud {
  private readonly panel = document.createElement('div');
  private readonly card = document.createElement('div');
  private cardTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly end = document.createElement('div');
  private shown = '';
  private readonly stopListening: () => void;

  constructor(leave: () => void) {
    this.panel.className = 'royale-standings';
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
    document.body.append(this.panel, this.end, this.card);
  }

  /**
   * The card of the pause before a battle (BR7): who the person meets there, each in their colour
   * on that battlefield with their rank, so they are known as the camera pulls out. Taken down
   * after `ms`, or as the next is shown.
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
    this.card.innerHTML = `<h3>${escapeText(title)}</h3><ul>${items}</ul>`;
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

  update(standings: Standings): void {
    const key = JSON.stringify(standings);
    if (key === this.shown) return;
    this.shown = key;
    const { final } = standings;
    this.panel.hidden = final !== null;
    this.end.hidden = final === null;
    if (final !== null) {
      this.setText('h2', final.won ? t('royale.won') : t('royale.out'));
      this.setText(
        '.royale-place',
        t('end.yourPlace', { place: final.place, of: standings.total }),
      );
      this.setText('.royale-score', t('royale.points', { n: final.score }));
      return;
    }
    const lines = [
      `<strong>${
        standings.scored
          ? t('royale.rank', { rank: standings.rank, alive: standings.alive })
          : t('royale.alive', { alive: standings.alive })
      }</strong>`,
      `<span class="${standings.danger ? 'royale-danger' : ''}">${
        standings.cut > 0 ? t('royale.cut', { n: standings.cut }) : t('royale.noCut')
      }${standings.danger ? ` — ${t('royale.danger')}` : ''}</span>`,
      ...(standings.nemesis === null
        ? []
        : [
            `<span class="royale-nemesis">${escapeText(
              standings.nemesis.rank === null
                ? t('royale.nemesisOut', { name: standings.nemesis.name })
                : t('royale.nemesis', {
                    name: standings.nemesis.name,
                    rank: standings.nemesis.rank,
                  }),
            )}</span>`,
          ]),
      ...standings.lastOut.map(
        (p) =>
          `<small>${escapeText(t(p.by === 'cut' ? 'royale.outCut' : 'royale.outFailed', { name: p.name }))}</small>`,
      ),
    ];
    this.panel.innerHTML = lines.join('');
  }

  private setText(selector: string, text: string): void {
    const node = this.end.querySelector(selector);
    if (node !== null) node.textContent = text;
  }

  destroy(): void {
    this.stopListening();
    if (this.cardTimer !== null) clearTimeout(this.cardTimer);
    this.panel.remove();
    this.end.remove();
    this.card.remove();
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
