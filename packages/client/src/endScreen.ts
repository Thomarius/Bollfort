import type { TextKey } from '@bollfort/config';
import { defaultArtConfig, defaultConfigBundle } from '@bollfort/config';
import type { MatchState } from '@bollfort/sim';

import { awardCandidates, drawAwards, type Award } from './awards.js';
import { campaignEndView, campaignSummary } from './campaignEnd.js';
import { CHART_BOX_W, CHART_LEFT } from './endParts.js';
import { fitTitles } from './fitText.js';
import { t } from './i18n.js';
import { withIcon } from './icons.js';
import { motionReduced } from './motion.js';
import { royaleSummary } from './royale/resultsMarkup.js';
import type { RoyaleResults } from './royale/results.js';
import { countUp } from './scores.js';
import type { MatchLog } from './summary.js';
import { versusSummary, type SummaryContent } from './versusSummary.js';

/** The award titles kept to one line in their cards (`fitText.ts`). */
const AWARD_TITLES = '.award strong > span';

/** How long the points count up from nought as the summary arrives. */
const COUNT_MS = 1200;

/**
 * The summary at the end of a match (`summary.ts` keeps its log), every mode's in one frame — its
 * content a versus match's (`versusSummary.ts`), a campaign level's (`campaignEnd.ts`) or a battle
 * royale's (`royale/resultsMarkup.ts`). A versus match's: a headline in the look's
 * lettering and, for a viewer who did not win, their own place; each player's or team's
 * standing, the winner crowned, with the wall they knocked down, the most castles they held
 * and the lives left; up to three awards; every score charted round by round, a round's
 * scores on hover; and Rematch and Back to menu. Held back a moment so the fireworks have
 * the screen first, then arriving with the points counting up, the awards turning in and the
 * chart's lines drawn. "Show the board" folds it to a bar, to look at the final map
 * (2026-10-28: brought to the menus' look and quality).
 */
export class EndScreen {
  constructor(private readonly root: HTMLElement) {}

  /**
   * The end-of-match screen, kept apart from the markup rewritten every frame: a button
   * replaced between a press and its release never receives the click.
   */
  private endScreen: HTMLElement | null = null;

  private endScreenHtml = '';

  /** When the match was first seen over, for holding the summary back (`showEndScreen`). */
  private gameOverAt: number | null = null;

  /** Whether the summary has been revealed, so it arrives once. */
  private revealed = false;

  private leave: (() => void) | null = null;

  private rematch: (() => void) | null = null;

  private rematchBy: 'mine' | 'host' | null = null;

  /** The Rematch button's label, where it leads on rather than back to the table. */
  private rematchLabel: TextKey | null = null;

  /** Each round's scores as the chart's hover shows them, by the round's place on it. */
  private roundTips: string[] = [];

  /** Whether Show the board has the summary folded, for the camera to pull out. */
  get peeking(): boolean {
    return this.endScreen?.classList.contains('peeking') === true;
  }

  /** What the end screen's button does: back to the menu, whether played or watched. */
  onLeave(handler: () => void): void {
    this.leave = handler;
  }

  /** The end screen's Rematch: the player's to press, the host's to press, or not there. */
  useRematch(by: 'mine' | 'host' | null, label?: TextKey): void {
    this.rematchBy = by;
    this.rematchLabel = label ?? null;
  }

  /** A line under the headline: a tournament's match says what its result did to the tournament. */
  private context: string | null = null;

  useContext(line: string): void {
    this.context = line;
  }

  /** The headline in place of the match's own: a campaign level's, which only its flow can name. */
  private headline: string | null = null;

  useHeadline(text: string): void {
    this.headline = text;
  }

  onRematch(handler: () => void): void {
    this.rematch = handler;
  }

  private showEndScreen(html: string, delayMs = defaultArtConfig.summary.delayMs): void {
    if (this.endScreen === null || !this.endScreen.isConnected) {
      const screen = document.createElement('div');
      screen.className = 'end-screen';
      // The award titles fitted again whenever their cards may have changed width: the window
      // resized, the look's heading face loaded, the summary unfolded. Observed on the screen
      // itself, not the window, so nothing is left to remove when a match's screen goes.
      const fit = (): void => {
        if (screen.isConnected) fitTitles(screen, AWARD_TITLES);
      };
      new ResizeObserver(fit).observe(screen);
      void document.fonts?.ready.then(fit);
      screen.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        if (target.closest('.leave')) this.leave?.();
        const rematch = target.closest<HTMLButtonElement>('.rematch');
        if (rematch !== null && !rematch.disabled) this.rematch?.();
        // The board shown, the summary folded to a bar; and back.
        if (target.closest('.peek')) {
          screen.classList.toggle('peeking');
          fit();
        }
      });
      screen.addEventListener('pointermove', (event) => this.hoverChart(event));
      screen.addEventListener('pointerleave', () => this.hoverChart(null));
      this.endScreen = screen;
      this.root.append(screen);
      this.endScreenHtml = '';
    }
    // Held back while the fireworks and the camera's push have the screen to themselves:
    // shown at once, the summary covered the celebration it followed. Timed here rather
    // than by a CSS delay, which would start again whenever the markup was rewritten.
    const now = performance.now();
    if (html === '') {
      this.gameOverAt = null;
      this.revealed = false;
      this.endScreen.classList.remove('peeking');
    } else this.gameOverAt ??= now;
    const held = this.gameOverAt !== null && now - this.gameOverAt < delayMs;
    // Held before the markup is written and measured: measuring makes the browser style it, and
    // written first it was styled shown, so the hold's transition faded the whole summary out
    // again — the "You win" that flashed as a campaign level was won (the user's, 2026-11-25).
    this.endScreen.classList.toggle('held', held);
    if (html !== this.endScreenHtml) {
      this.endScreen.innerHTML = html;
      this.endScreenHtml = html;
      // Held back, the summary is hidden but laid out, so it is measured as it is written.
      fitTitles(this.endScreen, AWARD_TITLES);
    }
    if (html !== '' && !held && !this.revealed) {
      this.revealed = true;
      // Written while held back, the titles may not have been measurable then; fitted as they show.
      fitTitles(this.endScreen, AWARD_TITLES);
      this.countPoints();
    }
  }

  /**
   * The points counting up from nought as the summary arrives, as the island banners count
   * theirs (`countUp`); written into the page, since the markup itself holds still. Not under
   * reduced motion, where they stand at once.
   */
  private countPoints(): void {
    const screen = this.endScreen;
    if (screen === null || motionReduced()) return;
    const cells = [...screen.querySelectorAll<HTMLElement>('[data-count]')];
    const start = performance.now();
    const step = (now: number): void => {
      const elapsed = now - start;
      for (const cell of cells) {
        if (!cell.isConnected) return;
        cell.textContent = String(countUp(0, Number(cell.dataset.count), elapsed, COUNT_MS));
      }
      if (elapsed < COUNT_MS) requestAnimationFrame(step);
    };
    for (const cell of cells) cell.textContent = '0';
    requestAnimationFrame(step);
  }

  /** The chart's hover: a line down the round under the pointer, and its scores beside it. */
  private hoverChart(event: PointerEvent | null): void {
    const figure = this.endScreen?.querySelector<HTMLElement>('.score-chart');
    if (!figure) return;
    const guide = figure.querySelector<SVGLineElement>('.guide');
    const tip = figure.querySelector<HTMLElement>('.chart-tip');
    if (!guide || !tip) return;
    const hit = (event?.target as Element | null)?.closest?.('[data-round]');
    const index = Number(hit?.getAttribute('data-round'));
    const content = this.roundTips[index];
    if (!hit || content === undefined) {
      guide.style.visibility = 'hidden';
      tip.hidden = true;
      return;
    }
    const x = hit.getAttribute('data-x') ?? '0';
    guide.setAttribute('x1', x);
    guide.setAttribute('x2', x);
    guide.style.visibility = 'visible';
    if (tip.dataset.round !== String(index)) {
      tip.innerHTML = content;
      tip.dataset.round = String(index);
    }
    tip.hidden = false;
    // Beside the line, on whichever side has room.
    const share = (Number(x) + CHART_LEFT) / CHART_BOX_W;
    tip.style.left = share > 0.6 ? '' : `calc(${(share * 100).toFixed(1)}% + 12px)`;
    tip.style.right = share > 0.6 ? `calc(${((1 - share) * 100).toFixed(1)}% + 12px)` : '';
  }

  /** The match's log, for the summary at its end; see `summary.ts`. */
  private log: MatchLog | null = null;

  useLog(log: MatchLog): void {
    this.log = log;
  }

  /** The awards drawn for this match, once it is over: drawn once, so they hold still. */
  private awards: readonly Award[] | null = null;

  /**
   * The match's awards, judged from the log, so a client that heard no resolution — a jump
   * straight to the end — shows none rather than awards it cannot know.
   */
  private awardsFor(state: MatchState, humanPlayer: number): readonly Award[] {
    const log = this.log;
    if (log === null || log.scores.length === 0) return [];
    this.awards ??= drawAwards(awardCandidates(log, state, humanPlayer), state.seed);
    return this.awards;
  }

  /**
   * The buttons in the menus' tiers: Rematch, or the tournament's way on, the main one,
   * filled; Back to menu quiet beside it, or a plain button where it is the only way on; and
   * Show the board quiet before them — beside the headline it crowded the longer ones.
   */
  private buttons(): string {
    // The way on is where a controller's focus starts (`padMenus.ts`).
    const back = (tier: string, main = ''): string =>
      `<button class="leave ${tier}"${main}>${withIcon('back', t('watching.back'))}</button>`;
    const board = `<button class="peek">${withIcon('eye', t('end.showBoard'))}</button>`;
    if (this.rematchBy === 'mine') {
      return `${board}<button class="rematch" data-main>${withIcon('play', t(this.rematchLabel ?? 'hud.rematch'))}</button>${back('quiet')}`;
    }
    if (this.rematchBy === 'host') {
      return `${board}<button class="rematch" disabled>${t(this.rematchLabel ?? 'hud.rematchHost')}</button>${back('quiet', ' data-main')}`;
    }
    return `${board}${back('secondary', ' data-main')}`;
  }

  /** Any mode's summary in the frame: its body, the buttons, and the bar it folds to. */
  private framed(content: SummaryContent): string {
    this.roundTips = content.roundTips ?? [];
    return (
      `<div class="banner summary${content.classes === '' ? '' : ` ${content.classes}`}">` +
      `${content.body}<div class="end-buttons">${this.buttons()}</div></div>` +
      `<div class="peek-bar"><span>${content.headline}</span><button class="peek">${withIcon('eye', t('end.showSummary'))}</button></div>`
    );
  }

  /** A battle royale's results, in place of a match's summary (BATTLE_ROYALE §12). */
  private royale: (() => RoyaleResults | null) | null = null;
  /** Their markup, written once for a game's results and a language. */
  private royaleHtml: { results: RoyaleResults; lang: string; html: string } | null = null;

  /**
   * A battle royale: its results once the game is over, whatever its board's phase — a board of
   * the game never reaches game over. The winners' after the celebration's moment, as a match's
   * summary is held; everyone else's at once (the user's, 2026-12-09).
   */
  useRoyale(results: () => RoyaleResults | null): void {
    this.royale = results;
  }

  /** A demo's: no summary at all, the winners' camera shot alone (`demo.ts`). */
  private disabled = false;
  /** Kept back while a cleared campaign level's fleet is seen retreating (`retreat.ts`). */
  held = false;

  disable(): void {
    this.disabled = true;
  }

  /** Every frame: the summary once the match is over, nothing before. */
  update(
    state: MatchState,
    humanPlayer: number,
    teamed: boolean,
    avatars: ReadonlyMap<number, string> = new Map(),
  ): void {
    if (this.royale !== null) {
      const results = this.royale();
      if (results === null) {
        this.showEndScreen('');
        return;
      }
      const lang = document.documentElement.lang;
      if (this.royaleHtml?.results !== results || this.royaleHtml.lang !== lang) {
        this.royaleHtml = { results, lang, html: this.framed(royaleSummary(results)) };
      }
      this.showEndScreen(this.royaleHtml.html, results.won ? defaultArtConfig.summary.delayMs : 0);
      return;
    }
    const over = state.phase === 'game_over' && !this.disabled && !this.held;
    this.showEndScreen(over ? this.markup(state, humanPlayer, teamed, avatars) : '');
  }

  private markup(
    state: MatchState,
    humanPlayer: number,
    teamed: boolean,
    avatars: ReadonlyMap<number, string>,
  ): string {
    const level = campaignEndView(state, this.log, defaultConfigBundle.campaign);
    if (level !== null) {
      return this.framed(
        campaignSummary(state, humanPlayer, level, avatars, this.headline, this.context),
      );
    }
    return this.framed(
      versusSummary({
        state,
        humanPlayer,
        teamed,
        avatars,
        // Only a log that saw the match: one that heard no resolution — a jump straight to
        // the end — would claim noughts it does not know.
        log: this.log !== null && this.log.scores.length > 0 ? this.log : null,
        context: this.context,
        awards: this.awardsFor(state, humanPlayer),
      }),
    );
  }
}
