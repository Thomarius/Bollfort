import {
  UPGRADE_KINDS,
  type CampaignConfig,
  type CampaignLevelRules,
  type UpgradeKind,
} from '@bollfort/config';
import { streamFor } from '@bollfort/sim';

import type { CampaignSave } from './save.js';

/**
 * Upgrades between levels (docs/CAMPAIGN.md §10): after certain levels of the run each player is
 * offered two at random of those they have not taken, chooses one, and keeps it to the campaign's
 * end. Each player's own, never the team's (the user's, 2026-11-28).
 */

/** What a player's upgrades come to in a level's rules. */
export function upgradeRules(
  config: CampaignConfig,
  taken: readonly UpgradeKind[],
): CampaignLevelRules['upgrades'][number] {
  const has = (kind: UpgradeKind): boolean => taken.includes(kind);
  return {
    taken: [...taken],
    shotSpeed: has('shotSpeed') ? config.upgrades.shotSpeed : 1,
    firstHitExtra: has('firstHit') ? config.upgrades.firstHitExtra : 0,
    openingCannons: has('openingCannons') ? config.upgrades.openingCannons : 0,
    roundCannons: has('openingCannons') ? config.upgrades.roundCannons : 0,
  };
}

/**
 * The cards offered to one player after the level at `stage` was cleared: `offered` of the
 * upgrades they have not taken, in an order drawn from the campaign's seed, the stage and the
 * player — so a save resumed offers the same, and every page of a co-op room agrees. Null where
 * nothing is left to offer; one card where one is.
 */
export function drawOffer(
  config: CampaignConfig,
  seed: number,
  stage: number,
  player: number,
  taken: readonly UpgradeKind[],
): UpgradeKind[] | null {
  const left = UPGRADE_KINDS.filter((kind) => !taken.includes(kind));
  if (left.length === 0) return null;
  const order = streamFor(seed, `campaign-upgrade:${stage}:${player}`).shuffle([...left]);
  return order.slice(0, config.upgrades.offered);
}

/** Whether clearing the level at `stage` brings an offer, by the difficulty's `upgradesAfter`. */
export function offersUpgrades(config: CampaignConfig, save: CampaignSave, stage: number): boolean {
  return config.difficulties[save.difficulty].upgradesAfter.includes(stage);
}

/** Every player's offer after the level at `stage` was cleared, or nulls where there is none. */
export function offersAfter(
  config: CampaignConfig,
  save: CampaignSave,
  stage: number,
): (UpgradeKind[] | null)[] {
  return save.players.map((_, player) =>
    offersUpgrades(config, save, stage)
      ? drawOffer(config, save.seed, stage, player, save.carry.upgrades[player] ?? [])
      : null,
  );
}

/** Whether any player still has an offer to choose from: the next level waits for it. */
export function awaitingUpgrades(save: CampaignSave): boolean {
  return save.offers.some((offer) => offer !== null);
}

/**
 * A player's choice from their offer: the upgrade theirs to the campaign's end, the offer gone. A
 * choice not on their offer, or with no offer, changes nothing.
 */
export function chooseUpgrade(
  save: CampaignSave,
  player: number,
  kind: UpgradeKind,
  now: string,
): CampaignSave {
  const offer = save.offers[player];
  if (offer === null || offer === undefined || !offer.includes(kind)) return save;
  return {
    ...save,
    playedAt: now,
    carry: {
      ...save.carry,
      upgrades: save.carry.upgrades.map((taken, i) => (i === player ? [...taken, kind] : taken)),
    },
    offers: save.offers.map((o, i) => (i === player ? null : o)),
  };
}
