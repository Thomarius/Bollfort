import type { ArtConfig } from '@bollfort/config';

import { onLanguageChange, t } from '../i18n.js';
import { motionReduced } from '../motion.js';
import { leaderboardMoment, type Leaderboard, type LeaderboardRow } from './leaderboard.js';

/** What the screen hands the overlay each frame while the leaderboard is up. */
export interface LeaderboardShown {
  board: Leaderboard;
  round: number;
  /** How far into its showing, by the board's clock. */
  elapsedMs: number;
  /** False for a page come back mid-moment: the final state at once (§9.4). */
  animate: boolean;
}

/**
 * A battle royale's leaderboard between build and cannon phase (docs/BATTLE_ROYALE.md §9.4), over
 * the board in the HUD's skin: the rows in last round's order at last round's points, the totals
 * counting up, the rows sliding to their new places with ▲/▼, the cut line dropping and the rows
 * below it turning red, the cut and the fallen struck through. Each row is placed by a transform,
 * so the slide is a transition the compositor plays; the rows are built once a round and only
 * their classes, places and numbers change after. Under reduced motion, the final state faded in.
 */
export class RoyaleLeaderboard {
  private readonly root = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly list = document.createElement('ol');
  private readonly line = document.createElement('li');
  private readonly note = document.createElement('p');
  private readonly fell = document.createElement('p');
  /** The person's board resolved and held, waiting for the others (§9.6). */
  private readonly waitingLine = document.createElement('p');
  /** The round built, and its rows' elements by side. */
  private built: { key: string; rows: Map<number, HTMLElement>; gaps: HTMLElement[] } | null = null;
  private shown: LeaderboardShown | null = null;
  private drawn = '';
  private readonly stopListening: () => void;

  constructor(private readonly steps: ArtConfig['royaleStandings']) {
    this.root.className = 'royale-board';
    this.root.hidden = true;
    this.list.className = 'royale-board-rows';
    this.line.className = 'royale-board-line';
    this.note.className = 'royale-board-note';
    this.fell.className = 'royale-board-fell';
    this.root.style.setProperty('--royale-slide-ms', `${steps.slideMs}ms`);
    this.root.append(this.title, this.list, this.note, this.fell);
    this.waitingLine.className = 'royale-waiting';
    this.waitingLine.hidden = true;
    this.stopListening = onLanguageChange(() => {
      this.built = null;
      this.drawn = '';
      this.waitingLine.textContent = t('royale.waiting');
      if (this.shown !== null) this.show(this.shown);
    });
    this.waitingLine.textContent = t('royale.waiting');
    document.body.append(this.root, this.waitingLine);
  }

  /** Up, at this moment of its showing; drawn only where something changed. */
  show(shown: LeaderboardShown): void {
    this.shown = shown;
    const { board, round } = shown;
    const key = `${round}:${JSON.stringify(board)}`;
    if (this.built?.key !== key) this.build(key, board, round);
    const reduced = motionReduced();
    const animate = shown.animate && !reduced;
    const moment = leaderboardMoment(shown.elapsedMs, this.steps, board.grace, animate);
    const count = Math.round(moment.count * 100);
    const drawn = `${key}:${count}:${moment.slid}:${moment.line}:${moment.struck}:${animate}`;
    if (drawn === this.drawn && !this.root.hidden) return;
    this.drawn = drawn;
    this.root.classList.toggle('still', !animate);
    this.root.hidden = false;
    this.place(board, moment);
  }

  /** "Waiting for the other islands…", or not. */
  waiting(on: boolean): void {
    if (this.waitingLine.hidden === !on) return;
    this.waitingLine.hidden = !on;
  }

  hide(): void {
    this.shown = null;
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.built = null;
    this.drawn = '';
  }

  private build(key: string, board: Leaderboard, round: number): void {
    this.title.textContent = t('royale.board.title', { round });
    const rows = new Map<number, HTMLElement>();
    const gaps: HTMLElement[] = [];
    const items: HTMLElement[] = [];
    for (const row of board.rows) {
      const item = document.createElement('li');
      if (row === 'gap') {
        item.className = 'royale-board-gap';
        item.textContent = '…';
        gaps.push(item);
      } else {
        item.className = 'royale-board-row';
        item.classList.toggle('you', row.you);
        item.innerHTML =
          '<span class="place"></span><span class="move"></span><span class="names"></span>' +
          '<span class="gain"></span><span class="score"></span>';
        const names = item.querySelector('.names') as HTMLElement;
        names.textContent = row.names.join(' & ');
        if (row.short) {
          const mark = document.createElement('span');
          mark.className = 'short';
          mark.textContent = '−1';
          mark.title = t('royale.board.short');
          names.append(mark);
        }
        rows.set(row.side, item);
      }
      items.push(item);
    }
    this.list.replaceChildren(...items, this.line);
    this.list.style.setProperty('--royale-rows', String(board.rows.length));
    const cuts = board.rows.filter((r) => r !== 'gap' && r.cut).length;
    this.note.textContent = board.grace
      ? t('royale.board.nobody')
      : t('royale.board.cut', { n: cuts });
    const most = this.steps.fellNames;
    const names = board.fell.slice(0, most).join(', ');
    const more =
      board.fell.length > most ? ` ${t('royale.board.more', { n: board.fell.length - most })}` : '';
    this.fell.textContent =
      board.fell.length === 0 ? '' : t('royale.board.fell', { names: names + more });
    this.fell.hidden = board.fell.length === 0;
    this.built = { key, rows, gaps };
  }

  private place(board: Leaderboard, moment: ReturnType<typeof leaderboardMoment>): void {
    const built = this.built;
    if (built === null) return;
    // Last round's order, packed, before the slide; this round's, its gaps in place, after.
    const ranked = board.rows.filter((r): r is LeaderboardRow => r !== 'gap');
    const beforeSlot = new Map(
      [...ranked].sort((a, b) => a.before - b.before).map((r, i) => [r.side, i]),
    );
    board.rows.forEach((row, slot) => {
      if (row === 'gap') return;
      const item = built.rows.get(row.side);
      if (item === undefined) return;
      const at = moment.slid ? slot : (beforeSlot.get(row.side) ?? slot);
      item.style.transform = `translateY(calc(var(--royale-row) * ${at}))`;
      item.classList.toggle('below', moment.line && row.cut);
      item.classList.toggle('struck', moment.struck && row.cut);
      setText(item, '.place', String(moment.slid ? row.after : row.before));
      const moved = row.before - row.after;
      setText(
        item,
        '.move',
        moment.slid && moved !== 0 ? `${moved > 0 ? '▲' : '▼'}${Math.abs(moved)}` : '',
      );
      item.querySelector('.move')?.classList.toggle('down', moved < 0);
      const score = Math.round(row.score - row.gain * (1 - moment.count));
      setText(item, '.score', String(score));
      setText(item, '.gain', moment.count > 0 && row.gain !== 0 ? `+${row.gain}` : '');
    });
    board.rows.forEach((row, slot) => {
      if (row !== 'gap') return;
      const gap = built.gaps[board.rows.slice(0, slot).filter((r) => r === 'gap').length];
      if (gap === undefined) return;
      gap.style.transform = `translateY(calc(var(--royale-row) * ${slot}))`;
      gap.classList.toggle('shown', moment.slid);
    });
    // The line under the last safe row, dropping into place.
    const lastSafe =
      board.lineAfter === null
        ? -1
        : board.rows.findIndex((r) => r !== 'gap' && r.after === board.lineAfter);
    this.line.hidden = board.lineAfter === null;
    this.line.style.transform = `translateY(calc(var(--royale-row) * ${lastSafe + 1}))`;
    this.line.classList.toggle('down', moment.line);
    this.fell.classList.toggle('struck', moment.struck);
  }

  destroy(): void {
    this.stopListening();
    this.root.remove();
    this.waitingLine.remove();
  }
}

function setText(item: HTMLElement, selector: string, text: string): void {
  const node = item.querySelector(selector);
  if (node !== null && node.textContent !== text) node.textContent = text;
}
