import { botBadge } from '../botBadge.js';
import {
  CHART_H,
  CHART_W,
  chartFrame,
  podiumMarkup,
  rankCell,
  rowClasses,
  scaleLabel,
  ticked,
  tickLabel,
} from '../endParts.js';
import { escape } from '../html.js';
import { t } from '../i18n.js';
import { AWARD_ICONS, ICONS } from '../icons.js';
import type { SummaryContent } from '../versusSummary.js';
import type { ResultsSide, RoyaleResults } from './results.js';
import { WHY } from './royaleHud.js';

/**
 * A battle royale's results (BATTLE_ROYALE §12), as the end screen frames them: the winner named,
 * or the person's own win; their place and why they went out; the podium of the first three; the
 * highlights of their game as award cards; their place round by round against the cut line; and
 * everyone's place, points and way out. Play again leads back to a battle royale's lobby.
 */
export function royaleSummary(results: RoyaleResults): SummaryContent {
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

  const podium = podiumMarkup(
    results.podium.map((side) => ({
      names: names(side),
      score: side.score,
      place: side.place,
      you: side.you,
    })),
  );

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
      return (
        `<tr class="${rowClasses(won, side.out !== null, side.you)}">${rankCell(side.place, won)}` +
        `<td class="who"><span class="name">${names(side)}</span></td>` +
        `<td data-count="${side.score}">${side.score}</td><td class="how">${escape(outText(side))}</td></tr>`
      );
    })
    .join('');
  const table =
    `<table class="final royale-final"><tr class="head"><th></th><th></th>` +
    `<th>${t('hud.colPoints')}</th><th>${t('royale.end.colOut')}</th></tr>${rows}</table>`;

  const text = escape(headline);
  return {
    classes: `royale-results many${results.won ? ' won' : ''}`,
    headline: text,
    body:
      `<h2 class="headline">${results.won ? `<span class="winner-mark" aria-hidden="true">${ICONS.crown}</span>` : ''}${text}</h2>` +
      `<p class="your-place">${escape(place)}</p>${why}` +
      `${podium}${highlights}${rankChart(results)}${table}`,
  };
}

/**
 * The person's place round by round, 1 at the top, against the cut line — the places below it
 * shaded, those who went out — and the winner's beside it, dotted; a round the person was not
 * ranked in breaks their line.
 */
function rankChart(results: RoyaleResults): string {
  const chart = results.chart;
  if (chart === null || chart.rounds.length < 2) return '';
  const n = chart.rounds.length;
  const depth = Math.max(2, chart.sides);
  const stepX = CHART_W / n;
  const xOf = (i: number): number => Number(((i + 0.5) * stepX).toFixed(1));
  const yOf = (place: number): number => Number((((place - 1) / (depth - 1)) * CHART_H).toFixed(1));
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
  const ticks = chart.rounds
    .map((round, i) => (ticked(i, n) ? tickLabel(xOf(i), round) : ''))
    .join('');
  const scale = [1, Math.round((depth + 1) / 2), depth]
    .filter((v, i, all) => all.indexOf(v) === i)
    .map((place) => scaleLabel(yOf(place), place))
    .join('');
  return chartFrame(
    'rank-chart',
    t('royale.end.chartCaption'),
    `${shade}<path class="cut-line" d="${line}" fill="none"/>` +
      `<line x1="0" y1="0" x2="${CHART_W}" y2="0" class="grid"/>` +
      `${scale}${ticks}${winner}` +
      `<path class="line you-line" pathLength="1" d="${path(chart.you)}" fill="none" stroke-width="3" stroke-linejoin="round"/>` +
      `${dots(chart.you, 'you-dot')}`,
  );
}
