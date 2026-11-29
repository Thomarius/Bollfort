import { variantKind, type CampaignConfig } from '@bollfort/config';
import {
  campaignPath,
  type CampaignSave,
  type PathStage,
  type PathUpgrade,
} from '@bollfort/campaign';
import type { UpgradeKind } from '@bollfort/config';

import { playerCssColour } from './colours.js';
import { escape } from './html.js';
import { t } from './i18n.js';
import { towerSvg } from './towerIcons.js';
import { towerName } from './towers.js';
import { upgradeName } from './campaignScreens.js';

/**
 * The campaign's graph over a level's intro (docs/CAMPAIGN.md §14.1, the user's, 2026-11-29): every
 * level of the run as a small picture of its real map, in the order played, what became of those
 * played, the next one marked, and a badge between levels wherever an upgrade comes — once chosen,
 * each player's upgrade on it. Laid out from `campaignPath`, so it follows the config: more levels,
 * other upgrade places.
 */

const SVG = (body: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Each upgrade's mark on the graph; the Special tower card's is its tower's emblem once chosen. */
const UPGRADE_ICONS: Record<UpgradeKind, string> = {
  shotSpeed: SVG('<circle cx="15" cy="12" r="4.5"/><path d="M2 8h6M1 12h7M2 16h6"/>'),
  firstHit: SVG(
    '<path d="M12 2.5l2 5.5 5.5-2-3 5 5 3.5-6 .5.5 6-4-4.5-4 4.5.5-6-6-.5 5-3.5-3-5 5.5 2z"/>',
  ),
  openingCannons: SVG(
    '<circle cx="8" cy="16" r="4"/><path d="M10.5 13 18 7.5"/><path d="M19 2v6M16 5h6"/>',
  ),
  tower: SVG('<path d="M6 21V9h12v12M5 9V4h3v2h2V4h4v2h2V4h3v5M10 21v-4h4v4"/>'),
};

/** The badge where an upgrade is still to come. */
const BADGE = SVG(
  '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" fill="currentColor"/>',
);

function upgradeMark(upgrade: PathUpgrade, player: number): string {
  const colour = playerCssColour(player);
  const name =
    upgrade.kind === 'tower' && upgrade.tower !== null
      ? towerName(variantKind(upgrade.tower))
      : upgradeName(upgrade.kind);
  const icon =
    upgrade.kind === 'tower' && upgrade.tower !== null
      ? towerSvg(variantKind(upgrade.tower), colour)
      : UPGRADE_ICONS[upgrade.kind];
  return `<span class="path-upgrade" style="color:${colour}" data-tip="${escape(name)}">${icon}</span>`;
}

/** The link after a stage: a plain line, or an upgrade's badge and what each player took there. */
function linkMarkup(stage: PathStage, players: readonly string[]): string {
  const upgrade = stage.upgrade;
  if (upgrade === null) return '<li class="path-link" aria-hidden="true"></li>';
  const chosen = upgrade.taken.some((u) => u !== null);
  const marks = chosen
    ? upgrade.taken.map((u, player) => (u === null ? '' : upgradeMark(u, player))).join('')
    : `<span class="path-badge">${BADGE}</span>`;
  const tip =
    players.length > 1 && chosen
      ? upgrade.taken
          .map((u, p) => `${players[p] ?? ''}: ${u === null ? '…' : upgradeName(u.kind)}`)
          .join(' · ')
      : t('campaign.pathUpgradeTip');
  return `<li class="path-link upgrade${chosen ? ' taken' : ''}" data-tip="${escape(tip)}"><span class="path-marks">${marks}</span><small>${escape(t('campaign.pathUpgrade'))}</small></li>`;
}

function stageMarkup(stage: PathStage): string {
  const name = stage.final
    ? t('campaign.pathFinal')
    : t('campaign.pathLevel', { n: stage.stage + 1 });
  const result =
    stage.state === 'cleared'
      ? `✓ ${t('campaign.pathPoints', { n: stage.points ?? 0 })}`
      : stage.state === 'next'
        ? stage.tries > 0
          ? t('campaign.pathRetry')
          : t('campaign.pathNext')
        : stage.state === 'lost'
          ? `✗ ${t('campaign.pathLost')}`
          : '';
  const tries = stage.tries > 1 ? t('campaign.pathTries', { n: stage.tries }) : '';
  const classes = ['path-stage', stage.state, ...(stage.final ? ['final'] : [])].join(' ');
  return (
    `<li class="${classes}"${stage.state === 'next' ? ' aria-current="step"' : ''}>` +
    `<canvas class="path-map" data-stage="${stage.stage}"></canvas>` +
    `<b>${escape(name)}</b>` +
    `<small>${escape(result)}${tries === '' ? '' : `<br>${escape(tries)}`}</small>` +
    `</li>`
  );
}

/** The graph's markup; its maps are drawn by `drawCampaignGraph` (`campaignMap.ts`) once it is on the page. */
export function campaignGraphMarkup(config: CampaignConfig, save: CampaignSave): string {
  const path = campaignPath(config, save);
  const names = save.players.map((p) => p.name);
  const items = path.flatMap((stage, k) =>
    k === path.length - 1 ? [stageMarkup(stage)] : [stageMarkup(stage), linkMarkup(stage, names)],
  );
  return `<ol class="campaign-path" aria-label="${escape(t('campaign.pathTitle'))}">${items.join('')}</ol>`;
}
