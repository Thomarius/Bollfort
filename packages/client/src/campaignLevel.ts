import {
  CAMPAIGN_DIFFICULTIES,
  CAMPAIGN_LEVELS,
  TOWER_VARIANTS,
  UPGRADE_KINDS,
  defaultConfigBundle,
  type CampaignDifficulty,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import { campaignRuleset, newCarry } from '@bollfort/campaign';

import type { LookChoices } from './looks.js';
import { DEFAULT_SETTINGS, type Setup } from './session.js';

/**
 * One campaign level for one person, started from the address (`?campaign=1&level=N&difficulty=`,
 * docs/CAMPAIGN.md CA1): a new campaign's carry, the level asked for (1 to 6, the first by
 * default) and its difficulty (Normal by default; the reserved ones too, for trying them), and
 * `&upgrades=shotSpeed,firstHit` the person's upgrades and `&tower=laser2` their tower (CAMPAIGN §10).
 * The campaign's own screens and saves come with CA8.
 */
export function campaignLevelSetup(
  query: URLSearchParams,
  seed: number,
  name: string,
  styles: LookChoices,
): Setup {
  const asked = Number(query.get('level') ?? 1);
  const level = Number.isInteger(asked) && asked >= 1 && asked <= CAMPAIGN_LEVELS ? asked - 1 : 0;
  const named = query.get('difficulty') ?? 'normal';
  const difficulty: CampaignDifficulty = (CAMPAIGN_DIFFICULTIES as readonly string[]).includes(
    named,
  )
    ? (named as CampaignDifficulty)
    : 'normal';
  const { campaign, ruleset } = defaultConfigBundle;
  // `&tower=laser2`: the Special tower card taken, and that tower (CAMPAIGN §10).
  const towerAsked = query.get('tower') ?? '';
  const tower = (TOWER_VARIANTS as readonly string[]).includes(towerAsked)
    ? (towerAsked as TowerVariant)
    : null;
  return {
    seats: [null],
    seed,
    styles,
    name,
    settings: DEFAULT_SETTINGS,
    ruleset: campaignRuleset(campaign, ruleset, {
      difficulty,
      level,
      players: 1,
      seed,
      carry: {
        ...newCarry(campaign, difficulty, 1),
        upgrades: [
          [
            ...(query.get('upgrades') ?? '')
              .split(',')
              .filter(
                (u): u is UpgradeKind =>
                  u !== 'tower' && (UPGRADE_KINDS as readonly string[]).includes(u),
              ),
            ...(tower === null ? [] : (['tower'] as UpgradeKind[])),
          ],
        ],
        towers: [tower],
      },
    }),
  };
}
