import { defaultConfigBundle, type CampaignConfig, type TextKey } from '@bollfort/config';
import type { MatchState } from '@bollfort/sim';

import { MARKS, shipIcon } from './campaignIcons.js';
import { contextLine, figureTiles, whoCell, type FigureTile } from './endParts.js';
import { escape } from './html.js';
import { t } from './i18n.js';
import { retreatReason } from './render/retreat.js';
import type { MatchLog } from './summary.js';
import type { SummaryContent } from './versusSummary.js';

/** One player's points from a campaign level, by where they came from. */
export interface CampaignEndRow {
  player: number;
  ground: number;
  guns: number;
  ships: number;
  grunts: number;
  /** The level's bonus, once cleared, as `recordLevel` adds it to every player. */
  bonus: number;
  /** Everything earned in the level, the bonus in it: the score less what was carried in. */
  total: number;
}

/**
 * A campaign level's end screen (docs/CAMPAIGN.md CA12), apart from its drawing so it is tested
 * without a page: each player's points by source and the fleet's tally — ships sunk of those that
 * came by kind, grunts beaten of those that landed, castles taken.
 */
export interface CampaignEndView {
  cleared: boolean;
  rows: CampaignEndRow[];
  arrived: readonly number[];
  sunk: readonly number[];
  gruntsLanded: number;
  gruntsBeaten: number;
  castlesTaken: number;
}

/**
 * The view of a campaign level just over, or null for any other match. The sources are the log's,
 * from the events this page saw; the total is the state's, always whole — a page that came in
 * part-way shows what it saw by source, and the right total.
 */
export function campaignEndView(
  state: MatchState,
  log: MatchLog | null,
  config: CampaignConfig,
): CampaignEndView | null {
  const rules = state.ruleset.campaign;
  const fleet = state.campaign;
  if (rules === undefined || fleet === null) return null;
  const cleared = state.endedBy === 'level_cleared';
  const level = config.levels[rules.level];
  const bonus =
    cleared && level !== undefined
      ? Math.round(level.clearPoints * config.difficulties[rules.difficulty].scoreMultiplier)
      : 0;
  const rows = state.players.map((p) => {
    const from = log?.pointsFrom.get(p.id);
    const earned = p.score - (rules.carry.scores[p.id] ?? 0);
    return {
      player: p.id,
      ground: from?.ground ?? 0,
      guns: from?.guns ?? 0,
      ships: log?.shipPoints.get(p.id) ?? 0,
      grunts: log?.gruntPoints.get(p.id) ?? 0,
      bonus,
      total: earned + bonus,
    };
  });
  // Arrivals only the log saw; a ship sunk had arrived, so the tally never reads "3 of 2".
  const arrived = fleet.sunk.map((n, k) => Math.max(n, log?.arrived[k] ?? 0));
  return {
    cleared,
    rows,
    arrived,
    sunk: [...fleet.sunk],
    gruntsLanded: Math.max(fleet.gruntsKilled, log?.gruntsLanded ?? 0),
    gruntsBeaten: fleet.gruntsKilled,
    castlesTaken: fleet.castlesTaken,
  };
}

/** How the level ended, for the report's rounds tile: the threat beaten, the rounds held, or lost. */
export type LevelEnding = 'threat' | 'rounds' | 'lost';

/**
 * A campaign level's battle report (the user's, 2026-11-30, in place of the threat's chart, which
 * only ever fell): a tile for each kind of ship that came — sunk of those that came, a meter, the
 * kind's sail on its ship — the soldiers beaten of those that landed, the castles they took, and
 * the rounds played with why the level ended. Equal tiles in a row, as the campaign's cards.
 */
export function campaignReportMarkup(
  view: CampaignEndView,
  sails: readonly string[],
  rounds: number,
  ending: LevelEnding,
): string {
  const kinds: TextKey[] = [
    'campaign.raidersSunk',
    'campaign.transportsSunk',
    'campaign.frostSunk',
  ];
  const tiles: FigureTile[] = kinds
    .map((label, k) => ({ label, n: view.sunk[k] ?? 0, of: view.arrived[k] ?? 0, k }))
    .filter((kind) => kind.of > 0)
    .map((kind) => ({
      icon: shipIcon(sails[kind.k] ?? '#fff'),
      value: t('campaign.outOf', { n: kind.n, of: kind.of }),
      label: t(kind.label),
      share: kind.n / kind.of,
    }));
  if (view.gruntsLanded > 0) {
    tiles.push({
      icon: MARKS.soldier,
      value: t('campaign.outOf', { n: view.gruntsBeaten, of: view.gruntsLanded }),
      label: t('campaign.gruntsBeaten'),
      share: view.gruntsBeaten / view.gruntsLanded,
    });
  }
  tiles.push({
    icon: MARKS.castle,
    value: String(view.castlesTaken),
    label: t('campaign.castlesLost', { n: view.castlesTaken }),
    tone: view.castlesTaken > 0 ? 'bad' : 'good',
  });
  const endings: Record<LevelEnding, TextKey> = {
    threat: 'campaign.endedThreat',
    rounds: 'campaign.endedRounds',
    lost: 'campaign.endedLost',
  };
  tiles.push({
    icon: MARKS.rounds,
    value: String(rounds),
    label: t(endings[ending], { n: rounds }),
  });
  return figureTiles(tiles, 'campaign-report');
}

/**
 * A campaign level's summary (docs/CAMPAIGN.md CA12), as the end screen frames it, in place of
 * versus play's standings and awards: the level won or lost, what it means for the campaign, each
 * player's points by where they came from — and the team's, in co-op — the battle's report.
 */
export function campaignSummary(
  state: MatchState,
  humanPlayer: number,
  level: CampaignEndView,
  avatars: ReadonlyMap<number, string>,
  headline: string | null,
  context: string | null,
): SummaryContent {
  const text = escape(
    headline ?? t(level.cleared ? 'campaign.levelCleared' : 'campaign.levelLost'),
  );
  const cells = (r: Omit<CampaignEndRow, 'player'>): string =>
    [r.ground, r.guns, r.ships, r.grunts, r.bonus].map((n) => `<td>${n}</td>`).join('') +
    `<td class="total" data-count="${r.total}">${r.total}</td>`;
  const rows = level.rows
    .map((r) => {
      const player = state.players[r.player];
      const name = r.player === humanPlayer ? t('hud.you') : (player?.name ?? '');
      return (
        `<tr class="${r.player === humanPlayer ? 'you' : ''}">` +
        whoCell(r.player, name, player?.isBot === true, avatars.get(r.player)) +
        `${cells(r)}</tr>`
      );
    })
    .join('');
  const sum = (pick: (r: CampaignEndRow) => number): number =>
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
  return {
    classes: `campaign-end${level.cleared ? ' cleared' : ''}`,
    headline: text,
    body:
      `<h2 class="headline">${text}</h2>` +
      (context === null ? '' : contextLine(context)) +
      `<table class="final campaign-points">${head}${rows}${team}</table>` +
      report,
  };
}
