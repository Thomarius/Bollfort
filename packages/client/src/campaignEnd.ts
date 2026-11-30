import type { CampaignConfig, TextKey } from '@bollfort/config';
import type { MatchState } from '@bollfort/sim';

import { MARKS, shipIcon } from './campaignIcons.js';
import { escape } from './html.js';
import { t } from './i18n.js';
import type { MatchLog } from './summary.js';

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
  const tile = (
    icon: string,
    value: string,
    label: string,
    share: number | null,
    tone = '',
  ): string =>
    `<li class="report-tile${tone}">${icon}<b>${escape(value)}</b><small>${escape(label)}</small>` +
    (share === null
      ? ''
      : `<i class="meter"><i style="width:${Math.round(Math.min(1, Math.max(0, share)) * 100)}%"></i></i>`) +
    `</li>`;
  const kinds: TextKey[] = [
    'campaign.raidersSunk',
    'campaign.transportsSunk',
    'campaign.frostSunk',
  ];
  const tiles = kinds
    .map((label, k) => ({ label, n: view.sunk[k] ?? 0, of: view.arrived[k] ?? 0, k }))
    .filter((kind) => kind.of > 0)
    .map((kind) =>
      tile(
        shipIcon(sails[kind.k] ?? '#fff'),
        t('campaign.outOf', { n: kind.n, of: kind.of }),
        t(kind.label),
        kind.n / kind.of,
      ),
    );
  if (view.gruntsLanded > 0) {
    tiles.push(
      tile(
        MARKS.soldier,
        t('campaign.outOf', { n: view.gruntsBeaten, of: view.gruntsLanded }),
        t('campaign.gruntsBeaten'),
        view.gruntsBeaten / view.gruntsLanded,
      ),
    );
  }
  tiles.push(
    tile(
      MARKS.castle,
      String(view.castlesTaken),
      t('campaign.castlesLost', { n: view.castlesTaken }),
      null,
      view.castlesTaken > 0 ? ' bad' : ' good',
    ),
  );
  const endings: Record<LevelEnding, TextKey> = {
    threat: 'campaign.endedThreat',
    rounds: 'campaign.endedRounds',
    lost: 'campaign.endedLost',
  };
  tiles.push(tile(MARKS.rounds, String(rounds), t(endings[ending], { n: rounds }), null));
  return `<ul class="campaign-report" style="--tiles:${tiles.length}">${tiles.join('')}</ul>`;
}
