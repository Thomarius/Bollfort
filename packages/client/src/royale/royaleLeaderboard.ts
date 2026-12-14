import type { ArtConfig } from '@bollfort/config';

import { onLanguageChange, t } from '../i18n.js';
import { motionReduced } from '../motion.js';
import {
  leaderboardMoment,
  type Leaderboard,
  type LeaderboardLayout,
  type LeaderboardMoment,
} from './leaderboard.js';

/** What the screen hands the overlay each frame while the leaderboard is up. */
export interface LeaderboardShown {
  board: Leaderboard;
  round: number;
  /** How far into its showing, by the board's clock. */
  elapsedMs: number;
  /** False for a page come back mid-moment: the final state at once (§9.4). */
  animate: boolean;
  /** 1, falling to 0 over the second half of the cannon phase's banner. */
  opacity: number;
}

/** A gap's element (or the fallen beyond those shown) and its slot in each layout it stands in. */
interface Gap {
  item: HTMLElement;
  slid: number | null;
  folded: number | null;
}

/**
 * A battle royale's leaderboard between build and cannon phase (docs/BATTLE_ROYALE.md §9.4), over
 * the board in the HUD's skin: the rows in last round's order at last round's points, the totals
 * counting up, the rows sliding to their new places with ▲/▼, the cut line dropping and the rows
 * below it turning red, the cut struck through, then folded away as the next round's line drops
 * among those left. Those whose castle fell slide to the bottom marked Out, below the line with the
 * cut, and go with them. Each row is placed by a transform, so the slide is a transition the compositor
 * plays; the rows are built once a round and only their classes, places and numbers change after.
 * Under reduced motion, the final state faded in.
 */
export class RoyaleLeaderboard {
  private readonly root = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly list = document.createElement('ol');
  /** This round's cut line, and the next round's. */
  private readonly line = document.createElement('li');
  private readonly nextLine = document.createElement('li');
  private readonly note = document.createElement('p');
  /** The person's own side going out, said once struck (`Leaderboard.yourOut`). */
  private readonly youOut = document.createElement('p');
  /** The person's board resolved and held, waiting for the others (§9.6). */
  private readonly waitingLine = document.createElement('p');
  /** The round built, and its rows' and gaps' elements. */
  private built: { key: string; rows: Map<number, HTMLElement>; gaps: Gap[] } | null = null;
  private shown: LeaderboardShown | null = null;
  private drawn = '';
  private readonly stopListening: () => void;

  constructor(private readonly steps: ArtConfig['royaleStandings']) {
    this.root.className = 'royale-board';
    this.root.hidden = true;
    this.list.className = 'royale-board-rows';
    this.line.className = 'royale-board-line';
    this.nextLine.className = 'royale-board-line';
    this.note.className = 'royale-board-note';
    this.youOut.className = 'royale-board-you-out';
    this.youOut.hidden = true;
    this.root.style.setProperty('--royale-slide-ms', `${steps.slideMs}ms`);
    this.root.append(this.title, this.list, this.youOut, this.note);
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
    const opacity = shown.opacity >= 1 ? '' : shown.opacity.toFixed(3);
    if (this.root.style.opacity !== opacity) this.root.style.opacity = opacity;
    const { board, round } = shown;
    const key = `${round}:${JSON.stringify(board)}`;
    if (this.built?.key !== key) this.build(key, board, round);
    const reduced = motionReduced();
    const animate = shown.animate && !reduced;
    const moment = leaderboardMoment(shown.elapsedMs, this.steps, board.grace, animate, board.outs);
    const count = Math.round(moment.count * 100);
    const drawn = `${key}:${count}:${moment.slid}:${moment.line}:${moment.struck}:${moment.folded}:${animate}`;
    if (drawn === this.drawn && !this.root.hidden) return;
    this.drawn = drawn;
    this.root.classList.toggle('still', !animate);
    this.root.hidden = false;
    this.place(board, moment);
  }

  /** Whether it says the person's side is out: up, and past the strike. */
  get sayingYouOut(): boolean {
    return !this.root.hidden && !this.youOut.hidden;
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
    this.root.style.opacity = '';
    this.built = null;
    this.drawn = '';
  }

  private build(key: string, board: Leaderboard, round: number): void {
    this.title.textContent = t('royale.board.title', { round });
    const rows = new Map<number, HTMLElement>();
    for (const row of board.rows) {
      const item = document.createElement('li');
      item.className = 'royale-board-row';
      item.classList.toggle('you', row.you);
      item.innerHTML =
        '<span class="place"></span><span class="move"></span><span class="names"></span>' +
        '<span class="gain"></span><span class="score"></span>';
      const names = item.querySelector('.names') as HTMLElement;
      // Each name its own, so a partner out is struck through alone (the users' play, 2026-12-09).
      row.members.forEach((member, i) => {
        if (i > 0) names.append(' & ');
        const name = document.createElement('span');
        name.className = 'member';
        name.dataset.out = member.out ?? '';
        name.textContent = member.name;
        names.append(name);
      });
      rows.set(row.side, item);
    }
    // A gap standing in the same slot of both layouts is one element, so it does not blink as the
    // fold comes: always so in a round with no cut, whose layouts are the same.
    const gaps: Gap[] = [];
    const gapAt = (layout: LeaderboardLayout, which: 'slid' | 'folded'): void =>
      layout.forEach((entry, slot) => {
        if (typeof entry === 'number') return;
        const same = gaps.find(
          (g) =>
            g.slid === slot &&
            g.folded === null &&
            which === 'folded' &&
            g.item.dataset.kind === entry,
        );
        if (same !== undefined) {
          same.folded = slot;
          return;
        }
        const item = document.createElement('li');
        item.className = 'royale-board-gap';
        item.dataset.kind = entry;
        item.textContent = entry === 'gap' ? '…' : t('royale.board.more', { n: board.moreOut });
        gaps.push({
          item,
          slid: which === 'slid' ? slot : null,
          folded: which === 'folded' ? slot : null,
        });
      });
    gapAt(board.slid, 'slid');
    gapAt(board.folded, 'folded');
    this.list.replaceChildren(
      ...rows.values(),
      ...gaps.map((g) => g.item),
      this.line,
      this.nextLine,
    );
    this.list.style.setProperty(
      '--royale-rows',
      String(Math.max(board.slid.length, board.folded.length)),
    );
    this.built = { key, rows, gaps };
  }

  private place(board: Leaderboard, moment: LeaderboardMoment): void {
    const built = this.built;
    if (built === null) return;
    // Before the slide, the rows this round shows packed in last round's order; then this round's
    // order, its gaps in place; after the fold, the rows round the next round's line.
    const sides = (layout: LeaderboardLayout): number[] =>
      layout.filter((e): e is number => typeof e === 'number');
    const byRow = new Map(board.rows.map((r) => [r.side, r]));
    const layout: LeaderboardLayout = moment.folded
      ? board.folded
      : moment.slid
        ? board.slid
        : sides(board.slid).sort(
            (a, b) => (byRow.get(a)?.before ?? 0) - (byRow.get(b)?.before ?? 0),
          );
    const slotOf = new Map(layout.flatMap((e, slot) => (typeof e === 'number' ? [[e, slot]] : [])));
    const foldedSlot = new Map(
      board.folded.flatMap((e, slot) => (typeof e === 'number' ? [[e, slot]] : [])),
    );
    for (const row of board.rows) {
      const item = built.rows.get(row.side);
      if (item === undefined) continue;
      const slot = slotOf.get(row.side);
      // A row not in this layout fades where it stands, or, still to come, where it will stand.
      if (slot !== undefined) item.style.transform = translate(slot);
      else if (!moment.folded && item.style.transform === '') {
        item.style.transform = translate(foldedSlot.get(row.side) ?? 0);
      }
      item.classList.toggle('gone', slot === undefined);
      // The fallen, at the bottom from the slide on, are out whatever their points (the users'
      // play, 2026-12-09): marked Out where the gain stood, a dash for the points, no place.
      const fellShown = row.fell && moment.slid;
      item.classList.toggle('below', (moment.line && row.cut) || fellShown);
      item.classList.toggle('struck', moment.struck && (row.cut || row.fell));
      for (const name of item.querySelectorAll<HTMLElement>('.member')) {
        const out = name.dataset.out;
        name.classList.toggle('out', out === 'earlier' || (out === 'now' && moment.struck));
      }
      setText(item, '.place', fellShown ? '' : String(moment.slid ? row.after : row.before));
      const moved = row.before - row.after;
      setText(
        item,
        '.move',
        moment.slid && !row.fell && moved !== 0 ? `${moved > 0 ? '▲' : '▼'}${Math.abs(moved)}` : '',
      );
      item.querySelector('.move')?.classList.toggle('down', moved < 0);
      const score = Math.round(row.score - row.gain * (1 - moment.count));
      setText(item, '.score', fellShown ? '–' : String(score));
      const gain = item.querySelector('.gain');
      gain?.classList.toggle('out', fellShown);
      setText(
        item,
        '.gain',
        fellShown
          ? t('royale.board.out')
          : moment.count > 0 && row.gain !== 0
            ? `+${row.gain}`
            : '',
      );
    }
    for (const gap of built.gaps) {
      const slot = moment.folded ? gap.folded : moment.slid ? gap.slid : null;
      if (slot !== null) gap.item.style.transform = translate(slot);
      gap.item.classList.toggle('shown', slot !== null);
    }
    // Each line under the last row it keeps, dropping into place.
    const under = (layout: LeaderboardLayout, after: number | null): number =>
      after === null
        ? -1
        : layout.findIndex((e) => typeof e === 'number' && byRow.get(e)?.after === after);
    this.line.hidden = board.lineAfter === null;
    this.line.style.transform = translate(under(board.slid, board.lineAfter) + 1);
    this.line.classList.toggle('down', moment.line && !moment.folded);
    this.nextLine.hidden = board.next === null;
    this.nextLine.style.transform = translate(under(board.folded, board.next?.after ?? null) + 1);
    this.nextLine.classList.toggle('down', moment.folded);
    setText(this.root, '.royale-board-note', noteOf(board, moment.folded));
    const out = board.yourOut;
    this.youOut.hidden = out === null || !moment.struck;
    if (out !== null) {
      const text = t(out.duos ? 'royale.board.teamOut' : 'royale.board.youOut', {
        place: out.place,
        of: out.of,
      });
      if (this.youOut.textContent !== text) this.youOut.textContent = text;
    }
  }

  destroy(): void {
    this.stopListening();
    this.root.remove();
    this.waitingLine.remove();
  }
}

/** This round's word on the cut, and after the fold the next round's. */
function noteOf(board: Leaderboard, folded: boolean): string {
  const next = board.next;
  if (folded && next !== null) {
    if (board.grace && next.inRounds > 1) {
      return t('royale.board.firstCut', { n: next.cuts, rounds: next.inRounds });
    }
    return t(board.grace ? 'royale.board.firstCutNext' : 'royale.board.nextCut', { n: next.cuts });
  }
  // Nobody cut by points, though a castle may have fallen: then "nobody goes out" would be untrue.
  if (board.grace) return t(board.outs ? 'royale.board.noCut' : 'royale.board.nobody');
  return t('royale.board.cut', { n: board.cuts });
}

const translate = (slot: number): string => `translateY(calc(var(--royale-row) * ${slot}))`;

function setText(item: HTMLElement, selector: string, text: string): void {
  const node = item.querySelector(selector);
  if (node !== null && node.textContent !== text) node.textContent = text;
}
