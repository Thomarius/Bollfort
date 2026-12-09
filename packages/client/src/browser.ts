import { PROTOCOL_VERSION, RoomListSchema, type RoomListing } from '@bollfort/protocol';

import { escape } from './html.js';
import { defaultConfigBundle, type TextKey } from '@bollfort/config';

import { difficultyName } from './campaignScreens.js';

import { t } from './i18n.js';
import { mutatorIcon } from './mutatorIcons.js';
import { mutatorName } from './mutators.js';
import { ICONS, withIcon } from './icons.js';

/**
 * The games browser (STEAM.md §4): the Find a game window's list of open rooms, each with a
 * Join button, refreshed every few seconds while it is open, and two filters. Fetched over plain
 * HTTP, since the menu has no socket open. Outside Steam the rooms are those of the server the
 * page came from; under Steam they will be Steam's public lobbies, in the same shape, so nothing
 * here knows the source.
 */

/**
 * How long after an answer the window asks again: counted from the answer, not on a clock, so a
 * slow one — Steam's search and friends' lobbies' data, up to some 3 s — never overlaps the next
 * (the user's, 2026-11-11, from 3 s on an interval).
 */
export const REFRESH_MS = 5000;

/**
 * The browser's filters (STEAM.md §4), kept simple for a small player base: the game, then the
 * mode and towers, which a single match's and a battle royale's rooms are told apart by — a
 * campaign's room passes them, its towers being upgrades (co-op session, 2026-12-05). A battle
 * royale's teams are its Duos.
 */
export interface BrowserFilters {
  /** Single matches only, campaigns only, battle royales only (BATTLE_ROYALE §11.8), or any. */
  game: 'any' | 'match' | 'campaign' | 'royale';
  /** Free-for-all only, teams only, or either. */
  mode: 'any' | 'ffa' | 'teams';
  /** Special towers on, off, or either. */
  towers: 'any' | 'on' | 'off';
}

export const NO_FILTERS: BrowserFilters = { game: 'any', mode: 'any', towers: 'any' };

/** Filters as stored, or none where they cannot be read. */
export function parseFilters(raw: string | null): BrowserFilters {
  try {
    const value = JSON.parse(raw ?? '{}') as Partial<Record<keyof BrowserFilters, unknown>>;
    return {
      game:
        value.game === 'match' ||
        value.game === 'campaign' ||
        (value.game === 'royale' && defaultConfigBundle.royale.menuButton)
          ? value.game
          : 'any',
      mode: value.mode === 'ffa' || value.mode === 'teams' ? value.mode : 'any',
      towers: value.towers === 'on' || value.towers === 'off' ? value.towers : 'any',
    };
  } catch {
    return NO_FILTERS;
  }
}

/** The rooms the filters let through, in the server's order. */
export function filterRooms(rooms: readonly RoomListing[], filters: BrowserFilters): RoomListing[] {
  return rooms.filter((room) => {
    // A battle royale's rooms only while the mode is in the menu (`royale.menuButton`).
    if (room.royale !== undefined && !defaultConfigBundle.royale.menuButton) return false;
    const campaign = room.campaign !== undefined;
    const game = campaign ? 'campaign' : room.royale !== undefined ? 'royale' : 'match';
    if (filters.game !== 'any' && filters.game !== game) return false;
    return (
      campaign ||
      ((filters.mode === 'any' || (filters.mode === 'teams') === room.teamSize > 1) &&
        (filters.towers === 'any' || (filters.towers === 'on') === room.towers))
    );
  });
}

/**
 * The rooms a server listed, or null when there is nothing to show a browser for: no
 * server at all — the dev server answers any path with its page, not JSON — or one on
 * another protocol, whose rooms this page could not join.
 */
export function parseRoomList(body: unknown): RoomListing[] | null {
  const parsed = RoomListSchema.safeParse(body);
  if (!parsed.success || parsed.data.protocol !== PROTOCOL_VERSION) return null;
  return parsed.data.rooms;
}

/** The filters' markup: each a few-option select, shown as buttons (`choices.ts`). */
export function filtersMarkup(filters: BrowserFilters): string {
  const select = (
    id: string,
    label: string,
    chosen: string,
    options: readonly [string, string][],
  ): string =>
    `<label class="browser-filter">${label}<select id="${id}" data-ui="seg" aria-label="${escape(label)}">` +
    options
      .map(
        ([value, text]) =>
          `<option value="${value}"${value === chosen ? ' selected' : ''}>${text}</option>`,
      )
      .join('') +
    `</select></label>`;
  return (
    `<div class="browser-filters">` +
    select('filter-game', t('browser.filterGame'), filters.game, [
      ['any', t('browser.either')],
      ['match', t('menu.singleMatch')],
      ['campaign', t('campaign.title')],
      // The battle royale's rooms only while the mode is in the menu (`royale.menuButton`).
      ...(defaultConfigBundle.royale.menuButton
        ? [['royale', t('royale.title')] as [string, string]]
        : []),
    ]) +
    select('filter-mode', t('browser.filterMode'), filters.mode, [
      ['any', t('browser.either')],
      ['ffa', t('browser.freeForAll')],
      ['teams', t('browser.teamsOnly')],
    ]) +
    select('filter-towers', t('browser.filterTowers'), filters.towers, [
      ['any', t('browser.either')],
      ['on', t('browser.on')],
      ['off', t('browser.off')],
    ]) +
    `</div>`
  );
}

/**
 * The list's markup: a row per room the filters let through; and with none, a line saying so
 * and the one button that hosts a public single match, as the menu's Single match does, for
 * others to find here (STEAM.md §4).
 */
/**
 * The list's empty states' mark, an icon in a disc over the words (the menus' polish, 2026-11-30):
 * a grey sentence alone in the window had read as something missing.
 */
export function emptyMark(icon: string): string {
  return `<span class="empty-mark">${icon}</span>`;
}

/** No server to ask: the window says so under a globe, keeping its shape. */
export function noServerMarkup(): string {
  return `<div class="browser-empty">${emptyMark(ICONS.globe)}<p class="note">${t('menu.noServer')}</p></div>`;
}

/** Asked and not yet answered. */
export function lookingMarkup(): string {
  return `<div class="browser-empty">${emptyMark(ICONS.search)}<p class="note">${t('menu.lookingForServer')}</p></div>`;
}

export function gamesMarkup(
  rooms: readonly RoomListing[],
  filters: BrowserFilters = NO_FILTERS,
): string {
  const shown = filterRooms(rooms, filters);
  if (shown.length === 0) {
    const none = rooms.length === 0 ? t('browser.none') : t('browser.noneMatching');
    return (
      `<div class="browser-empty">${emptyMark(ICONS.search)}<p class="note">${none}</p>` +
      `<button id="host-public" class="primary">${withIcon('play', t('browser.hostPublic'))}</button>` +
      `<p class="note">${t('browser.hostPublicNote')}</p></div>`
    );
  }
  const rows = shown.map((room) => {
    if (room.campaign !== undefined) return campaignRow(room, room.campaign);
    if (room.royale !== undefined) return royaleRow(room, room.royale);
    const detail = [
      ...(room.tournament === null ? [] : [t('browser.tournament', { team: room.tournament })]),
      room.teamSize > 1 ? t('browser.teams', { n: room.teamSize }) : t('browser.ffa'),
      t('browser.free', { free: room.playerCount - room.people, players: room.playerCount }),
      room.towers ? t('browser.towersOn') : t('browser.towersOff'),
    ].join(' · ');
    // Each mutator by its mark, its name on hover (docs/MUTATORS.md); what it does on the lobby's
    // pill.
    const mutators = (room.mutators ?? [])
      .map((id) => `<span data-tip="${escape(mutatorName(id))}">${mutatorIcon(id)}</span>`)
      .join('');
    return (
      `<li><span class="host">${escape(room.host)}</span>` +
      `<span class="detail">${detail}${mutators === '' ? '' : `<span class="mutator-icons">${mutators}</span>`}</span>` +
      `<button class="join-open" data-code="${escape(room.code)}">${t('browser.join')}</button></li>`
    );
  });
  return `<ul class="open-games">${rows.join('')}</ul>`;
}

/**
 * A campaign's room, marked as one (co-op session, 2026-12-05: it had read as a free-for-all):
 * the mark, its difficulty, the level as the players count them once the host has sent one, and
 * its free seats.
 */
function campaignRow(room: RoomListing, campaign: NonNullable<RoomListing['campaign']>): string {
  const order = defaultConfigBundle.campaign.difficulties[campaign.difficulty].levelOrder;
  const stage = campaign.level === null ? -1 : order.indexOf(campaign.level);
  const detail = [
    difficultyName(campaign.difficulty),
    ...(stage < 0 ? [] : [t('campaign.levelOf', { level: stage + 1, levels: order.length })]),
    t('browser.free', { free: room.playerCount - room.people, players: room.playerCount }),
  ].join(' · ');
  return (
    `<li class="campaign-room"><span class="host">${escape(room.host)}</span>` +
    `<span class="detail"><span class="room-kind">${withIcon('ship', t('campaign.title'))}</span>${detail}</span>` +
    `<button class="join-open" data-code="${escape(room.code)}">${t('browser.join')}</button></li>`
  );
}

/**
 * A battle royale's room (docs/BATTLE_ROYALE.md §6.3), marked as one — and as Duos, its teams of
 * two (§8.3) — its free seats among its players, the bots' levels and archnemesis, and the towers.
 */
function royaleRow(room: RoomListing, royale: NonNullable<RoomListing['royale']>): string {
  const detail = [
    t('browser.free', { free: room.playerCount - room.people, players: room.playerCount }),
    t('royale.levels', { min: royale.levels.min, max: royale.levels.max }),
    ...(royale.archnemesis ? [t('tournament.archnemesis')] : []),
    room.towers ? t('browser.towersOn') : t('browser.towersOff'),
  ].join(' · ');
  return (
    `<li class="royale-room"><span class="host">${escape(room.host)}</span>` +
    `<span class="detail"><span class="room-kind">${withIcon(royale.duos === true ? 'people' : 'crown', t(royale.duos === true ? 'royale.titleDuos' : 'royale.title'))}</span>${detail}</span>` +
    `<button class="join-open" data-code="${escape(room.code)}">${t('browser.join')}</button></li>`
  );
}

/** The refusals a player can be told of in their own language, by the server's code. */
const REFUSALS: Record<string, TextKey> = {
  bad_message: 'refusal.bad_message',
  no_capacity: 'refusal.no_capacity',
  no_room: 'refusal.no_room',
  removed: 'lobby.removed',
  room_full: 'refusal.room_full',
  match_running: 'refusal.match_running',
};

/**
 * What a server's refusal says, in the player's language where the code is known; a code
 * this page does not know — a newer server's — keeps the server's own English words, so it
 * still says something.
 */
export function refusalText(code: string, message: string): string {
  const key = REFUSALS[code];
  return key === undefined ? message : t(key);
}

/** What the menu is told when a room it chose went while it was looking. */
export function joinRefusedNotice(code: string): string | null {
  switch (code) {
    case 'room_full':
      return t('browser.refused.full');
    case 'no_room':
      return t('browser.refused.closed');
    case 'match_running':
      return t('browser.refused.running');
    case 'removed':
      return t('lobby.removed');
    default:
      return null;
  }
}
