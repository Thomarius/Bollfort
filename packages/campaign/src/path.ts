import type { CampaignConfig, TowerVariant, UpgradeKind } from '@bollfort/config';

import { levelOrder, won } from './run.js';
import type { CampaignSave } from './save.js';
import { offerStages } from './upgrades.js';

/**
 * The whole campaign as a path, for its graph (docs/CAMPAIGN.md §14.1, the user's, 2026-11-29):
 * every stage in the order played, what became of those played, and where the upgrades come
 * between them. Read from the config and the save alone, so the graph follows any change to the
 * levels or to `upgradesAfter`.
 */

/** One upgrade a player took at an offer: the card, and the tower with the Special tower card. */
export interface PathUpgrade {
  kind: UpgradeKind;
  tower: TowerVariant | null;
}

export interface PathStage {
  /** Its place in the order played, 0-based. */
  stage: number;
  /** The level played there, by its index in `levels`. */
  level: number;
  /** The campaign's last stage, its final battle. */
  final: boolean;
  /**
   * `cleared` played and won; `next` the one the campaign plays next; `lost` the one that ended a
   * campaign lost; `ahead` not reached yet.
   */
  state: 'cleared' | 'next' | 'lost' | 'ahead';
  /** Tries at it so far, the one that cleared it included. */
  tries: number;
  /** The team's points from the try that cleared it; null until cleared. */
  points: number | null;
  /**
   * The upgrade offer that clearing it brings, or null for none: by player, what each took there,
   * null for a player who has not chosen yet (or found nothing left to offer).
   */
  upgrade: { index: number; minor: boolean; taken: (PathUpgrade | null)[] } | null;
}

export function campaignPath(config: CampaignConfig, save: CampaignSave): PathStage[] {
  const order = levelOrder(config, save);
  // Major and minor offers alike (CAMPAIGN §10.2): a player's n-th card taken is the n-th offer's.
  const after = offerStages(config, save);
  const minor = config.difficulties[save.difficulty].minorUpgradesAfter;
  // The history's tries by stage: a stage moves on only when cleared.
  const tries = order.map(() => 0);
  const points: (number | null)[] = order.map(() => null);
  let stage = 0;
  for (const record of save.history) {
    if (stage >= order.length) break;
    tries[stage] = (tries[stage] ?? 0) + 1;
    if (record.result === 'cleared') {
      points[stage] = record.points.reduce((a, b) => a + b, 0);
      stage++;
    }
  }
  const lostHere = save.finished && !won(config, save);
  return order.map((level, k) => {
    const index = after.indexOf(k);
    return {
      stage: k,
      level,
      final: k === order.length - 1,
      state: k < save.stage ? 'cleared' : k === save.stage ? (lostHere ? 'lost' : 'next') : 'ahead',
      tries: tries[k] ?? 0,
      points: points[k] ?? null,
      upgrade:
        index < 0 || k === order.length - 1
          ? null
          : {
              index,
              minor: minor.includes(k),
              taken: save.players.map((_, player) => {
                const kind = save.carry.upgrades[player]?.[index];
                if (kind === undefined) return null;
                return {
                  kind,
                  tower: kind === 'tower' ? (save.carry.towers[player] ?? null) : null,
                };
              }),
            },
    };
  });
}
