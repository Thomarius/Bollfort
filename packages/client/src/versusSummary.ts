import type { TextKey } from '@bollfort/config';
import type { MatchState } from '@bollfort/sim';

import { titleMarkup, type Award } from './awards.js';
import { botBadge } from './botBadge.js';
import { playerCssColour } from './colours.js';
import {
  CHART_H,
  CHART_TOP,
  CHART_W,
  chartFrame,
  contextLine,
  rankCell,
  rowClasses,
  scaleLabel,
  ticked,
  tickLabel,
  whoCell,
} from './endParts.js';
import { escape } from './html.js';
import { t } from './i18n.js';
import { AWARD_ICONS, ICONS } from './icons.js';
import { mutatorChips } from './mutators.js';
import {
  lifePips,
  endOfMatchText,
  isTeamMatch,
  standings,
  teamName,
  teamStandings,
  yourPlace,
} from './scores.js';
import { SHAPE_PATHS, playerShape, shapeSvg } from './shapes.js';
import { avatarImg } from './steam/avatars.js';
import { scoreChart, type MatchLog } from './summary.js';

/** A match's summary as the end screen frames it (`EndScreen`): its classes, headline and body. */
export interface SummaryContent {
  classes: string;
  /** The headline, escaped, for the bar the summary folds to. */
  headline: string;
  body: string;
  /** Each round's scores as the chart's hover shows them, by the round's place on it. */
  roundTips?: string[];
}

/** What a versus match's summary is drawn from. */
export interface VersusInput {
  state: MatchState;
  humanPlayer: number;
  teamed: boolean;
  avatars: ReadonlyMap<number, string>;
  /** Only a log that saw the match: one that heard no resolution would claim noughts. */
  log: MatchLog | null;
  /** What the result did to a tournament, under the headline. */
  context: string | null;
  awards: readonly Award[];
}

/**
 * A versus match's summary — a tournament's match's too: a headline in the look's lettering and,
 * for a viewer who did not win, their own place; each player's or team's standing, the winner
 * crowned, with the walls they knocked down and lost, their aim and the lives left; up to three
 * awards; and every score charted round by round, a round's scores on hover.
 */
export function versusSummary(input: VersusInput): SummaryContent {
  const { state, humanPlayer, teamed, avatars, log } = input;
  const text = escape(endOfMatchText(state, humanPlayer));
  const place = yourPlace(state, humanPlayer);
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
                `<span class="member"><b style="background:${playerCssColour(id)}"></b>${avatarImg(avatars.get(id))}${state.players[id]?.isBot === true ? botBadge() : ''}${escape(nameOf(id))}</span>`,
            )
            .join('');
          return (
            `<tr class="${rowClasses(won, s.eliminated, mine)}">${rankCell(i + 1, won)}` +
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
            `<tr class="${rowClasses(won, s.eliminated, s.player === humanPlayer)}">${rankCell(i + 1, won)}` +
            whoCell(
              s.player,
              name,
              state.players[s.player]?.isBot === true,
              avatars.get(s.player),
            ) +
            `${points([s.player], s.score)}${stats([s.player])}` +
            `${lives(state.players[s.player]?.team ?? s.player, s.eliminated)}</tr>`
          );
        })
        .join('');
  const table = `<table class="final">${head}${rows}</table>`;
  // More than five rows set tighter, so eight players' summary fits a 1400×900 window whole.
  const many = (teamed ? teamStandings(state) : standings(state)).length > 5 ? ' many' : '';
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
  const chart = scoreChartMarkup(state, humanPlayer, log);
  return {
    classes: many.trim(),
    headline: text,
    body:
      `<h2 class="headline">${mark}${text}</h2>${place === null ? '' : `<p class="your-place">${escape(place)}</p>`}` +
      (input.context === null ? '' : contextLine(input.context, ICONS.trophy)) +
      // The mutators played, so a result is read against its rules (docs/MUTATORS.md §2).
      (state.ruleset.mutators.length === 0
        ? ''
        : `<div class="chips mutator-line">${mutatorChips(state.ruleset.mutators).join('')}</div>`) +
      `${table}${awardsMarkup(input)}${chart.html}`,
    roundTips: chart.tips,
  };
}

/**
 * Up to three awards (PLAN 11.18 Y5), each a card: its icon and title, the player in their
 * colour and shape, and what earned it.
 */
function awardsMarkup({ awards, state, humanPlayer }: VersusInput): string {
  if (awards.length === 0) return '';
  const cards = awards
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
 * Every score round by round, one line per player — per team in a team match — so the
 * end of a match shows where it was won. The viewer's own line is drawn heaviest; light
 * lines mark nought, half and the top score, the rounds are numbered along the bottom, and
 * a round under the pointer shows everyone's score there.
 */
function scoreChartMarkup(
  state: MatchState,
  humanPlayer: number,
  log: MatchLog | null,
): { html: string; tips: string[] } {
  // A campaign's scores run on from level to level: its chart is this level's points alone.
  const carried = (id: number): number => state.ruleset.campaign?.carry.scores[id] ?? 0;
  const tips: string[] = [];
  if (log === null || log.scores.length < 2) return { html: '', tips };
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
        scaleLabel(y, Math.round(top * share))
      );
    })
    .join('');
  // The lines start from nought, before the first round seen: the start of the match,
  // or where a client that joined part-way came in.
  const first = log.scores[0]?.round ?? 1;
  const step = CHART_W / rounds;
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
    if (ticked(i, rounds)) ticks += tickLabel(x, round.round);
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
    tips[i] = `<strong>${t('round.label', { round: round.round })}</strong><ul>${rows}</ul>`;
  });
  const start = first === 1 ? t('hud.chartStart') : t('round.label', { round: first - 1 });
  const html = chartFrame(
    '',
    t('hud.chartCaption'),
    `${grid}${tickLabel(0, start, 'start')}${ticks}` +
      `<line class="guide" x1="0" x2="0" y1="0" y2="${CHART_H}" style="visibility:hidden"/>${lines}${hits}`,
    `<div class="chart-tip" hidden></div>`,
  );
  return { html, tips };
}
