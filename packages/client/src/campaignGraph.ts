import { defaultArtConfig, variantKind, type CampaignConfig } from '@bollfort/config';
import {
  campaignPath,
  type CampaignSave,
  type PathStage,
  type PathUpgrade,
} from '@bollfort/campaign';

import { escape } from './html.js';
import { t } from './i18n.js';
import {
  MINOR_UPGRADE_BADGE as MINOR_BADGE,
  UPGRADE_BADGE as BADGE,
  UPGRADE_ICONS,
} from './campaignIcons.js';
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

/** An upgrade taken, by its name: a tower's own where the card was a tower. */
function takenName(upgrade: PathUpgrade): string {
  return upgrade.kind === 'tower' && upgrade.tower !== null
    ? towerName(variantKind(upgrade.tower))
    : upgradeName(upgrade.kind);
}

/**
 * Each player's colour as CSS: the slot chosen for them (`colours`, a room's seats or the solo
 * picker), else the one their save remembers, else their number's. Read from the art's own
 * players, never the HUD's palette, which is the last match's (co-op session, 2026-12-05: the
 * lobby's marks did not match the colours chosen).
 */
export function pathColours(save: CampaignSave, colours?: readonly number[]): string[] {
  const slots = defaultArtConfig.players;
  return save.players.map(
    (p, k) => slots[(colours?.[k] ?? p.colour ?? k) % slots.length]?.base ?? '#ffffff',
  );
}

/** A player's upgrade on its badge, in their colour, with its name as its tip where `tip`. */
function upgradeMark(upgrade: PathUpgrade, colour: string, tip: boolean): string {
  const icon =
    upgrade.kind === 'tower' && upgrade.tower !== null
      ? towerSvg(variantKind(upgrade.tower), 'currentColor')
      : UPGRADE_ICONS[upgrade.kind];
  const tipped = tip ? ` data-tip="${escape(takenName(upgrade))}"` : '';
  return `<span class="path-upgrade" style="color:${colour}"${tipped}>${icon}</span>`;
}

/**
 * The link after a stage: a plain line, or an upgrade's badge and what each player took there.
 * One tip only, since a tip shows on hover and the mark is inside the link, so both would open
 * together: that an upgrade comes, until one is taken; then alone, the upgrade's name on its
 * mark; in co-op, who took what on the link.
 */
function linkMarkup(
  stage: PathStage,
  players: readonly string[],
  colours: readonly string[],
): string {
  const upgrade = stage.upgrade;
  if (upgrade === null) return '<li class="path-link" aria-hidden="true"></li>';
  const chosen = upgrade.taken.some((u) => u !== null);
  const team = players.length > 1;
  const marks = chosen
    ? upgrade.taken
        .map((u, player) => (u === null ? '' : upgradeMark(u, colours[player] ?? '#ffffff', !team)))
        .join('')
    : `<span class="path-badge">${upgrade.minor ? MINOR_BADGE : BADGE}</span>`;
  const tip = !chosen
    ? t(upgrade.minor ? 'campaign.pathMinorTip' : 'campaign.pathUpgradeTip')
    : team
      ? upgrade.taken
          .map((u, p) => `${players[p] ?? ''}: ${u === null ? '…' : takenName(u)}`)
          .join('\n')
      : null;
  // A player a line (co-op session, 2026-12-05): the tip's lines kept by `data-tip-lines`.
  const tipped =
    tip === null ? '' : ` data-tip="${escape(tip)}"${team && chosen ? ' data-tip-lines' : ''}`;
  // A minor upgrade's link is smaller and unlabelled, its tip enough (the user's, 2026-12-21).
  const label = upgrade.minor ? '' : `<small>${escape(t('campaign.pathUpgrade'))}</small>`;
  return `<li class="path-link upgrade${upgrade.minor ? ' minor' : ''}${chosen ? ' taken' : ''}"${tipped}><span class="path-marks">${marks}</span>${label}</li>`;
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
export function campaignGraphMarkup(
  config: CampaignConfig,
  save: CampaignSave,
  /** Each player's colour slot, where the page knows it better than the save (`pathColours`). */
  colours?: readonly number[],
): string {
  const path = campaignPath(config, save);
  const names = save.players.map((p) => p.name);
  const css = pathColours(save, colours);
  const items = path.flatMap((stage, k) =>
    k === path.length - 1
      ? [stageMarkup(stage)]
      : [stageMarkup(stage), linkMarkup(stage, names, css)],
  );
  return `<ol class="campaign-path" aria-label="${escape(t('campaign.pathTitle'))}">${items.join('')}</ol>`;
}
