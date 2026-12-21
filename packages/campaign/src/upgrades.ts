import {
  isMinorUpgrade,
  MINOR_UPGRADE_KINDS,
  RETIRED_KINDS,
  SPECIAL_KINDS,
  UPGRADE_KINDS,
  variantOf,
  type CampaignConfig,
  type CampaignLevelRules,
  type SpecialKind,
  type TowerVariant,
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
  tower: TowerVariant | null = null,
): CampaignLevelRules['upgrades'][number] {
  const has = (kind: UpgradeKind): boolean => taken.includes(kind);
  // A minor upgrade's copies add up (CAMPAIGN §10.2).
  const copies = (kind: UpgradeKind): number => taken.filter((k) => k === kind).length;
  const minor = config.upgrades.minor;
  return {
    taken: [...taken],
    shotSpeed:
      (has('shotSpeed') ? config.upgrades.shotSpeed : 1) +
      copies('steadyPowder') * minor.steadyPowder,
    firstHitExtra: has('firstHit') ? config.upgrades.firstHitExtra : 0,
    openingCannons:
      (has('openingCannons') ? config.upgrades.openingCannons : 0) +
      copies('spareGun') * minor.spareGun,
    roundCannons: has('openingCannons') ? config.upgrades.roundCannons : 0,
    tower,
    towerDiscount: tower === null ? 0 : config.upgrades.tower.discount,
    seaMines: has('seaMines') ? config.upgrades.seaMines.battles : null,
    seaMinesMax: config.upgrades.seaMines.maxPerPlayer,
    icebreaker: has('icebreaker'),
    weakHulls: copies('weakHull') * minor.weakHull,
    gruntCull: copies('fewerGrunts') * minor.fewerGrunts,
    masonry: copies('sturdyMasonry') * minor.sturdyMasonry,
    lookouts: copies('lookouts') * minor.lookouts,
    chisel: copies('chisel') * minor.chisel,
  };
}

/**
 * The minor cards offered to one player at their `index`-th minor offer (CAMPAIGN §10.2):
 * `minor.offered` kinds of `minor.kinds`, different from each other, drawn at random from the
 * campaign's seed, the offer and the player, so a save resumed offers the same. Every kind stays
 * on offer however often it was taken: the minor upgrades stack.
 */
export function drawMinorOffer(
  config: CampaignConfig,
  seed: number,
  index: number,
  player: number,
): UpgradeKind[] | null {
  const kinds = MINOR_UPGRADE_KINDS.filter((kind) => config.upgrades.minor.kinds.includes(kind));
  const offer = streamFor(seed, `campaign-minor:${index}:${player}`)
    .shuffle([...kinds])
    .slice(0, config.upgrades.minor.offered);
  return offer.length === 0 ? null : offer;
}

/**
 * The stages after which a difficulty brings an offer of either kind, in the order played: a
 * player's `taken` holds one card for each, so the n-th offered is the n-th taken.
 */
export function offerStages(config: CampaignConfig, save: CampaignSave): number[] {
  const d = config.difficulties[save.difficulty];
  return [...d.upgradesAfter, ...d.minorUpgradesAfter].sort((a, b) => a - b);
}

/** Whether clearing the level at `stage` brings a minor offer (CAMPAIGN §10.2). */
export function offersMinor(config: CampaignConfig, save: CampaignSave, stage: number): boolean {
  return config.difficulties[save.difficulty].minorUpgradesAfter.includes(stage);
}

/** Whether an offer is of the minor cards, which a screen titles apart. */
export function minorOffer(offer: readonly UpgradeKind[]): boolean {
  return offer.length > 0 && offer.every(isMinorUpgrade);
}

/** The towers the Special tower card may offer: the config's kinds still played (CAMPAIGN §10). */
export function towerKinds(config: CampaignConfig): SpecialKind[] {
  return SPECIAL_KINDS.filter(
    (kind) => config.upgrades.tower.kinds.includes(kind) && !RETIRED_KINDS.includes(kind),
  );
}

/**
 * The towers offered to a player who took the Special tower card after the level at `stage`
 * (CAMPAIGN §10, the user's, 2026-11-28): `choices` kinds drawn at random, the first at cost 2,
 * the second at cost 3, every other by a coin flip. From the campaign's seed, the stage and the
 * player, as the cards were, so a save resumed offers the same.
 */
export function drawTowerOffer(
  config: CampaignConfig,
  seed: number,
  stage: number,
  player: number,
): TowerVariant[] {
  const rng = streamFor(seed, `campaign-tower:${stage}:${player}`);
  const kinds = rng.shuffle(towerKinds(config)).slice(0, config.upgrades.tower.choices);
  return kinds.map((kind, k) =>
    variantOf(kind, k === 0 ? 2 : k === 1 ? 3 : rng.nextInt(2) === 0 ? 2 : 3),
  );
}

/**
 * The cards offered to one player at their `index`-th offer of the campaign (CAMPAIGN §10, the
 * user's, 2026-11-29: offers balanced). Each player's upgrades are put in an order drawn once from
 * the campaign's seed and the player, and the offers walk through it: the first offers its first
 * `offered`, the second the next, so every upgrade is seen before any is offered again; once all
 * have been, the offer is those not taken. Upgrades taken are never offered. So with six upgrades
 * and three cards (the user's, 2026-12-01), A, B and C first, D, E and F second — every upgrade
 * offered once on Normal and Veteran — and Easy's third three of the four not chosen. `always`
 * names cards every offer holds while not taken, first, in place of the walk's last: Legend's one
 * offer always holds the Special tower. A save resumed offers the same, and every page of a co-op
 * room agrees. Null where nothing is left to offer; fewer cards where fewer are left.
 */
export function drawOffer(
  config: CampaignConfig,
  seed: number,
  index: number,
  player: number,
  taken: readonly UpgradeKind[],
  always: readonly UpgradeKind[] = [],
): UpgradeKind[] | null {
  const n = config.upgrades.offered;
  // The offered kinds in their canonical order, whatever order the config lists them in.
  const kinds = UPGRADE_KINDS.filter((kind) => config.upgrades.offeredKinds.includes(kind));
  const order = streamFor(seed, `campaign-upgrade:${player}`).shuffle(kinds);
  const left = (kinds: readonly UpgradeKind[]): UpgradeKind[] =>
    kinds.filter((kind) => !taken.includes(kind));
  const fresh = left(order.slice(index * n));
  const seen = left(order.slice(0, index * n));
  const drawn = [...fresh, ...seen];
  // The difficulty's sure cards (Legend's Special tower) first while not taken, the drawn after
  // them, so the walk is otherwise the same.
  const sure = always.filter((kind) => kinds.includes(kind) && !taken.includes(kind));
  const offer = [...sure, ...drawn.filter((kind) => !sure.includes(kind))].slice(0, n);
  return offer.length === 0 ? null : offer;
}

/**
 * Which of the campaign's offers clearing the level at `stage` brings, counted from 0, by the
 * difficulty's `upgradesAfter`; null where it brings none.
 */
export function offerIndex(
  config: CampaignConfig,
  save: CampaignSave,
  stage: number,
): number | null {
  const index = config.difficulties[save.difficulty].upgradesAfter.indexOf(stage);
  return index < 0 ? null : index;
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
  if (offersMinor(config, save, stage)) {
    const minor = config.difficulties[save.difficulty].minorUpgradesAfter.indexOf(stage);
    return save.players.map((_, player) => drawMinorOffer(config, save.seed, minor, player));
  }
  const index = offerIndex(config, save, stage);
  return save.players.map((_, player) =>
    index === null
      ? null
      : drawOffer(
          config,
          save.seed,
          index,
          player,
          save.carry.upgrades[player] ?? [],
          config.difficulties[save.difficulty].alwaysOffered,
        ),
  );
}

/** Whether any player still has an offer, or a tower, to choose from: the next level waits. */
export function awaitingUpgrades(save: CampaignSave): boolean {
  return (
    save.offers.some((offer) => offer !== null) || save.towerOffers.some((offer) => offer !== null)
  );
}

/** Whether this player still has a card or a tower to choose (CAMPAIGN §10). */
export function choosing(save: CampaignSave, player: number): boolean {
  return (save.offers[player] ?? null) !== null || (save.towerOffers[player] ?? null) !== null;
}

/**
 * A player's choice from their offer: the upgrade theirs to the campaign's end, the offer gone. A
 * choice not on their offer, or with no offer, changes nothing. The Special tower card opens the
 * choice of towers (`drawTowerOffer`), the stage the one just cleared.
 */
export function chooseUpgrade(
  config: CampaignConfig,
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
    towerOffers:
      kind === 'tower'
        ? save.towerOffers.map((o, i) =>
            i === player ? drawTowerOffer(config, save.seed, save.stage - 1, player) : o,
          )
        : save.towerOffers,
  };
}

/** A player's tower from their offer of towers; anything else changes nothing. */
export function chooseTower(
  save: CampaignSave,
  player: number,
  tower: TowerVariant,
  now: string,
): CampaignSave {
  const offer = save.towerOffers[player];
  if (offer === null || offer === undefined || !offer.includes(tower)) return save;
  return {
    ...save,
    playedAt: now,
    carry: { ...save.carry, towers: save.carry.towers.map((t, i) => (i === player ? tower : t)) },
    towerOffers: save.towerOffers.map((o, i) => (i === player ? null : o)),
  };
}
