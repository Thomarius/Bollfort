import { playerCssColour } from './colours.js';
import { SHAPE_PATHS, playerShape, shapeSvg } from './shapes.js';
import { awardCandidates, drawAwards, titleMarkup, type Award } from './awards.js';
import { botBadge } from './botBadge.js';
import { t } from './i18n.js';
import type { TextKey } from '@bollfort/config';
import { escape } from './html.js';
import { avatarImg } from './steam/avatars.js';
import { defaultArtConfig, defaultConfigBundle } from '@bollfort/config';
import { campaignEndView, campaignReportMarkup, type CampaignEndView } from './campaignEnd.js';
import { retreatReason } from './render/retreat.js';
import { AWARD_ICONS, ICONS, withIcon } from './icons.js';
import { motionReduced } from './motion.js';
import { fitTitles } from './fitText.js';
import { mutatorChips } from './mutators.js';

/** The award titles kept to one line in their cards (`fitText.ts`). */
const AWARD_TITLES = '.award strong > span';

import { scoreChart, type MatchLog } from './summary.js';
import type { ResultsSide, RoyaleResults } from './royale/results.js';
import { WHY } from './royale/royaleHud.js';

import {
  countUp,
  endOfMatchText,
  isTeamMatch,
  lifePips,
  standings,
  teamName,
  teamStandings,
  yourPlace,
} from './scores.js';
import type { MatchState } from '@bollfort/sim';

/** How long the points count up from nought as the summary arrives. */
const COUNT_MS = 1200;

/** The chart's own pixels, inside its view box's margins for the scale. */
const CHART_W = 520;
const CHART_H = 150;
const CHART_LEFT = 44;
const CHART_TOP = 12;
const CHART_BOX_W = CHART_W + CHART_LEFT + 16;
const CHART_BOX_H = CHART_H + CHART_TOP + 22;

/**
 * The summary at the end of a match (`summary.ts` keeps its log): a headline in the look's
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
   * Up to three awards (PLAN 11.18 Y5), each a card: its icon and title, the player in their
   * colour and shape, and what earned it. Judged from the log, so a client that heard no
   * resolution — a jump straight to the end — shows none rather than awards it cannot know.
   */
  private awardsMarkup(state: MatchState, humanPlayer: number): string {
    const log = this.log;
    if (log === null || log.scores.length === 0) return '';
    this.awards ??= drawAwards(awardCandidates(log, state, humanPlayer), state.seed);
    if (this.awards.length === 0) return '';
    const cards = this.awards
      .map((award, i) => {
        const colour = playerCssColour(award.player);
        const name =
          award.player === humanPlayer ? t('hud.you') : (state.players[award.player]?.name ?? '');
        const icon = AWARD_ICONS[award.id] ?? '';
        return (
          `<li class="award" style="--who:${colour};--i:${i}"><strong>${icon}<span>${titleMarkup(award)}</span></strong>` +
          `<span class="who">${shapeSvg(playerShape(award.player), colour)}${escape(name)}</span>` +
          `<small>${escape(award.detail)}</small></li>`
        );
      })
      .join('');
    return `<ul class="awards">${cards}</ul>`;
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

  /**
   * Every score round by round, one line per player — per team in a team match — so the
   * end of a match shows where it was won. The viewer's own line is drawn heaviest; light
   * lines mark nought, half and the top score, the rounds are numbered along the bottom, and
   * a round under the pointer shows everyone's score there.
   */
  private chart(state: MatchState, humanPlayer: number): string {
    const log = this.log;
    // A campaign's scores run on from level to level: its chart is this level's points alone.
    const carried = (id: number): number => state.ruleset.campaign?.carry.scores[id] ?? 0;
    this.roundTips = [];
    if (log === null || log.scores.length < 2) return '';
    const teamed = isTeamMatch(state);
    const groups = teamed
      ? [...new Set(state.players.map((p) => p.team))]
          .sort((a, b) => a - b)
          .map((team) => state.players.filter((p) => p.team === team).map((p) => p.id))
      : state.players.map((p) => [p.id]);
    const series = groups.map((ids, key) => ({
      key,
      scores: log.scores.map((round) =>
        ids.reduce((sum, id) => sum + (round.byPlayer[id] ?? 0) - carried(id), 0),
      ),
    }));
    const rounds = log.scores.length;
    const lines = scoreChart(series, rounds, CHART_W, CHART_H)
      .map((line) => {
        const ids = groups[line.key] ?? [];
        const mine = ids.includes(humanPlayer);
        const d = line.points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x} ${pt.y}`).join(' ');
        const colour = playerCssColour(ids[0] ?? 0);
        const end = line.points.at(-1);
        const marker =
          end === undefined
            ? ''
            : `<path class="end" transform="translate(${end.x - 6} ${end.y - 6}) scale(0.5)" d="${SHAPE_PATHS[playerShape(ids[0] ?? 0)]}" fill="${colour}"/>`;
        return `<path class="line" pathLength="1" d="${d}" stroke="${colour}" stroke-width="${mine ? 3 : 1.5}" fill="none" stroke-linejoin="round"/>${marker}`;
      })
      .join('');
    // The scale: nought, half and the top score across, every round numbered along.
    const top = Math.max(1, ...series.flatMap((s) => s.scores));
    const grid = [0, 0.5, 1]
      .map((share) => {
        const y = (CHART_H - share * CHART_H).toFixed(1);
        return (
          `<line x1="0" y1="${y}" x2="${CHART_W}" y2="${y}" class="${share === 0 ? 'axis' : 'grid'}"/>` +
          `<text x="-8" y="${y}" class="scale" text-anchor="end" dominant-baseline="middle">${Math.round(top * share)}</text>`
        );
      })
      .join('');
    // The lines start from nought, before the first round seen: the start of the match,
    // or where a client that joined part-way came in.
    const first = log.scores[0]?.round ?? 1;
    const step = CHART_W / rounds;
    // Every round numbered where there is room, every other beyond twelve.
    const every = rounds > 12 ? 2 : 1;
    const name = (ids: readonly number[]): string =>
      teamed
        ? teamName(state, state.players[ids[0] ?? 0]?.team ?? 0)
        : ids[0] === humanPlayer
          ? t('hud.you')
          : (state.players[ids[0] ?? 0]?.name ?? '');
    let ticks = '';
    let hits = '';
    log.scores.forEach((round, i) => {
      const x = Number(((i + 1) * step).toFixed(1));
      if ((i + 1) % every === 0 || i === rounds - 1) {
        ticks += `<text x="${x}" y="${CHART_H + 16}" class="scale" text-anchor="middle">${round.round}</text>`;
      }
      hits += `<rect class="hit" data-round="${i}" data-x="${x}" x="${(x - step / 2).toFixed(1)}" y="-${CHART_TOP}" width="${step.toFixed(1)}" height="${CHART_H + CHART_TOP}"/>`;
      const rows = series
        .map((s) => ({ ids: groups[s.key] ?? [], score: s.scores[i] ?? 0 }))
        .sort((a, b) => b.score - a.score)
        .map(
          ({ ids, score }) =>
            `<li${ids.includes(humanPlayer) ? ' class="you"' : ''}>${shapeSvg(playerShape(ids[0] ?? 0), playerCssColour(ids[0] ?? 0))}` +
            `<span>${escape(name(ids))}</span><b>${score}</b></li>`,
        )
        .join('');
      this.roundTips[i] =
        `<strong>${t('round.label', { round: round.round })}</strong><ul>${rows}</ul>`;
    });
    const start = first === 1 ? t('hud.chartStart') : t('round.label', { round: first - 1 });
    return (
      `<figure class="score-chart"><figcaption>${t('hud.chartCaption')}</figcaption>` +
      `<svg viewBox="-${CHART_LEFT} -${CHART_TOP} ${CHART_BOX_W} ${CHART_BOX_H}" preserveAspectRatio="xMidYMid meet" aria-label="${escape(t('hud.chartCaption'))}">` +
      `${grid}<text x="0" y="${CHART_H + 16}" class="scale" text-anchor="start">${start}</text>${ticks}` +
      `<line class="guide" x1="0" x2="0" y1="0" y2="${CHART_H}" style="visibility:hidden"/>${lines}${hits}</svg>` +
      `<div class="chart-tip" hidden></div></figure>`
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
        this.royaleHtml = { results, lang, html: this.royaleMarkup(results) };
      }
      this.showEndScreen(this.royaleHtml.html, results.won ? defaultArtConfig.summary.delayMs : 0);
      return;
    }
    const over = state.phase === 'game_over' && !this.disabled && !this.held;
    this.showEndScreen(over ? this.markup(state, humanPlayer, teamed, avatars) : '');
  }

  /**
   * A battle royale's results (BATTLE_ROYALE §12): the winner named, or the person's own win; their
   * place and why they went out; the podium of the first three; the highlights of their game as
   * award cards; their place round by round against the cut line; and everyone's place, points and
   * way out. Play again leads back to a battle royale's lobby.
   */
  private royaleMarkup(results: RoyaleResults): string {
    const names = (side: ResultsSide): string =>
      side.members
        .map(
          (m) =>
            `<span class="member${m.you ? ' you' : ''}">${m.isBot ? botBadge() : ''}${escape(m.you ? t('hud.you') : m.name)}</span>`,
        )
        .join(' & ');
    const winner = results.winner;
    const headline = results.won
      ? t(results.duos ? 'royale.victory.titleDuo' : 'royale.victory.title')
      : winner === null
        ? t('royale.end.nobody')
        : t(results.duos ? 'royale.end.winnerDuo' : 'royale.end.winner', {
            name: winner.members.map((m) => m.name).join(' & '),
          });
    const place = results.won
      ? t(results.duos ? 'royale.victory.lineDuo' : 'royale.victory.line', { n: results.total })
      : t(results.duos ? 'royale.teamPlace' : 'end.yourPlace', {
          place: results.place,
          of: results.total,
        });
    const why =
      results.why === null ? '' : `<p class="royale-end-why">${escape(t(WHY[results.why]))}</p>`;
    const facts = t(results.duos ? 'royale.end.factsDuo' : 'royale.end.facts', {
      n: results.total,
    });

    // The podium: second, first, third, the first crowned and highest.
    const step = (side: ResultsSide | undefined, at: number): string =>
      side === undefined
        ? ''
        : `<li class="step p${at}${side.you ? ' you' : ''}">` +
          (at === 1 ? `<span class="crown">${ICONS.crown}</span>` : '') +
          `<span class="names">${names(side)}</span>` +
          `<b data-count="${side.score}">${side.score}</b>` +
          `<span class="block">${side.place}</span></li>`;
    const [first, second, third] = results.podium;
    const podium =
      `<ol class="royale-podium" aria-label="${escape(t('royale.end.podium'))}">` +
      `${step(second, 2)}${step(first, 1)}${step(third, 3)}</ol>`;

    // The highlights, as award cards.
    const card = (icon: string, title: string, value: string, detail: string): string =>
      `<li class="award" style="--who:var(--accent)"><strong>${icon}<span>${escape(title)}</span></strong>` +
      `<span class="who">${escape(value)}</span><small>${escape(detail)}</small></li>`;
    const cards: string[] = [];
    if (results.closestCall !== null) {
      cards.push(
        card(
          AWARD_ICONS.steady ?? '',
          t('royale.end.closest'),
          t('royale.end.points', { n: results.closestCall.margin }),
          t('royale.end.closestLine', { round: results.closestCall.round }),
        ),
      );
    }
    if (results.bestRound !== null) {
      cards.push(
        card(
          AWARD_ICONS.collector ?? '',
          t('royale.end.bestRound'),
          t('royale.end.points', { n: results.bestRound.points }),
          t('royale.end.inRound', { round: results.bestRound.round }),
        ),
      );
    }
    if (results.biggestClimb !== null) {
      cards.push(
        card(
          AWARD_ICONS.comeback ?? '',
          t('royale.end.climb'),
          t('royale.end.places', { n: results.biggestClimb.places }),
          t('royale.end.inRound', { round: results.biggestClimb.round }),
        ),
      );
    }
    cards.push(
      card(
        ICONS.flag,
        t('royale.end.rounds'),
        t('royale.end.roundsValue', { n: results.roundsPlayed, of: results.rounds }),
        facts,
      ),
    );
    const highlights = `<ul class="awards">${cards.join('')}</ul>`;

    // Everyone, by place: the winner crowned, how and when each went out.
    const outText = (side: ResultsSide): string =>
      side.out === null
        ? ''
        : t(side.out.by === 'cut' ? 'royale.end.cutIn' : 'royale.end.fellIn', {
            round: side.out.round,
          });
    const rows = results.ranking
      .map((side) => {
        const won = side.place === 1 && side.out === null;
        const rank = won
          ? `<td class="rank"><span class="crown" data-tip="${escape(t('end.winner'))}" data-tip-side="right">${ICONS.crown}</span></td>`
          : `<td class="rank">${side.place}</td>`;
        const classes = [won ? 'winner' : '', side.out === null ? '' : 'out', side.you ? 'you' : '']
          .filter(Boolean)
          .join(' ');
        return (
          `<tr class="${classes}">${rank}<td class="who"><span class="name">${names(side)}</span></td>` +
          `<td data-count="${side.score}">${side.score}</td><td class="how">${escape(outText(side))}</td></tr>`
        );
      })
      .join('');
    const table =
      `<table class="final royale-final"><tr class="head"><th></th><th></th>` +
      `<th>${t('hud.colPoints')}</th><th>${t('royale.end.colOut')}</th></tr>${rows}</table>`;

    return (
      `<div class="banner summary royale-results many${results.won ? ' won' : ''}">` +
      `<h2 class="headline">${results.won ? `<span class="winner-mark" aria-hidden="true">${ICONS.crown}</span>` : ''}${escape(headline)}</h2>` +
      `<p class="your-place">${escape(place)}</p>${why}` +
      `${podium}${highlights}${this.rankChart(results)}${table}` +
      `<div class="end-buttons">${this.buttons()}</div></div>` +
      `<div class="peek-bar"><span>${escape(headline)}</span><button class="peek">${withIcon('eye', t('end.showSummary'))}</button></div>`
    );
  }

  /**
   * The person's place round by round, 1 at the top, against the cut line — the places below it
   * shaded, those who went out — and the winner's beside it, dotted; a round the person was not
   * ranked in breaks their line.
   */
  private rankChart(results: RoyaleResults): string {
    const chart = results.chart;
    if (chart === null || chart.rounds.length < 2) return '';
    const n = chart.rounds.length;
    const depth = Math.max(2, chart.sides);
    const stepX = CHART_W / n;
    const xOf = (i: number): number => Number(((i + 0.5) * stepX).toFixed(1));
    const yOf = (place: number): number =>
      Number((((place - 1) / (depth - 1)) * CHART_H).toFixed(1));
    // Below the line each round: the places that went out, shaded.
    const shade = chart.staying
      .map((staying, i) => {
        const top = staying >= depth ? CHART_H : yOf(staying + 0.5);
        return `<rect class="cut" x="${(i * stepX).toFixed(1)}" y="${top}" width="${stepX.toFixed(1)}" height="${(CHART_H - top).toFixed(1)}"/>`;
      })
      .join('');
    const line = chart.staying
      .map((staying, i) => {
        const y = staying >= depth ? CHART_H : yOf(staying + 0.5);
        return `${i === 0 ? 'M' : 'L'}${(i * stepX).toFixed(1)} ${y} L${((i + 1) * stepX).toFixed(1)} ${y}`;
      })
      .join(' ');
    const path = (ranks: readonly (number | null)[]): string => {
      let d = '';
      let drawing = false;
      ranks.forEach((rank, i) => {
        if (rank === null) {
          drawing = false;
          return;
        }
        d += `${drawing ? 'L' : 'M'}${xOf(i)} ${yOf(rank)} `;
        drawing = true;
      });
      return d.trim();
    };
    const dots = (ranks: readonly (number | null)[], cls: string): string =>
      ranks
        .map((rank, i) =>
          rank === null ? '' : `<circle class="${cls}" cx="${xOf(i)}" cy="${yOf(rank)}" r="3.5"/>`,
        )
        .join('');
    const winner =
      results.won || results.winner === null
        ? ''
        : `<path class="winner-line" pathLength="1" d="${path(chart.winner)}" fill="none"/>`;
    const every = n > 12 ? 2 : 1;
    const ticks = chart.rounds
      .map((round, i) =>
        (i + 1) % every === 0 || i === n - 1
          ? `<text x="${xOf(i)}" y="${CHART_H + 16}" class="scale" text-anchor="middle">${round}</text>`
          : '',
      )
      .join('');
    const scale = [1, Math.round((depth + 1) / 2), depth]
      .filter((v, i, all) => all.indexOf(v) === i)
      .map(
        (place) =>
          `<text x="-8" y="${yOf(place)}" class="scale" text-anchor="end" dominant-baseline="middle">${place}</text>`,
      )
      .join('');
    return (
      `<figure class="score-chart rank-chart"><figcaption>${t('royale.end.chartCaption')}</figcaption>` +
      `<svg viewBox="-${CHART_LEFT} -${CHART_TOP} ${CHART_BOX_W} ${CHART_BOX_H}" preserveAspectRatio="xMidYMid meet" aria-label="${escape(t('royale.end.chartCaption'))}">` +
      `${shade}<path class="cut-line" d="${line}" fill="none"/>` +
      `<line x1="0" y1="0" x2="${CHART_W}" y2="0" class="grid"/>` +
      `${scale}${ticks}${winner}` +
      `<path class="line you-line" pathLength="1" d="${path(chart.you)}" fill="none" stroke-width="3" stroke-linejoin="round"/>` +
      `${dots(chart.you, 'you-dot')}</svg></figure>`
    );
  }

  private markup(
    state: MatchState,
    humanPlayer: number,
    teamed: boolean,
    avatars: ReadonlyMap<number, string>,
  ): string {
    const level = campaignEndView(state, this.log, defaultConfigBundle.campaign);
    if (level !== null) return this.campaignMarkup(state, humanPlayer, level, avatars);
    const text = escape(endOfMatchText(state, humanPlayer));
    const place = yourPlace(state, humanPlayer);
    // Only a log that saw the match: one that heard no resolution — a jump straight to
    // the end — would claim noughts it does not know.
    const log = this.log !== null && this.log.scores.length > 0 ? this.log : null;
    const sum = (map: ReadonlyMap<number, number> | undefined, ids: readonly number[]): number =>
      ids.reduce((total, id) => total + (map?.get(id) ?? 0), 0);
    // What each row did as well as where it finished (the user's, 2026-11-20): the walls it
    // knocked down and the walls of its own others did, each broken down by player on hover; how
    // often its aimed shots hit; and the lives it has left, as the roster's pips — the pool and
    // the life being played, "out" once out. Lives *lost* read wrong: the failure that puts a
    // player out spends no continue, so a player out after three failures showed two. The most
    // castles held at once was here, and went: good players all held four.
    const nameOf = (id: number): string =>
      id === humanPlayer ? t('hud.you') : (state.players[id]?.name ?? '');
    const byPlayer = (counts: ReadonlyMap<number, number>): string =>
      [...counts]
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .map(([id, n]) => t('hud.tipLine', { name: nameOf(id), n }))
        .join('\n');
    const tipped = (tip: string, body: string, extra = ''): string =>
      tip === ''
        ? `<td${extra}>${body}</td>`
        : `<td${extra} data-tip="${escape(tip)}" data-tip-lines data-tip-side="left">${body}</td>`;
    const total = (counts: ReadonlyMap<number, number>): number =>
      [...counts.values()].reduce((a, b) => a + b, 0);
    const points = (ids: readonly number[], score: number): string => {
      const count = ` data-count="${score}"`;
      if (log === null) return `<td${count}>${score}</td>`;
      const from = { ground: 0, guns: 0, walls: 0 };
      for (const id of ids) {
        const p = log.pointsFrom.get(id);
        if (p === undefined) continue;
        from.ground += p.ground;
        from.guns += p.guns;
        from.walls += p.walls;
      }
      return tipped(t('hud.pointsFromTip', from), String(score), count);
    };
    const lives = (team: number, out: boolean): string => {
      if (out) return `<td><em class="tag out">${t('hud.out')}</em></td>`;
      const pool = state.teams[team];
      const total = (pool?.continuesAtStart ?? 0) + 1;
      const left = (pool?.continuesRemaining ?? 0) + 1;
      return `<td><span class="lives" data-tip="${escape(t('hud.livesTitle', { left, total }))}" data-tip-side="left">${lifePips(total, left)}</span></td>`;
    };
    const stats = (ids: readonly number[]): string => {
      if (log === null) return '';
      const broke = log.brokeBy(ids);
      const lost = log.lostTo(ids);
      const shots = sum(log.aimed, ids);
      const hits = sum(log.aimedHits, ids);
      const accuracy =
        shots === 0
          ? `<td>–</td>`
          : tipped(t('hud.accuracyTip', { hits, shots }), `${Math.round((100 * hits) / shots)}%`);
      return (
        tipped(byPlayer(broke), String(total(broke))) +
        tipped(byPlayer(lost), String(total(lost))) +
        accuracy
      );
    };
    // Each column's heading explained on hover, as the lobby's settings are.
    const heading = (key: TextKey, tip: TextKey): string =>
      `<th><span data-tip="${escape(t(tip))}">${t(key)}</span></th>`;
    // With the log, two rows: "walls" over its two columns, every other heading down both.
    const tall = log === null ? '' : ' rowspan="2"';
    const span = (key: TextKey, tip: TextKey): string =>
      `<th${tall}><span data-tip="${escape(t(tip))}">${t(key)}</span></th>`;
    const head =
      log === null
        ? `<tr class="head"><th></th><th></th>${heading('hud.colPoints', 'hud.colPointsTitle')}` +
          `${heading('hud.colLives', 'hud.colLivesTitle')}</tr>`
        : `<tr class="head"><th${tall}></th><th${tall}></th>` +
          span('hud.colPoints', 'hud.colPointsTitle') +
          `<th colspan="2" class="group"><span data-tip="${escape(t('hud.colWallsTitle'))}">${t('hud.colWalls')}</span></th>` +
          span('hud.colAccuracy', 'hud.colAccuracyTitle') +
          span('hud.colLives', 'hud.colLivesTitle') +
          `</tr><tr class="head sub">${heading('hud.colDestroyed', 'hud.colDestroyedTitle')}` +
          `${heading('hud.colLost', 'hud.colLostTitle')}</tr>`;
    // The winner's row crowned and edged in the accent; a draw has none.
    const rank = (n: number, won: boolean): string =>
      won
        ? `<td class="rank"><span class="crown" data-tip="${escape(t('end.winner'))}" data-tip-side="right">${ICONS.crown}</span></td>`
        : `<td class="rank">${n}</td>`;
    const classes = (won: boolean, out: boolean, mine: boolean): string =>
      [won ? 'winner' : '', out ? 'out' : '', mine ? 'you' : ''].filter(Boolean).join(' ');
    const winners = new Set(state.draw ? [] : state.winners);
    // A table rather than a line: with more than three players a single line of
    // names and numbers could not be read at a glance.
    const rows = teamed
      ? teamStandings(state)
          .map((s, i) => {
            const mine = s.members.includes(humanPlayer);
            const won = s.members.some((id) => winners.has(id));
            // The members on a line of their own under the team's name.
            const members = s.members
              .map(
                (id) =>
                  `<span class="member"><b style="background:${playerCssColour(id)}"></b>${avatarImg(avatars.get(id))}${state.players[id]?.isBot === true ? botBadge() : ''}${escape(id === humanPlayer ? t('hud.you') : (state.players[id]?.name ?? ''))}</span>`,
              )
              .join('');
            return (
              `<tr class="${classes(won, s.eliminated, mine)}">${rank(i + 1, won)}` +
              `<td class="who">${shapeSvg(playerShape(s.members[0] ?? 0), playerCssColour(s.members[0] ?? 0))}` +
              `<span class="name">${escape(teamName(state, s.team))}</span><small class="members">${members}</small></td>` +
              `${points(s.members, s.score)}${stats(s.members)}${lives(s.team, s.eliminated)}</tr>`
            );
          })
          .join('')
      : standings(state)
          .map((s, i) => {
            const won = winners.has(s.player);
            const name = s.player === humanPlayer ? t('hud.you') : s.name;
            return (
              `<tr class="${classes(won, s.eliminated, s.player === humanPlayer)}">${rank(i + 1, won)}` +
              `<td class="who">${shapeSvg(playerShape(s.player), playerCssColour(s.player))}${avatarImg(avatars.get(s.player))}<span class="name">${state.players[s.player]?.isBot === true ? botBadge() : ''}${escape(name)}</span></td>` +
              `${points([s.player], s.score)}${stats([s.player])}` +
              `${lives(state.players[s.player]?.team ?? s.player, s.eliminated)}</tr>`
            );
          })
          .join('');
    const table = `<table class="final">${head}${rows}</table>`;
    // More than five rows set tighter, so eight players' summary fits a 1400×900 window whole.
    const many = (teamed ? teamStandings(state) : standings(state)).length > 5 ? ' many' : '';
    // Buttons, not keys: everything else in the game is the mouse, and a key that does
    // something unannounced is the kind of surprise players dislike.
    // The winner's shape in their colour, large by the headline (PLAN §11 item 10, GL2) — each
    // sharer's, a team by its first member's as its row shows it; none for a draw.
    const marked = state.draw
      ? []
      : teamed
        ? teamStandings(state)
            .filter((s) => s.members.some((id) => winners.has(id)))
            .map((s) => s.members[0] ?? 0)
        : [...winners];
    const mark =
      marked.length === 0
        ? ''
        : `<span class="winner-mark" aria-hidden="true">${marked
            .slice(0, 4)
            .map((id) => shapeSvg(playerShape(id), playerCssColour(id)))
            .join('')}</span>`;
    return (
      `<div class="banner summary${many}">` +
      `<h2 class="headline">${mark}${text}</h2>${place === null ? '' : `<p class="your-place">${escape(place)}</p>`}` +
      (this.context === null
        ? ''
        : `<p class="tournament-line">${ICONS.trophy}<span>${escape(this.context)}</span></p>`) +
      // The mutators played, so a result is read against its rules (docs/MUTATORS.md §2).
      (state.ruleset.mutators.length === 0
        ? ''
        : `<div class="chips mutator-line">${mutatorChips(state.ruleset.mutators).join('')}</div>`) +
      `${table}${this.awardsMarkup(state, humanPlayer)}${this.chart(state, humanPlayer)}` +
      `<div class="end-buttons">${this.buttons()}</div></div>` +
      `<div class="peek-bar"><span>${text}</span><button class="peek">${withIcon('eye', t('end.showSummary'))}</button></div>`
    );
  }

  /**
   * A campaign level's end (docs/CAMPAIGN.md CA12), in place of versus play's standings and
   * awards: the level won or lost, what it means for the campaign, each player's points by where
   * they came from — and the team's, in co-op — the battle's report, and the way on.
   */
  private campaignMarkup(
    state: MatchState,
    humanPlayer: number,
    level: CampaignEndView,
    avatars: ReadonlyMap<number, string>,
  ): string {
    const text = escape(
      this.headline ?? t(level.cleared ? 'campaign.levelCleared' : 'campaign.levelLost'),
    );
    const cells = (r: Omit<CampaignEndView['rows'][number], 'player'>): string =>
      [r.ground, r.guns, r.ships, r.grunts, r.bonus].map((n) => `<td>${n}</td>`).join('') +
      `<td class="total" data-count="${r.total}">${r.total}</td>`;
    const rows = level.rows
      .map((r) => {
        const name =
          r.player === humanPlayer ? t('hud.you') : (state.players[r.player]?.name ?? '');
        const colour = playerCssColour(r.player);
        return (
          `<tr class="${r.player === humanPlayer ? 'you' : ''}">` +
          `<td class="who">${shapeSvg(playerShape(r.player), colour)}${avatarImg(avatars.get(r.player))}<span class="name">${escape(name)}</span></td>` +
          `${cells(r)}</tr>`
        );
      })
      .join('');
    const sum = (pick: (r: CampaignEndView['rows'][number]) => number): number =>
      level.rows.reduce((total, r) => total + pick(r), 0);
    const team =
      level.rows.length < 2
        ? ''
        : `<tr class="team"><td class="who"><span class="name">${escape(t('campaign.team'))}</span></td>` +
          cells({
            ground: sum((r) => r.ground),
            guns: sum((r) => r.guns),
            ships: sum((r) => r.ships),
            grunts: sum((r) => r.grunts),
            bonus: sum((r) => r.bonus),
            total: sum((r) => r.total),
          }) +
          `</tr>`;
    const heading = (key: TextKey): string => `<th>${t(key)}</th>`;
    const head =
      `<tr class="head"><th></th>${heading('campaign.colGround')}${heading('campaign.colGuns')}` +
      `${heading('campaign.colShips')}${heading('campaign.colGrunts')}${heading('campaign.colBonus')}` +
      `${heading('hud.colPoints')}</tr>`;
    // The battle report in place of a chart (the user's, 2026-11-30): the threat only ever fell.
    const report = campaignReportMarkup(
      level,
      Object.values(defaultConfigBundle.art.campaign.sails),
      state.round,
      level.cleared ? retreatReason(state) : 'lost',
    );
    return (
      `<div class="banner summary campaign-end${level.cleared ? ' cleared' : ''}">` +
      `<h2 class="headline">${text}</h2>` +
      (this.context === null ? '' : `<p class="campaign-line">${escape(this.context)}</p>`) +
      `<table class="final campaign-points">${head}${rows}${team}</table>` +
      report +
      `<div class="end-buttons">${this.buttons()}</div></div>` +
      `<div class="peek-bar"><span>${text}</span><button class="peek">${withIcon('eye', t('end.showSummary'))}</button></div>`
    );
  }
}
