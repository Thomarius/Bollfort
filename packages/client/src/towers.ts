import {
  campaignSpecials,
  defaultCampaignConfig,
  defaultRuleset,
  offeredVariants,
  variantConfig,
  variantCost,
  variantKind,
  type HauntedVariant,
  type Ruleset,
  type SpecialKind,
  type Specials,
  type TowerVariant,
} from '@bollfort/config';
import { circleOffsets, specialRefusal, towerPrice, type MatchState } from '@bollfort/sim';

import { placeableCannons } from './controls.js';
import { t } from './i18n.js';
import { store, stored } from './storage.js';

/**
 * The special towers as people meet them (docs/SPECIAL_TOWERS.md): their names, what each
 * variant does, the choice a player last made, and the line the HUD shows in a cannon phase.
 * A loadout is a tower at a cost (`bertha3`); one list of every variant for now, a chooser
 * of tower and cost apart to come (the user's, 2026-10-16).
 */

const NAME_KEY = {
  bertha: 'tower.bertha',
  architect: 'tower.architect',
  rapid: 'tower.rapid',
  lightning: 'tower.lightning',
  biggest: 'tower.biggest',
  laser: 'tower.laser',
  frost: 'tower.frost',
  lullaby: 'tower.lullaby',
  subwoofer: 'tower.subwoofer',
  drone: 'tower.drone',
  fortified: 'tower.fortified',
  firering: 'tower.firering',
  haunted: 'tower.haunted',
} as const;

/** A tower's name, without its cost. */
export function towerName(kind: SpecialKind | null): string {
  return kind === null ? t('tower.none') : t(NAME_KEY[kind]);
}

/** A variant's name with its cost: "Big Bertha · 3 cannons"; or "No tower". */
export function variantName(variant: TowerVariant | null): string {
  if (variant === null) return towerName(null);
  return t('tower.option', {
    tower: towerName(variantKind(variant)),
    cost: towerCostText(variantCost(variant)),
  });
}

/**
 * One line on what a variant does, with its own numbers from the rules: the Architect's
 * reach, the Rapid Cannon's barrels, a Big Bertha's shell against a gun's, the Lightning
 * Tower's jumps and their reach, the Laser Tower's walls pierced.
 */
export function towerWhat(variant: TowerVariant, ruleset: Ruleset = defaultRuleset): string {
  const kind = variantKind(variant);
  const cost = variantCost(variant);
  const config = variantConfig(ruleset.specials, variant);
  switch (kind) {
    case 'bertha':
      // Her two costs differ by the shell's flight, which is her reload, so it is told
      // against a cannon's: as fast, faster or slower (the user's, 2026-10-16).
      return t(
        !('flightFactor' in config) || config.flightFactor === 1
          ? 'tower.berthaWhat'
          : config.flightFactor > 1
            ? 'tower.berthaSlowWhat'
            : 'tower.berthaFastWhat',
      );
    case 'architect':
      // Its reach is a circle from the footprint's centre; told as blocks across, a whole number.
      return t('tower.architectWhat', {
        n: 'repairRadius' in config ? Math.round(2 * config.repairRadius) : 0,
      });
    case 'rapid':
      return t('tower.rapidWhat', { n: cost });
    case 'lightning':
      return 'jumps' in config
        ? t('tower.lightningWhat', { n: config.jumps, r: config.jumpRadius })
        : '';
    case 'biggest':
      // Its crater told by the tiles it covers, as the rules count them (`circleOffsets`): both
      // costs are 5 across, so blocks across could not tell 13 tiles from 21 (the user's).
      return 'craterRadius' in config
        ? t('tower.biggestWhat', {
            n: circleOffsets(config.craterRadius).length,
            s: config.flightMs / 1000,
          })
        : '';
    case 'laser': {
      // A fraction of `pierce` is the chance of one wall more, told as such.
      if (!('pierce' in config)) return '';
      const whole = Math.floor(config.pierce);
      const chance = Math.round((config.pierce - whole) * 100);
      return chance === 0
        ? t('tower.laserWhat', { n: whole })
        : t('tower.laserChanceWhat', { n: whole, p: chance });
    }
    case 'frost':
      // The whole phase, overtime too, at 1; else the share of it, from its start.
      if (!('freezeShare' in config)) return '';
      if (config.freezeShare < 1) {
        return t('tower.frostShareWhat', { p: Math.round(config.freezeShare * 100) });
      }
      return t(config.throughOvertime ? 'tower.frostWhat' : 'tower.frostClockWhat');
    case 'lullaby':
      if (!('sleepMs' in config)) return '';
      {
        // A tower's lullabies, told by the dearer of the costs where it has none of its own.
        const lulls = config.towerLulls ?? 3;
        return config.sleepRadius === null
          ? t('tower.lullabyAnyWhat', { n: config.targets, s: config.sleepMs / 1000, t: lulls })
          : t('tower.lullabyWhat', {
              n: config.targets,
              s: config.sleepMs / 1000,
              r: config.sleepRadius,
              t: lulls,
            });
      }
    case 'subwoofer':
      // Its reload told against a cannon's where it differs, as Big Bertha's is.
      if (!('waveWidth' in config)) return '';
      return t(config.flightFactor > 1 ? 'tower.subwooferSlowWhat' : 'tower.subwooferWhat', {
        w: config.waveWidth,
      });
    case 'drone':
      // Its missiles are its barrels, one a cannon it cost, as the Rapid Cannon's; its reload told
      // against a cannon's where it is slower, as Big Bertha's is.
      if (!('radius' in config)) return '';
      return t(config.flightFactor > 1 ? 'tower.droneSlowWhat' : 'tower.droneWhat', {
        n: cost,
        r: config.radius,
      });
    case 'fortified':
      // The 3×3's two barrels are drawn as two guns (`render/fortified.ts`), and told so.
      if (!('fires' in config)) return '';
      return t((config.barrels ?? 1) > 1 ? 'tower.fortifiedTwoWhat' : 'tower.fortifiedWhat');
    case 'firering':
      // Its walls burnt told rounded up — cost 3's 5.5 as six, though a sixth burns half the time
      // — so the dearer variant is seen to be the stronger (the user's, 2026-12-11).
      if (!('burns' in config)) return '';
      return t('tower.fireringWhat', { r: config.radius, n: Math.ceil(config.burns) });
    case 'haunted':
      // The two variants chosen (SPECIAL_TOWERS §5 HT): a single shot and a line's strike, or a
      // line's shot and a cross's strike — told by the shot.
      if (!('shot' in config)) return '';
      return t(config.shot === 'line' ? 'tower.hauntedWideWhat' : 'tower.hauntedWhat');
  }
}

/** A tower's price as words: "3 cannons". */
export function towerCostText(cost: number): string {
  return t('tower.cost', { n: cost });
}

/** Where the menus remember whether the last table played special towers. */
const SPECIALS_KEY = 'bollfort.specials';

/**
 * Whether a new table plays special towers: as the host last set one, in the lobby or a
 * tournament's setup — never set, the rules' default (off, ARCHIVE 13zw).
 */
export function preferredSpecials(): boolean {
  const saved = stored(SPECIALS_KEY);
  return saved === null ? defaultRuleset.specials.enabled : saved === '1';
}

export function saveSpecials(on: boolean): void {
  store(SPECIALS_KEY, on ? '1' : '0');
}

/** Where the menu remembers the tower last chosen, as it does the name. */
const TOWER_KEY = 'bollfort.tower';

/** A tower drawn for a player who has not chosen one, the same for the whole visit. */
let drawn: TowerVariant | null = null;

/**
 * The tower the player chose last, or none if they chose none (back since 2026-10-25, the user's)
 * — or, never chosen, a tower drawn at random among every one the rules offer at either cost, as
 * a bot's is. Drawn once a visit and not saved, so it stays a surprise until the player chooses;
 * the same for one saved before towers came at two costs, a bare kind, which names no variant.
 */
export function preferredTower(): TowerVariant | null {
  const saved = stored(TOWER_KEY);
  if (saved === 'none') return null;
  const offered = offeredVariants(defaultRuleset.specials);
  if ((offered as readonly string[]).includes(saved ?? '')) return saved as TowerVariant;
  drawn ??= offered[Math.floor(Math.random() * offered.length)] as TowerVariant;
  return drawn;
}

export function saveTower(variant: TowerVariant | null): void {
  store(TOWER_KEY, variant ?? 'none');
}

/**
 * What the HUD says of the player's tower in a cannon phase, or null where it has nothing
 * to say: towers not played, none brought, or a castle still to choose. `placing` is whether
 * the right button has switched the ghost to the tower.
 */
export function towerLine(
  state: MatchState,
  playerId: number,
  placing: boolean,
  /** The right button's glyph's stand-in, with a pad in use (STEAM.md §8, C4). */
  turn?: string,
): string | null {
  const player = state.players[playerId];
  if (player === undefined || player.eliminated || player.special === null) return null;
  if (state.phase !== 'cannon_place' || player.startingCastleId === null) return null;
  // Nowhere left for a gun, so nothing to offer or refuse: the cursor shows none left.
  if (placeableCannons(state, playerId) === 0) return null;
  const tower = towerName(variantKind(player.special));
  // Its price now: a campaign's opening discount takes cannons off it (CAMPAIGN §10).
  const cost = towerCostText(towerPrice(state, player));
  switch (specialRefusal(state, player)) {
    case null:
      if (turn !== undefined)
        return placing
          ? t('hud.towerPlacingPad', { tower, turn })
          : t('hud.towerOfferPad', { tower, cost, turn });
      return placing ? t('hud.towerPlacing', { tower }) : t('hud.towerOffer', { tower, cost });
    case 'special_at_opening':
      return t('hud.towerOpening', { tower });
    case 'special_this_round':
      return t('hud.towerBought', { tower });
    case 'special_cap':
      return t('hud.towerCap', { tower });
    case 'special_too_dear':
      return t('hud.towerDear', { tower, cost });
    default:
      return null;
  }
}

/** A number of hits that may be a fraction by chance (the Laser's 2.5): "2" or "2–3". */
function chanceCount(n: number): string {
  return Number.isInteger(n) ? String(n) : `${Math.floor(n)}–${Math.ceil(n)}`;
}

/**
 * What a tower does against a campaign's fleet (docs/CAMPAIGN.md §10), for the Special tower
 * card's choice: the same towers, their work on ships and grunts in place of walls, each with its
 * own numbers from the rules.
 */
export function campaignTowerWhat(
  variant: TowerVariant,
  specials: Specials = campaignSpecials(
    defaultRuleset.specials,
    defaultCampaignConfig.upgrades.tower.variants,
  ),
): string {
  const config = variantConfig(specials, variant) as unknown as Record<string, number>;
  const kind = variantKind(variant);
  switch (kind) {
    case 'lightning':
      return t('campaign.towerWhat.lightning', {
        n: config['jumps'] ?? 0,
        r: config['jumpRadius'] ?? 0,
        p: Math.round(100 * (config['missChance'] ?? 0)),
      });
    case 'biggest':
      return t('campaign.towerWhat.biggest', {
        s: Math.round((config['flightMs'] ?? 0) / 1000),
        n: config['craterRadius'] ?? 0,
      });
    case 'laser':
      return t('campaign.towerWhat.laser', { n: chanceCount(config['pierce'] ?? 0) });
    case 'subwoofer':
      return t('campaign.towerWhat.subwoofer', { w: config['waveWidth'] ?? 0 });
    case 'drone':
      return t('campaign.towerWhat.drone', { n: variantCost(variant), r: config['radius'] ?? 0 });
    case 'architect':
      return t('campaign.towerWhat.architect', {
        n: Math.round(2 * (config['repairRadius'] ?? 0)),
      });
    case 'bertha': {
      const perTile = config['fleetHitsPerTile'] ?? 1;
      const centre = config['fleetCentreHits'] ?? perTile;
      // Her middle tile counting more (the cost-2 Bertha's, CAMPAIGN §10): every other tile one hit.
      return centre !== perTile && perTile === 1
        ? t('campaign.towerWhat.berthaCentre', { c: centre })
        : t('campaign.towerWhat.bertha', { n: perTile });
    }
    case 'fortified':
      return t('campaign.towerWhat.fortified');
    case 'firering':
      return t('campaign.towerWhat.firering', {
        r: config['radius'] ?? 0,
        h: config['fleetHitsPerTile'] ?? 1,
        n: chanceCount(config['burns'] ?? 0),
      });
    case 'haunted': {
      // Its ghost the same at both costs but for its hits; its shot a cannon's, or a line of three.
      const wide = (variantConfig(specials, variant) as HauntedVariant).shot === 'line';
      return t(wide ? 'campaign.towerWhat.hauntedWide' : 'campaign.towerWhat.haunted', {
        s: Math.round((config['fleetDelayMs'] ?? 5000) / 1000),
        n: config['fleetHits'] ?? 1,
        r: config['fleetRadius'] ?? 3,
      });
    }
    default:
      return towerWhat(variant, { ...defaultRuleset, specials });
  }
}
