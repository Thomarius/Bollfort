import { onLanguageChange, t } from '../i18n.js';
import type { RoyaleResults } from './results.js';
import type { Standings, WhyOut } from './standings.js';
import { stepFollowing } from './spectating.js';

/** A spectator's side of the HUD, as the session knows it (BATTLE_ROYALE §8). */
export interface Spectating {
  /** The player watched, or null before one is. */
  following: number | null;
  /** This page's person is the room's host. */
  host: boolean;
  /** Other people still in the game: what a host leaving is warned of. */
  people: number;
}

/**
 * A battle royale's own HUD (docs/BATTLE_ROYALE.md §6.3): the standings — the rank among those
 * left and the cut line, who went out being the leaderboard's (§9) — and the end, one's place and
 * points with the way back, in place of a match's summary, which a board of the game never
 * reaches. Nobody else is seen while building, so this is the mode's tension.
 *
 * The rank and the cut are a line in the bar (`barLine`, the HUD's `royaleLine`). A panel below
 * the bar held the rest once and covered the top-left island, then a card in the pause before each
 * battle, of whom it brings and the standings' details, which was hard to take in as the players
 * changed (the users' tests, 2026-12-07): who is met is now a banner over each island as the
 * battlefield comes in (`royaleTags.ts`).
 *
 * Out while the game goes on, a strip at the bottom as versus's watching strip (§8, the user's,
 * 2026-12-07): one's place and points, whom one watches with the players before and after a click
 * away and every one still in on a list, and the way back to the menu — the host warned first
 * while other people are still in, the game being theirs to keep running.
 */
export class RoyaleHud {
  private readonly end = document.createElement('div');
  private readonly watch = document.createElement('div');
  /** The winners' banner over their island as the game ends (§12). */
  private readonly won = document.createElement('div');
  private over = false;
  private shown = '';
  private standings: Standings | null = null;
  private spectating: Spectating | null = null;
  private listOpen = false;
  private confirming = false;
  /** The leaderboard up: the end card waits under it, rather than lie hidden behind it. */
  private covered = false;
  private readonly stopListening: () => void;

  constructor(
    private readonly leave: () => void,
    private readonly follow: (player: number) => void = () => {},
    watchNow: () => void = () => {},
  ) {
    this.end.className = 'royale-end';
    this.end.hidden = true;
    // Going out, the card held over the last board, saying why, until its Watch is pressed (the
    // users' tests, 2026-12-08 and 2026-12-14). At the game's end, the way back alone.
    this.end.innerHTML =
      '<h2></h2><p class="royale-why"></p><p class="royale-place"></p><p class="royale-score"></p>' +
      '<button class="royale-watch-now"></button><button class="royale-leave"></button>';
    this.end.querySelector('.royale-leave')?.addEventListener('click', leave);
    this.end.querySelector('.royale-watch-now')?.addEventListener('click', watchNow);
    this.won.className = 'royale-victory';
    this.won.hidden = true;
    this.won.setAttribute('aria-live', 'polite');
    this.watch.className = 'watching royale-watch';
    this.watch.hidden = true;
    this.watch.addEventListener('click', (event) => this.clicked(event));
    this.stopListening = onLanguageChange(() => {
      this.shown = '';
      this.draw();
    });
    document.body.append(this.end, this.watch, this.won);
  }

  /**
   * The bar's line: rank among those left (only how many are left before any points, when a rank
   * is only the draw that breaks ties) and how many go out this round, red below the line. Out and
   * watching, how many are left and the cut; empty once the game is over, the end card saying it.
   */
  barLine(): string {
    const standings = this.standings;
    if (standings === null) return '';
    const cut = standings.cut > 0 ? t('royale.barCut', { n: standings.cut }) : t('royale.barNoCut');
    const left = t(standings.duos ? 'royale.aliveTeams' : 'royale.alive', {
      alive: standings.alive,
    });
    if (standings.final !== null) {
      if (this.spectating === null || standings.alive <= 1) return '';
      return `<span class="royale-line">${escapeText(left)} · ${escapeText(cut)}</span>`;
    }
    const rank = standings.scored
      ? t('royale.rank', { rank: standings.rank, alive: standings.alive })
      : left;
    return (
      `<span class="royale-line${standings.danger ? ' royale-danger' : ''}">` +
      `${escapeText(rank)} · ${escapeText(cut)}</span>`
    );
  }

  /**
   * The winners' banner, big over their island through the celebration, gone as the results come
   * (§12): the person, or in duos the pair, and how many they outlasted.
   */
  victory(results: RoyaleResults): void {
    const title = t(results.duos ? 'royale.victory.titleDuo' : 'royale.victory.title');
    const line = t(results.duos ? 'royale.victory.lineDuo' : 'royale.victory.line', {
      n: results.total,
    });
    this.won.innerHTML = `<strong>${escapeText(title)}</strong><small>${escapeText(line)}</small>`;
    this.won.hidden = false;
  }

  /**
   * The standings, and out with the game going on, whom one watches; null once it is over. Over,
   * the end card gives way to the results (§12).
   */
  update(standings: Standings, spectating: Spectating | null = null, over = false): void {
    this.over = over;
    this.standings = standings;
    this.spectating = standings.final === null ? null : spectating;
    this.draw();
  }

  /** The leaderboard up or gone: the end card comes once it is gone. */
  cover(on: boolean): void {
    if (this.covered === on) return;
    this.covered = on;
    this.draw();
  }

  private draw(): void {
    const standings = this.standings;
    if (standings === null) return;
    const key = JSON.stringify([
      standings,
      this.spectating,
      this.listOpen,
      this.confirming,
      this.over,
      this.covered,
    ]);
    if (key === this.shown) return;
    this.shown = key;
    const { final } = standings;
    const watching = final !== null && this.spectating !== null;
    this.end.hidden = final === null || watching || this.over || this.covered;
    this.watch.hidden = !watching;
    if (final === null) return;
    if (!watching) {
      this.setText('h2', final.won ? t('royale.won') : t('royale.out'));
      this.setText('.royale-why', final.why === null ? '' : t(WHY[final.why]));
      this.setText('.royale-place', placeText(standings));
      this.setText('.royale-score', t('royale.points', { n: final.score }));
      this.setText('.royale-watch-now', t('royale.watchNow'));
      this.setText('.royale-leave', t('watching.back'));
      // Someone left to watch only while the game goes on: two teams or more still in.
      const watch = this.end.querySelector<HTMLElement>('.royale-watch-now');
      if (watch !== null) watch.hidden = standings.alive <= 1;
      const why = this.end.querySelector<HTMLElement>('.royale-why');
      if (why !== null) why.hidden = final.why === null;
      return;
    }
    this.watch.innerHTML = this.watchMarkup(standings, this.spectating as Spectating);
  }

  private watchMarkup(standings: Standings, spectating: Spectating): string {
    const final = standings.final as NonNullable<Standings['final']>;
    const out =
      `${t('royale.out')} · ${placeText(standings)}` +
      ` · ${t('royale.points', { n: final.score })}`;
    const watched = standings.ranking.find((r) => r.id === spectating.following);
    const who =
      watched === undefined
        ? ''
        : `${escapeText(t('royale.watching'))} <b>${escapeText(watched.name)}</b> ` +
          `${escapeText(t('royale.rankShort', { rank: watched.rank }))}`;
    const list = this.listOpen
      ? `<ol class="royale-watch-list">${standings.ranking
          .map(
            (r) =>
              `<li><button data-follow="${r.id}"${r.id === spectating.following ? ' class="on"' : ''}>` +
              `<span>${escapeText(t('royale.rankShort', { rank: r.rank }))}</span> ` +
              `${escapeText(r.name)} <span>${escapeText(t('royale.points', { n: r.score }))}</span>` +
              '</button></li>',
          )
          .join('')}</ol>`
      : '';
    const warned = spectating.host && spectating.people > 0;
    const hosting = warned
      ? `<p class="royale-hosting">${escapeText(t('royale.hosting', { n: spectating.people }))}</p>`
      : '';
    const leave = this.confirming
      ? `<span class="royale-confirm">${escapeText(t('royale.leaveWarning', { n: spectating.people }))}` +
        `<button data-leave="yes">${escapeText(t('royale.leaveAnyway'))}</button>` +
        `<button data-leave="no">${escapeText(t('royale.stay'))}</button></span>`
      : `<button data-leave="ask">${escapeText(t('watching.back'))}</button>`;
    const steps =
      standings.ranking.length > 1
        ? `<button data-step="-1" title="${escapeText(t('royale.watchPrev'))}">‹</button>` +
          `<button class="royale-who" data-list title="${escapeText(t('royale.watchList'))}">${who}</button>` +
          `<button data-step="1" title="${escapeText(t('royale.watchNext'))}">›</button>`
        : `<span class="royale-who">${who}</span>`;
    return (
      `${list}<span class="royale-watch-out">${escapeText(out)}</span>` +
      `<span class="royale-watch-steps">${steps}</span>${hosting}${leave}`
    );
  }

  private clicked(event: Event): void {
    const button = (event.target as HTMLElement).closest('button');
    if (button === null || this.standings === null || this.spectating === null) return;
    const { follow, step, leave } = button.dataset;
    if (follow !== undefined) {
      this.listOpen = false;
      this.follow(Number(follow));
    } else if (step !== undefined) {
      const next = stepFollowing(this.standings.ranking, this.spectating.following, Number(step));
      if (next !== null) this.follow(next);
    } else if (button.dataset.list !== undefined) {
      this.listOpen = !this.listOpen;
    } else if (leave === 'ask') {
      // The host warned while other people are still in (the user's, 2026-12-07); anyone else,
      // or the host with nobody left but bots, goes at once.
      if (this.spectating.host && this.spectating.people > 0) this.confirming = true;
      else this.leave();
    } else if (leave === 'yes') {
      this.leave();
    } else if (leave === 'no') {
      this.confirming = false;
    }
    this.draw();
  }

  private setText(selector: string, text: string): void {
    const node = this.end.querySelector(selector);
    if (node !== null) node.textContent = text;
  }

  destroy(): void {
    this.stopListening();
    this.end.remove();
    this.watch.remove();
    this.won.remove();
  }
}

/** Each way out's line on the end card, and on the results (§12). */
export const WHY = {
  cut: 'royale.why.cut',
  failed: 'royale.why.failed',
  teamCut: 'royale.why.teamCut',
  teamFailedYou: 'royale.why.teamFailedYou',
  teamFailedPartner: 'royale.why.teamFailedPartner',
  teamFailedBoth: 'royale.why.teamFailedBoth',
} as const satisfies Record<WhyOut, string>;

/** One's place at the end: in duos the team's, of the teams. */
function placeText(standings: Standings): string {
  const place = standings.final?.place ?? standings.rank;
  return standings.duos
    ? t('royale.teamPlace', { place, of: standings.total })
    : t('end.yourPlace', { place, of: standings.total });
}

function escapeText(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
