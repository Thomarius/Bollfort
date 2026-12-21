import {
  CAMPAIGN_DIFFICULTIES,
  defaultArtConfig,
  isMinorUpgrade,
  type TextKey,
  type CampaignConfig,
  type CampaignDifficulty,
  type MapShape,
  type SpecialKind,
  type TowerVariant,
  type UpgradeKind,
  variantCost,
  variantKind,
} from '@bollfort/config';
import {
  choosing as choosingNow,
  continuesLeft,
  freeRetry,
  levelOrder,
  minorOffer,
  nextLevel,
  poolFor,
  teamTotal,
  won,
  type CampaignSave,
  type LevelRecord,
} from '@bollfort/campaign';

import type { CampaignSetup, Seat } from '@bollfort/protocol';

import { campaignGraphMarkup } from './campaignGraph.js';
import { CHECK, FACT_ICONS, MARKS, playersIcon, shipIcon, UPGRADE_ICONS } from './campaignIcons.js';
import { colourPickerMarkup, storedColour } from './colourChoice.js';
import { endingPageMarkup } from './endParts.js';
import { escape } from './html.js';
import { pausesChip, pausesSwitch } from './lobby.js';
import { chip, rankPips, tile } from './menuParts.js';
import { ICONS, withIcon } from './icons.js';
import { formatNumber, t } from './i18n.js';
import type { BoardCategory } from './campaignBoard.js';
import type { SavedCampaign } from './campaignSaves.js';
import { shapeSvg } from './shapes.js';
import { playedOn, playedWhen } from './tournamentText.js';
import { cannonSvg, towerSvg } from './towerIcons.js';
import { towerCostText, towerName } from './towers.js';

/**
 * The campaign's screens as markup (docs/CAMPAIGN.md §14.1): the campaign menu, a level's intro,
 * a cleared level's summary, a defeat and the victory — pure, so they are tested without a page.
 * In the menus' frame, as the tournament's screens are; their polish waits for the users' play.
 */

const DIFFICULTY_NAMES: Record<CampaignDifficulty, TextKey> = {
  easy: 'campaign.easy',
  normal: 'campaign.normal',
  veteran: 'campaign.veteran',
  legend: 'campaign.legend',
};

const SHAPE_NAMES: Record<MapShape, TextKey> = {
  coast: 'campaign.shapeCoast',
  corner: 'campaign.shapeCorner',
  strip: 'campaign.shapeStrip',
  island: 'campaign.shapeIsland',
  bay: 'campaign.shapeBay',
};

export function difficultyName(difficulty: CampaignDifficulty): string {
  return t(DIFFICULTY_NAMES[difficulty]);
}

export function shapeName(shape: MapShape): string {
  return t(SHAPE_NAMES[shape]);
}

/** The levels' numbers as the players count them: the place in the run, from 1. */
function stageLine(config: CampaignConfig, save: CampaignSave): string {
  return t('campaign.levelOf', {
    level: Math.min(save.stage + 1, levelOrder(config, save).length),
    levels: levelOrder(config, save).length,
  });
}

/** The team's continues left (CAMPAIGN §9). */
function standing(config: CampaignConfig, save: CampaignSave): string {
  const left = continuesLeft(config, save);
  return left === null ? t('campaign.continuesAny') : t('campaign.continuesLeft', { n: left });
}

const UPGRADE_NAMES: Record<UpgradeKind, TextKey> = {
  shotSpeed: 'campaign.upgradeShotSpeed',
  firstHit: 'campaign.upgradeFirstHit',
  openingCannons: 'campaign.upgradeOpeningCannons',
  tower: 'campaign.upgradeTower',
  seaMines: 'campaign.upgradeSeaMines',
  icebreaker: 'campaign.upgradeIcebreaker',
  weakHull: 'campaign.upgradeWeakHull',
  fewerGrunts: 'campaign.upgradeFewerGrunts',
  sturdyMasonry: 'campaign.upgradeSturdyMasonry',
  steadyPowder: 'campaign.upgradeSteadyPowder',
  lookouts: 'campaign.upgradeLookouts',
  spareGun: 'campaign.upgradeSpareGun',
  chisel: 'campaign.upgradeChisel',
};

const UPGRADE_HINTS: Record<UpgradeKind, TextKey> = {
  shotSpeed: 'campaign.upgradeShotSpeedHint',
  firstHit: 'campaign.upgradeFirstHitHint',
  openingCannons: 'campaign.upgradeOpeningCannonsHint',
  tower: 'campaign.upgradeTowerHint',
  seaMines: 'campaign.upgradeSeaMinesHint',
  icebreaker: 'campaign.upgradeIcebreakerHint',
  weakHull: 'campaign.upgradeWeakHullHint',
  fewerGrunts: 'campaign.upgradeFewerGruntsHint',
  sturdyMasonry: 'campaign.upgradeSturdyMasonryHint',
  steadyPowder: 'campaign.upgradeSteadyPowderHint',
  lookouts: 'campaign.upgradeLookoutsHint',
  spareGun: 'campaign.upgradeSpareGunHint',
  chisel: 'campaign.upgradeChiselHint',
};

export function upgradeName(kind: UpgradeKind): string {
  return t(UPGRADE_NAMES[kind]);
}

/** What an upgrade does, with its numbers from the config (CAMPAIGN §10). */
export function upgradeHint(config: CampaignConfig, kind: UpgradeKind): string {
  const u = config.upgrades;
  // A minor upgrade's hint tells what one copy gives (CAMPAIGN §10.2).
  if (isMinorUpgrade(kind)) {
    const n = kind === 'steadyPowder' ? Math.round(u.minor.steadyPowder * 100) : u.minor[kind];
    return t(UPGRADE_HINTS[kind], { n });
  }
  return t(UPGRADE_HINTS[kind], {
    n:
      kind === 'shotSpeed'
        ? Math.round((u.shotSpeed - 1) * 100)
        : kind === 'firstHit'
          ? u.firstHitExtra + 1
          : u.openingCannons,
    m: u.roundCannons,
  });
}

/** A screen's head: its title, and under it a row of pills. */
function headMarkup(title: string, chips: readonly string[]): string {
  return `<header class="campaign-head"><h1>${escape(title)}</h1><div class="chips">${chips.join('')}</div></header>`;
}

/** The campaign where it stands, as pills: the map's shape, the difficulty, continues, score. */
function standingChips(
  config: CampaignConfig,
  save: CampaignSave,
  shape: MapShape | null,
): string[] {
  return [
    ...(shape === null ? [] : [chip(MARKS.map, shapeName(shape))]),
    chip(rank(save.difficulty), difficultyName(save.difficulty)),
    chip(MARKS.continues, standing(config, save)),
    chip(MARKS.points, t('campaign.score', { n: teamTotal(save) })),
  ];
}

/** A player's upgrades as pills, each its icon — the tower's own emblem — or nothing before one. */
function upgradesLine(save: CampaignSave, player: number): string {
  const taken = save.carry.upgrades[player] ?? [];
  const tower = save.carry.towers[player] ?? null;
  if (taken.length === 0) return '';
  // A minor upgrade taken more than once is one pill with its count (CAMPAIGN §10.2).
  const kinds = [...new Set(taken)];
  const copies = (kind: UpgradeKind): number => taken.filter((k) => k === kind).length;
  const named = (kind: UpgradeKind): string =>
    copies(kind) > 1
      ? t('campaign.upgradeCount', { name: upgradeName(kind), n: copies(kind) })
      : upgradeName(kind);
  const pills = kinds.map((kind) =>
    kind === 'tower' && tower !== null
      ? chip(
          towerSvg(variantKind(tower), 'currentColor'),
          t('campaign.towerTaken', {
            tower: towerName(variantKind(tower)),
            cost: towerCostText(variantCost(tower)),
          }),
          ' upgrade',
        )
      : chip(UPGRADE_ICONS[kind], named(kind), ' upgrade'),
  );
  return `<div class="chips campaign-upgrades"><span class="chips-label">${escape(t('campaign.yourUpgrades'))}</span>${pills.join('')}</div>`;
}

/** Each tower's card line: a few words on what it does to the fleet, the "?" telling the rest. */
const TOWER_SHORT: Partial<Record<SpecialKind, TextKey>> = {
  bertha: 'campaign.towerShort.bertha',
  architect: 'campaign.towerShort.architect',
  lightning: 'campaign.towerShort.lightning',
  biggest: 'campaign.towerShort.biggest',
  laser: 'campaign.towerShort.laser',
  subwoofer: 'campaign.towerShort.subwoofer',
  drone: 'campaign.towerShort.drone',
  fortified: 'campaign.towerShort.fortified',
  firering: 'campaign.towerShort.firering',
  haunted: 'campaign.towerShort.haunted',
};

/** A tower's line on its card, or nothing for one the campaign does not offer. */
export function towerShort(variant: TowerVariant): string {
  const key = TOWER_SHORT[variantKind(variant)];
  return key === undefined ? '' : t(key);
}

/**
 * A row of choice cards (the menus' polish, 2026-11-30): as many equal columns as cards, every
 * card the row's height, so none grows with its words or its choosing.
 */
function cardRow(cards: readonly string[], extra = ''): string {
  return `<div class="choice-cards${extra}" style="--cards:${cards.length}">${cards.join('')}</div>`;
}

/**
 * The towers offered after the Special tower card, as cards: the emblem, the name, the cost and a
 * line on what it does; the "?" in the corner opens the tower menu's preview and the whole of it
 * (`towerInfo.ts`).
 */
function towerCards(offer: readonly TowerVariant[]): string {
  return cardRow(
    offer.map((variant) => {
      const kind = variantKind(variant);
      const name = towerName(kind);
      const about = escape(t('campaign.towerAbout', { tower: name }));
      return (
        `<div class="choice-card-wrap">` +
        `<button type="button" class="choice-card tower-choice" data-tower="${variant}">` +
        `<span class="card-icon">${towerSvg(kind, 'currentColor')}</span>` +
        `<b>${escape(name)}</b>` +
        `<span class="card-cost">${cannonSvg('currentColor')}${escape(towerCostText(variantCost(variant)))}</span>` +
        `<small>${escape(towerShort(variant))}</small></button>` +
        `<button type="button" class="card-info" data-info="${variant}" aria-label="${about}" data-tip="${about}">${ICONS.help}</button>` +
        `</div>`
      );
    }),
    ' tower-cards',
  );
}

/** A player's offer as cards, each its icon, the upgrade's name and a line on what it does. */
function offerCards(config: CampaignConfig, offer: readonly UpgradeKind[]): string {
  return cardRow(
    offer.map(
      (kind) =>
        `<button type="button" class="choice-card upgrade" data-upgrade="${kind}">` +
        `<span class="card-icon">${UPGRADE_ICONS[kind]}</span>` +
        `<b>${escape(upgradeName(kind))}</b><small>${escape(upgradeHint(config, kind))}</small></button>`,
    ),
  );
}

/**
 * A player's choice of upgrade after a level cleared (CAMPAIGN §10): two cards, or the one left;
 * the upgrades they already have under it. A co-op room shows it alike, centred over its screen
 * (the user's, 2026-12-05: it had taken the map's place in the room), its way out the room's
 * Leave rather than the campaign's menu.
 */
export function upgradeMarkup(
  config: CampaignConfig,
  save: CampaignSave,
  player: number,
  inRoom = false,
): string {
  const offer = save.offers[player] ?? null;
  const towers = save.towerOffers[player] ?? null;
  const minor = offer !== null && minorOffer(offer);
  const title =
    towers !== null
      ? 'campaign.towerTitle'
      : minor
        ? 'campaign.minorTitle'
        : offer !== null && offer.length === 1
          ? 'campaign.upgradeOne'
          : 'campaign.upgradeTitle';
  const cards =
    towers !== null ? towerCards(towers) : offer === null ? '' : offerCards(config, offer);
  const note =
    towers !== null
      ? t('campaign.towerNote', { n: config.upgrades.tower.discount })
      : minor
        ? t('campaign.minorNote')
        : t('campaign.upgradeNote');
  return `
    <div class="menu campaign-upgrade">
      <h1>${t(title)}</h1>
      <p class="note">${escape(note)}</p>
      ${cards}
      ${upgradesLine(save, player)}
      ${
        inRoom
          ? `<button id="leave" class="quiet" data-back>${withIcon('back', t('lobby.leave'))}</button>`
          : `<button id="back" class="quiet" data-back>${withIcon('back', t('campaign.menu'))}</button>`
      }
    </div>`;
}

/**
 * One running campaign in the Continue list: who plays it, alone or how many together, where it
 * stands and when it was last played, and its buttons; `confirming` asks before a delete.
 */
function savedRow(config: CampaignConfig, entry: SavedCampaign, confirming: boolean): string {
  const id = escape(entry.id);
  const remove = confirming
    ? `<button class="confirm-delete" data-id="${id}">${t('campaign.confirmDelete')}</button>` +
      `<button class="cancel-delete quiet" data-id="${id}">${t('campaign.cancel')}</button>`
    : `<button class="delete quiet" data-id="${id}">${t('campaign.delete')}</button>`;
  if (entry.kind !== 'ok') {
    const why = entry.kind === 'version' ? t('tournament.older') : t('tournament.damaged');
    return `<li class="saved unreadable"><div class="saved-text"><b>${t('campaign.title')}</b><small>${escape(why)}</small></div><div class="saved-buttons">${remove}</div></li>`;
  }
  const { save } = entry;
  const line = t('campaign.savedLine', {
    difficulty: difficultyName(save.difficulty),
    where: stageLine(config, save),
    score: teamTotal(save),
  });
  const when = t('tournament.lastPlayed', { date: playedWhen(save.playedAt) });
  const count = save.players.length;
  const who = count === 1 ? t('campaign.tab1') : t('campaign.coopLine', { n: count });
  const resume = confirming
    ? ''
    : `<button class="resume" data-id="${id}">${withIcon('resume', t('campaign.resume'))}</button>`;
  return (
    `<li class="saved"><span class="saved-icon" data-tip="${escape(who)}">${playersIcon(count)}</span>` +
    `<div class="saved-text"><b>${escape(save.players.map((p) => p.name).join(', '))}</b>` +
    `<small>${escape(line)}</small><small>${escape(when)}</small></div>` +
    `<div class="saved-buttons">${resume}${remove}</div></li>`
  );
}

/** A difficulty's facts from its config: continues, upgrades, points, and where it starts. */
function difficultyFacts(config: CampaignConfig, d: CampaignDifficulty): string {
  const rules = config.difficulties[d];
  const continues =
    rules.continues === null
      ? t('campaign.factContinuesAny')
      : rules.continues === 0
        ? t('campaign.factContinuesNone')
        : t('campaign.factContinues', { n: rules.continues });
  const first = (rules.levelOrder[0] ?? 0) + 1;
  const start =
    rules.startBonus > 0
      ? t('campaign.factStartBonus', { n: first, p: rules.startBonus })
      : t('campaign.factStart', { n: first });
  const facts: [keyof typeof FACT_ICONS, string][] = [
    ['continues', continues],
    ['upgrades', t('campaign.factUpgrades', { n: rules.upgradesAfter.length })],
    ['points', t('campaign.factPoints', { m: rules.scoreMultiplier })],
    ['start', start],
  ];
  return facts
    .map(
      ([icon, text]) => `<span class="fact">${FACT_ICONS[icon]}<span>${escape(text)}</span></span>`,
    )
    .join('');
}

/** A difficulty's rank, one to four pips: how hard it is at a glance. */
function rank(d: CampaignDifficulty): string {
  return rankPips(CAMPAIGN_DIFFICULTIES.indexOf(d), CAMPAIGN_DIFFICULTIES.length);
}

/**
 * A new campaign, by its difficulty and its players (the user's, 2026-12-02: reached from the main
 * menu's New campaign, as a tournament is; the running ones are under Resume campaign and the
 * finished on the leaderboards). The colour is chosen where a level is set, solo or co-op alike
 * (the user's, 2026-11-30).
 */
export function campaignMenuMarkup(
  config: CampaignConfig,
  chosen: CampaignDifficulty,
  notice: string | null,
  /** People to play it: one alone, two or three in a co-op room (CAMPAIGN §13). */
  players = 1,
  /** Whether the training is still to be played to its end, its button marked until then. */
  trainingFresh = false,
): string {
  const offered = CAMPAIGN_DIFFICULTIES.filter((d) => config.difficulties[d].offered);
  const difficulties = offered
    .map((d) =>
      tile(
        'difficulty',
        `data-difficulty="${d}"`,
        d === chosen,
        `<span class="tile-head"><b>${escape(difficultyName(d))}</b>${rank(d)}</span>` +
          `<span class="facts">${difficultyFacts(config, d)}</span>`,
      ),
    )
    .join('');
  const seats = [1, 2, 3]
    .map((n) =>
      tile(
        'players',
        `data-players="${n}"`,
        n === players,
        `<span class="tile-icon">${playersIcon(n)}</span>` +
          `<b>${escape(n === 1 ? t('campaign.solo') : t('campaign.coop'))}</b>` +
          `<small>${escape(n === 1 ? t('campaign.soloLine') : t('campaign.coopLine', { n }))}</small>`,
      ),
    )
    .join('');
  return `
    <div class="menu campaign-menu tournament-resume">
      <h1>${t('campaign.new')}</h1>
      ${notice === null ? '' : `<p class="note warn">${escape(notice)}</p>`}
      <span class="tile-label">${escape(t('campaign.difficulty'))}</span>
      <div class="tiles campaign-difficulties" style="--tiles:${offered.length}">${difficulties}</div>
      <span class="tile-label">${escape(t('campaign.players'))}</span>
      <div class="tiles campaign-players" style="--tiles:3">${seats}</div>
      <button id="start-campaign" class="primary">${withIcon('play', t('campaign.start'))}</button>
      <div class="split">
        <button id="campaign-training" class="quiet${trainingFresh ? ' fresh' : ''}">${withIcon('flag', t('campaign.training'))}</button>
        <button id="campaign-how" class="quiet">${withIcon('help', t('menu.howToPlay'))}</button>
      </div>
      <button id="back" class="quiet" data-back>${withIcon('back', t('campaign.back'))}</button>
    </div>`;
}

/** Which running campaigns the Continue list shows: all, or those of one number of players. */
export type PlayersFilter = 'all' | 1 | 2 | 3;

/** A row of segmented tabs, the open one marked, as the lobby's and How to play's are. */
function tabRow(
  name: string,
  label: string,
  tabs: readonly { value: string; text: string; on: boolean }[],
): string {
  return (
    `<div class="campaign-tabs" role="tablist" aria-label="${escape(label)}">` +
    tabs
      .map(
        (tab) =>
          `<button class="tab${tab.on ? ' on' : ''}" role="tab" data-${name}="${tab.value}" aria-selected="${tab.on}">${escape(tab.text)}</button>`,
      )
      .join('') +
    `</div>`
  );
}

/** A number of players as a tab: alone, two, three. */
function playersTab(n: number): string {
  return t(n === 1 ? 'campaign.tab1' : n === 2 ? 'campaign.tab2' : 'campaign.tab3');
}

/**
 * The running campaigns, the one played last first, to go on with (the user's, 2026-12-02, as a
 * tournament's are): filtered by how many play each, the filter shown only where they differ —
 * a co-op campaign goes on only with its teammates, so that is how one is looked for.
 */
export function campaignResumeMarkup(
  config: CampaignConfig,
  running: readonly SavedCampaign[],
  filter: PlayersFilter,
  confirming: string | null,
  notice: string | null,
): string {
  const count = (e: SavedCampaign): number | null =>
    e.kind === 'ok' ? e.save.players.length : null;
  const kinds = [1, 2, 3].filter((n) => running.some((e) => count(e) === n));
  // A filter left on a kind no longer saved (its last one deleted) shows them all again.
  const shown: PlayersFilter = filter !== 'all' && !kinds.includes(filter) ? 'all' : filter;
  const tabs =
    kinds.length > 1
      ? tabRow('filter', t('campaign.players'), [
          { value: 'all', text: t('campaign.tabAll'), on: shown === 'all' },
          ...kinds.map((n) => ({ value: String(n), text: playersTab(n), on: shown === n })),
        ])
      : '';
  const listed = running.filter((e) => shown === 'all' || count(e) === shown);
  const list =
    running.length === 0
      ? `<p class="note">${t('campaign.noneRunning')}</p>` +
        `<button id="create" class="primary">${withIcon('ship', t('campaign.new'))}</button>`
      : `<ul class="saved-list">${listed.map((e) => savedRow(config, e, e.id === confirming)).join('')}</ul>`;
  return `
    <div class="menu campaign-resume tournament-resume">
      <h1>${t('campaign.resumeTitle')}</h1>
      ${notice === null ? '' : `<p class="note warn">${escape(notice)}</p>`}
      ${tabs}
      ${list}
      <button id="back" class="quiet" data-back>${withIcon('back', t('campaign.back'))}</button>
    </div>`;
}

/** A place on a board: its number, the first three in a medal's colours. */
function placeMark(place: number): string {
  const medal = place <= 3 ? ` medal-${place}` : '';
  return `<span class="place${medal}">${place}</span>`;
}

/**
 * The leaderboards (the user's, 2026-12-02): a tab for each difficulty and for each number of
 * players, the board of the two open — always all its places, the empty ones dimmed, so the window
 * keeps its size from tab to tab. Each campaign on it opens on its end.
 */
export function campaignBoardMarkup(
  config: CampaignConfig,
  board: readonly CampaignSave[],
  category: BoardCategory,
  size: number,
): string {
  const offered = CAMPAIGN_DIFFICULTIES.filter((d) => config.difficulties[d].offered);
  const difficulties = tabRow(
    'difficulty',
    t('campaign.difficulty'),
    offered.map((d) => ({ value: d, text: difficultyName(d), on: d === category.difficulty })),
  );
  const players = tabRow(
    'players',
    t('campaign.players'),
    [1, 2, 3].map((n) => ({ value: String(n), text: playersTab(n), on: n === category.players })),
  );
  const rows = Array.from({ length: size }, (_, k) => {
    const save = board[k];
    if (save === undefined) {
      // The board's first empty place says why it is empty; the rest are only its places.
      const note = board.length === 0 && k === 0 ? escape(t('campaign.boardEmpty')) : '';
      return `<tr class="empty"><td>${placeMark(k + 1)}</td><td colspan="5">${note}</td></tr>`;
    }
    const result = won(config, save)
      ? `<span class="result won">${CHECK}${escape(t('campaign.boardWon'))}</span>`
      : `<span class="result lost">${escape(t('campaign.boardLost', { n: save.stage + 1 }))}</span>`;
    const names = save.players.map((p) => p.name).join(', ');
    return (
      `<tr><td>${placeMark(k + 1)}</td>` +
      `<td class="names" title="${escape(names)}">${escape(names)}</td>` +
      `<td>${result}</td>` +
      `<td class="points">${escape(formatNumber(teamTotal(save)))}</td>` +
      `<td class="date">${escape(playedOn(save.playedAt))}</td>` +
      `<td><button class="view quiet" data-id="${escape(save.id)}" aria-label="${escape(t('campaign.view'))}" data-tip="${escape(t('campaign.view'))}">${ICONS.eye}</button></td></tr>`
    );
  }).join('');
  return `
    <div class="menu campaign-board">
      <h1>${withIcon('podium', t('campaign.board'))}</h1>
      <p class="note">${escape(t('campaign.boardNote', { n: size }))}</p>
      ${difficulties}
      ${players}
      <table class="board">
        <thead><tr><th>${t('campaign.colPlace')}</th><th>${t('campaign.players')}</th><th>${t('campaign.colResult')}</th><th class="points">${t('hud.colPoints')}</th><th class="date">${t('campaign.colDate')}</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <button id="back" class="quiet" data-back>${withIcon('back', t('campaign.back'))}</button>
    </div>`;
}

/** The fleet a level is expected to send, kind by kind, each on a ship under its kind's sail. */
function fleetLine(config: CampaignConfig, save: CampaignSave, sails: readonly string[]): string {
  const level = nextLevel(config, save);
  const pool = poolFor(config, save.difficulty, level, save.players.length);
  const names: TextKey[] = ['campaign.raiders', 'campaign.transports', 'campaign.frostships'];
  const kinds = pool
    .map((n, k) =>
      n === 0
        ? ''
        : `<li>${shipIcon(sails[k] ?? '#fff')}<span>${escape(t(names[k] as TextKey))}</span><b>× ${n}</b></li>`,
    )
    .join('');
  const every = config.difficulties[save.difficulty].frostshipEvery[level];
  const extra =
    every === null || every === undefined
      ? ''
      : `<li class="note">${escape(t('campaign.frostEvery', { n: every }))}</li>`;
  // From this level ships take a hit more (CAMPAIGN §5.1): said where the fleet is shown (the
  // user's, 2026-11-25), a row of its own under a shield as each kind of ship has, since a note
  // under them went unseen (co-op session, 2026-12-05).
  const tougher =
    level >= config.fleet.toughFromLevel && config.fleet.extraHits > 0
      ? `<li class="reinforced" data-tip="${escape(t('campaign.tougherTip'))}">${MARKS.reinforced}<span>${escape(t('campaign.tougher'))}</span><b>${escape(t('campaign.tougherHits', { n: config.fleet.extraHits }))}</b></li>`
      : '';
  return `<ul class="campaign-fleet">${kinds}${extra}${tougher}</ul>`;
}

/** A level's title: its place in the run, or the final battle. */
function levelTitle(config: CampaignConfig, save: CampaignSave): string {
  const final = save.stage === levelOrder(config, save).length - 1;
  return final ? t('campaign.finalTitle') : stageLine(config, save);
}

/** The next level's map, in its frame. */
const MAP_STAGE = `<div class="campaign-stage"><canvas id="campaign-map" class="campaign-map"></canvas></div>`;

/**
 * A level's intro (the screens' polish, 2026-11-30): its title over pills of where the campaign
 * stands, the campaign's path, the upgrades, then the map beside the fleet and the person's seat,
 * and the way in — laid out to fit a Steam Deck's 1280 × 800 without scrolling.
 */
export function introMarkup(
  config: CampaignConfig,
  save: CampaignSave,
  shape: MapShape,
  sails: readonly string[],
  notice: string | null,
  /** The person's colour (protocol 45), chosen here as a co-op seat's is in its room. */
  colour = storedColour(),
): string {
  return `
    <div class="menu campaign-intro">
      ${headMarkup(levelTitle(config, save), standingChips(config, save, shape))}
      ${notice === null ? '' : `<p class="note warn">${escape(notice)}</p>`}
      ${campaignGraphMarkup(config, save, [colour])}
      ${upgradesLine(save, 0)}
      <div class="campaign-body">
        ${MAP_STAGE}
        <div class="campaign-side">
          <h2>${t('campaign.fleet')}</h2>
          ${fleetLine(config, save, sails)}
          ${soloSeat(save, colour)}
        </div>
      </div>
      <div class="campaign-go">
        <button id="back" class="quiet" data-back>${withIcon('back', t('campaign.menu'))}</button>
        <button id="play-level" class="primary">${withIcon('play', t('campaign.play'))}</button>
      </div>
    </div>`;
}

/** A seat's swatch: its colour's shape, in its colour. */
function seatSwatch(colour: number): string {
  return shapeSvg(
    defaultArtConfig.playerShapes[colour % defaultArtConfig.playerShapes.length]!,
    defaultArtConfig.players[colour % defaultArtConfig.players.length]!.base,
  );
}

/**
 * A solo level's seat, as a co-op room's: the person by their colour and name, and its picker;
 * `soloSeatInner` alone redrawn as the colour changes, the level's map left as it is.
 */
function soloSeat(save: CampaignSave, colour: number): string {
  return `<div class="campaign-you">${soloSeatInner(save, colour)}</div>`;
}

export function soloSeatInner(save: CampaignSave, colour: number): string {
  const name = save.players[0]?.name ?? '';
  return (
    `<h2>${t('campaign.you')}</h2>` +
    `<ul class="campaign-seats"><li class="seat ready"><b>${seatSwatch(colour)}${escape(name)}</b></li></ul>` +
    colourPickerMarkup(colour)
  );
}

/** The level just cleared, as a banner over the next one's intro: its points, ships and soldiers. */
function clearedBanner(record: LevelRecord, n: number): string {
  const points = record.points.reduce((a, b) => a + b, 0);
  const ships = record.sunk.reduce((a, b) => a + b, 0);
  return (
    `<div class="campaign-cleared"><span class="cleared-mark">${CHECK}</span><b>${escape(t('campaign.cleared', { n }))}</b>` +
    `<div class="chips">${chip(MARKS.points, t('campaign.points', { n: points }))}` +
    `${chip(shipIcon('#f4f1e8'), t('campaign.shipsSunk', { n: ships }))}` +
    `${chip(MARKS.soldier, t('campaign.grunts', { n: record.grunts }))}</div></div>`
  );
}

/**
 * A level just over, for its end screen (docs/CAMPAIGN.md CA12): the headline, and a line on what
 * it means for the campaign — the score, the continues left, the free try or the campaign's end.
 * `before` is the campaign as the level began, `after` with its result recorded.
 */
export function levelEndText(
  config: CampaignConfig,
  before: CampaignSave,
  after: CampaignSave,
  cleared: boolean,
): { headline: string; line: string } {
  const n = before.stage + 1;
  const headline = cleared ? t('campaign.cleared', { n }) : t('campaign.lost', { n });
  const line = after.finished
    ? won(config, after)
      ? t('campaign.victory')
      : t('campaign.over')
    : cleared
      ? t('campaign.score', { n: teamTotal(after) })
      : freeRetry(after)
        ? t('campaign.freeRetry')
        : standing(config, after);
  return { headline, line };
}

/**
 * The music under a campaign's pages: the victory's or the defeat's once it is over, as a
 * tournament's end plays them (the user's, 2026-12-11); the menus' before.
 */
export function campaignMusic(
  config: CampaignConfig,
  save: CampaignSave | null,
): 'music_victory' | 'music_defeat' | 'music_menu' {
  if (save?.finished !== true) return 'music_menu';
  return won(config, save) ? 'music_victory' : 'music_defeat';
}

/**
 * Where the end screen's main button leads once a level is over: the next level; the level again,
 * free or for a continue; or, the campaign over or won, its end.
 */
export function levelEndButton(after: CampaignSave): TextKey {
  if (after.finished) return 'campaign.campaignEnd';
  if (after.defeated) return freeRetry(after) ? 'campaign.tryAgain' : 'campaign.continueLevel';
  return 'campaign.next';
}

/**
 * A finished campaign's leaderboard, as its end shows it: `place` where it stands on its board,
 * from 1, or null where it did not place, or absent where not to say; `opened` when the end was
 * opened from the board, which its Back then returns to.
 */
export interface EndingBoard {
  place?: number | null;
  size?: number;
  opened?: boolean;
}

/** Where the campaign placed, as a pill, once it is finished. */
function placeChip(board: EndingBoard): string[] {
  if (board.place === undefined || board.opened === true) return [];
  return [
    chip(
      ICONS.podium,
      board.place === null
        ? t('campaign.notPlaced', { n: board.size ?? 10 })
        : t('campaign.place', { n: board.place }),
    ),
  ];
}

/** A finished campaign's buttons: back to the menu and on to its board, or back to the board. */
function endingButtons(board: EndingBoard): string {
  if (board.opened === true) {
    return `<button id="back" class="primary" data-back>${withIcon('back', t('campaign.toBoard'))}</button>`;
  }
  return (
    `<button id="back" class="quiet" data-back>${withIcon('back', t('campaign.menu'))}</button>` +
    `<button id="to-board" class="primary">${withIcon('podium', t('campaign.board'))}</button>`
  );
}

/** The levels cleared of the run, as a pill. */
function clearedChip(config: CampaignConfig, save: CampaignSave): string {
  const cleared = save.history.filter((h) => h.result === 'cleared').length;
  return chip(
    CHECK,
    t('campaign.levelsCleared', { n: cleared, of: levelOrder(config, save).length }),
  );
}

/**
 * A level lost (CAMPAIGN §9): played again from its start — free when lost in its first round,
 * else for a continue — or, with no continue left, the campaign's end, its total and each level
 * cleared on its path.
 */
export function defeatMarkup(
  config: CampaignConfig,
  save: CampaignSave,
  host = true,
  board: EndingBoard = {},
): string {
  const free = freeRetry(save);
  // Lost by being left rather than to the fleet (CAMPAIGN §9), which the lead says.
  const left = save.history.at(-1)?.left === true;
  const label = free ? t('campaign.tryAgain') : t('campaign.continueLevel');
  const back = (primary: boolean): string =>
    `<button id="back" class="${primary ? 'primary' : 'quiet'}" data-back>${withIcon('back', t('campaign.menu'))}</button>`;
  // In a co-op room the choice is the host's, whose save it is; the others wait for it.
  const buttons = save.finished
    ? endingButtons(board)
    : host
      ? `${back(false)}<button id="retry-level" class="primary">${withIcon('resume', label)}</button>`
      : `${back(false)}<p class="note">${t('campaign.waitHost')}</p>`;
  const chips = save.finished
    ? [
        chip(rank(save.difficulty), difficultyName(save.difficulty)),
        chip(MARKS.points, t('campaign.total', { n: teamTotal(save) })),
        clearedChip(config, save),
        ...placeChip(board),
      ]
    : [
        chip(rank(save.difficulty), difficultyName(save.difficulty)),
        chip(MARKS.points, t('campaign.score', { n: teamTotal(save) })),
        chip(MARKS.continues, free ? t('campaign.freeRetryShort') : standing(config, save)),
      ];
  // A campaign's end or a level lost, in the layout every run's end shares (`endParts.ts`).
  return endingPageMarkup({
    classes: `campaign-ending campaign-defeat lost${save.finished ? ' over' : ''}`,
    emblem: MARKS.broken,
    title: t('campaign.lost', { n: save.stage + 1 }),
    lead: save.finished
      ? t('campaign.over')
      : left
        ? t(free ? 'campaign.leftFree' : 'campaign.leftLead')
        : free
          ? t('campaign.freeRetry')
          : t('campaign.lostLead'),
    body: `<div class="chips">${chips.join('')}</div>`,
    path: campaignGraphMarkup(config, save),
    buttons,
  });
}

/** The campaign won: the trophy, its total large, what the run took, and each level on its path. */
export function victoryMarkup(
  config: CampaignConfig,
  save: CampaignSave,
  board: EndingBoard = {},
): string {
  const used = save.carry.continuesUsed;
  const total = teamTotal(save);
  return endingPageMarkup({
    classes: 'campaign-ending campaign-victory won',
    emblem: MARKS.trophy,
    title: t('campaign.victory'),
    lead: t('campaign.victoryLead'),
    extra: `<p class="ending-total" data-count="${total}"><b>${escape(formatNumber(total))}</b><small>${escape(t('hud.colPoints'))}</small></p>`,
    body: `<div class="chips">${[
      chip(rank(save.difficulty), difficultyName(save.difficulty)),
      clearedChip(config, save),
      chip(
        MARKS.continues,
        used === 0 ? t('campaign.noContinueUsed') : t('campaign.continuesUsed', { n: used }),
      ),
      chip(MARKS.rounds, t('campaign.roundsPlayed', { n: save.carry.roundsPlayed })),
      ...placeChip(board),
    ].join('')}</div>`,
    path: campaignGraphMarkup(config, save),
    buttons: endingButtons(board),
    celebrate: true,
  });
}

/** A co-op campaign's room as one page sees it (CAMPAIGN §13). */
export interface CampaignRoomView {
  /** The host's campaign as the room last passed it on, or null before it has. */
  save: CampaignSave | null;
  /** The level the room is set for, or null: none sent yet, or the campaign at a defeat or over. */
  level: CampaignSetup | null;
  /** The level's map's shape, from its rules. */
  shape: MapShape | null;
  seats: readonly Seat[];
  playerCount: number;
  hostId: number;
  humanPlayer: number;
  /** The room's code, to be given to the others. */
  code: string;
  /** The server's address on the internet with the code, while its port is open there. */
  invite: string | null;
  /** The level before was just cleared here: its record shown over the next one's intro. */
  justCleared: boolean;
  /** A finished campaign's place on its board, as this page has it saved. */
  board?: EndingBoard;
  /** The room's pause switch (protocol 56): the host's to set, a pill for the others. */
  pauses?: boolean;
}

/** The room's pause switch, as the lobby has it: the host's switch, or a pill for the others. */
function roomPauses(view: CampaignRoomView, host: boolean): string {
  if (view.pauses === undefined) return '';
  return host
    ? `<div class="settings campaign-pauses">${pausesSwitch(view.pauses)}</div>`
    : `<div class="chips campaign-pauses">${pausesChip(view.pauses)}</div>`;
}

/** The seats of a co-op room: who sits where, who is ready, and the seats still free. */
function seatsMarkup(view: CampaignRoomView): string {
  const rows = Array.from({ length: view.playerCount }, (_, seat) => {
    const person = view.seats.find((s) => s.playerId === seat);
    if (person === undefined) {
      return `<li class="seat empty"><b>${escape(t('campaign.seatFree'))}</b></li>`;
    }
    const place = roomPlayer({ seats: view.seats, humanPlayer: person.playerId });
    const tags = [
      ...(person.playerId === view.humanPlayer ? [t('lobby.tagYou')] : []),
      ...(person.playerId === view.hostId ? [t('lobby.tagHost')] : []),
      ...(view.save !== null && choosingNow(view.save, place) ? [t('campaign.tagChoosing')] : []),
      ...(!person.connected
        ? [t('lobby.tagAway')]
        : person.playerId === view.hostId
          ? []
          : [t(person.ready ? 'lobby.tagReady' : 'lobby.tagNotReady')]),
    ];
    const swatch = seatSwatch(person.colour ?? seat);
    // A teammate away keeps their seat to come back to (co-op session, 2026-12-05); the host may
    // free it, for someone else to take.
    const free =
      view.humanPlayer === view.hostId && !person.connected && person.playerId !== view.hostId
        ? `<button class="free-seat quiet" data-seat="${seat}">${t('campaign.freeSeat')}</button>`
        : '';
    return `<li class="seat${person.ready || person.playerId === view.hostId ? ' ready' : ''}"><b>${swatch}${escape(person.name)}</b><small>${escape(tags.join(' · '))}</small>${free}</li>`;
  });
  const me = view.seats.find((s) => s.playerId === view.humanPlayer);
  // This page's colour to choose, those the others hold greyed (protocol 45).
  const picker =
    me === undefined
      ? ''
      : colourPickerMarkup(
          me.colour ?? me.playerId,
          new Map(view.seats.filter((s) => s !== me).map((s) => [s.colour ?? s.playerId, s.name])),
        );
  return `<ul class="campaign-seats">${rows.join('')}</ul>${picker}`;
}

/** Each player's colour in a campaign room's level, by player in seat order (protocol 45). */
export function roomColours(seats: readonly Seat[]): number[] {
  return [...seats].sort((a, b) => a.playerId - b.playerId).map((s) => s.colour ?? s.playerId);
}

/** This page's player in the campaign: its seat's place in seat order, as the level deals them. */
export function roomPlayer(view: Pick<CampaignRoomView, 'seats' | 'humanPlayer'>): number {
  return [...view.seats]
    .sort((a, b) => a.playerId - b.playerId)
    .findIndex((s) => s.playerId === view.humanPlayer);
}

/**
 * Why the host may not start yet, or null: a seat free, someone still to choose an upgrade, or
 * someone not ready.
 */
export function campaignStartBlocked(view: CampaignRoomView): string | null {
  const free = view.playerCount - view.seats.length;
  if (free > 0) return t('campaign.waitingFor', { n: free });
  const save = view.save;
  const choosing = save === null ? 0 : save.players.filter((_, p) => choosingNow(save, p)).length;
  if (choosing > 0) return t('campaign.waitingUpgrades', { n: choosing });
  const unready = view.seats.filter(
    (s) => s.playerId !== view.hostId && (!s.ready || !s.connected),
  ).length;
  return unready > 0 ? t('lobby.waitingReady', { n: unready }) : null;
}

/** A room still waiting for the host's campaign, or for its next level. */
function waitingRoom(): string {
  return `<div class="menu interim campaign-room"><h1>${t('campaign.title')}</h1><p class="note">${t('campaign.waitHost')}</p><button id="leave" class="quiet" data-back>${withIcon('back', t('lobby.leave'))}</button></div>`;
}

/**
 * A co-op campaign's room: the next level's intro with the seats, the code and the way in — Start
 * for the host once everyone is here and ready, Ready for the others — or, with no level set, the
 * defeat with its retry (the host's) or the campaign's end. Laid out as the solo intro, the team in
 * the side column; while this page has an upgrade to choose, its cards take the map's place.
 */
export function campaignRoomMarkup(
  config: CampaignConfig,
  view: CampaignRoomView,
  sails: readonly string[],
): string {
  const { save } = view;
  const host = view.humanPlayer === view.hostId;
  if (save === null) return waitingRoom();
  if (view.level === null || view.shape === null) {
    if (save.finished && won(config, save)) return victoryMarkup(config, save, view.board);
    if (save.finished || save.defeated) return defeatMarkup(config, save, host, view.board);
    return waitingRoom();
  }
  const player = roomPlayer(view);
  // This page's offer, while it has one: chosen first, on the solo's own screen, the host's page
  // saving it (CAMPAIGN §10); the room after, its seats saying who is still choosing.
  if (choosingNow(save, player)) return upgradeMarkup(config, save, player, true);
  const record = save.history.at(-1);
  const cleared =
    view.justCleared && record?.result === 'cleared' ? clearedBanner(record, save.stage) : '';
  const me = view.seats.find((s) => s.playerId === view.humanPlayer);
  const blocked = campaignStartBlocked(view);
  const main = `${MAP_STAGE}<h2>${t('campaign.fleet')}</h2>${fleetLine(config, save, sails)}`;
  const go = host
    ? `<button id="start-level" class="primary"${blocked === null ? '' : ' disabled'}>${withIcon('play', t('campaign.play'))}</button>` +
      (blocked === null ? '' : `<p class="note">${escape(blocked)}</p>`)
    : `<button id="ready" class="primary">${t(me?.ready === true ? 'lobby.notReady' : 'lobby.ready')}</button>` +
      `<p class="note">${t('campaign.waitHost')}</p>`;
  const invite =
    view.invite === null
      ? ''
      : `<div class="code-row invite-row"><span class="invite-label">${t('lobby.invite')}</span><code id="invite-link" class="invite-link">${escape(view.invite)}</code><button id="copy-invite" class="quiet">${t('lobby.copy')}</button></div>`;
  return `
    <div class="menu campaign-intro campaign-room">
      ${cleared}
      ${headMarkup(levelTitle(config, save), standingChips(config, save, view.shape))}
      ${campaignGraphMarkup(config, save, roomColours(view.seats))}
      ${upgradesLine(save, player)}
      <div class="campaign-body">
        <div class="campaign-main">${main}</div>
        <div class="campaign-side">
          <h2>${t('campaign.team')}</h2>
          ${seatsMarkup(view)}
          <div class="campaign-code-row">
            <div class="code-chip">
              <code id="room-code" class="room-code">${escape(view.code)}</code>
              <button id="copy-code" class="quiet">${t('lobby.copy')}</button>
            </div>
            ${roomPauses(view, host)}
          </div>
          ${invite}
          <div class="campaign-room-go">${go}
            <button id="leave" class="quiet" data-back>${withIcon('back', t('lobby.leave'))}</button>
          </div>
        </div>
      </div>
    </div>`;
}
