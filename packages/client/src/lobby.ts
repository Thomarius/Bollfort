import {
  MAX_LEVEL,
  MIN_LEVEL,
  applySettings,
  defaultConfigBundle,
  defaultRuleset,
  teamsBalanced,
  validPlayerCounts,
  type MatchSettings,
  type PlayerShape,
  type SettingBounds,
  type BotTower,
  type TowerVariant,
  variantCost,
  variantKind,
} from '@bollfort/config';
import { botName, botTowerOf, drawnSpecial } from '@bollfort/ai';
import type { Seat, TournamentTable } from '@bollfort/protocol';

import { botBadge } from './botBadge.js';
import { t } from './i18n.js';
import { withIcon } from './icons.js';
import { PREVIEW_ASPECT } from './preview.js';
import { teamLetter } from './scores.js';
import { shapeSvg } from './shapes.js';
import { escape } from './html.js';
import { MARKS, playersIcon, UPGRADE_ICONS } from './campaignIcons.js';
import { chip } from './menuParts.js';
import { avatarImg, avatarUrl } from './steam/avatars.js';
import { cannonSvg, dieSvg, towerSvg } from './towerIcons.js';
import { towerName, towerWhat } from './towers.js';
import { mutatorIcon } from './mutatorIcons.js';
import { mutatorIconRow, mutatorName, mutatorSummaryChip } from './mutators.js';

/**
 * The lobby, as markup — one lobby for online and offline.
 *
 * Built as a function of the table rather than assembled in place so it can be checked
 * without a server and a browser: whether a guest is shown the host's controls is the
 * kind of thing that is obvious in the code and still wrong on the screen. The same view
 * is fed by a room when a server is reachable and by a local model when not, so the two
 * cannot grow apart.
 */

export interface LobbyView {
  /** The room's code, or null when no server could be reached and the table is local. */
  code: string | null;
  /** Seats at the table, including the ones nobody has taken. */
  playerCount: number;
  /** The host's seat. */
  hostId: number;
  /** The seat this browser holds, or -1 before the server has said. */
  humanPlayer: number;
  /** Seats people hold, by seat. The rest are played by bots. */
  seats: readonly Seat[];
  /** Skill level of the bot in each seat, 1 to 10. */
  bots: readonly number[];
  /** The tower the bot in each seat brings, as the host set it; omitted, every one its draw. */
  botTowers?: readonly BotTower[];
  settings: MatchSettings;
  settingBounds: SettingBounds;
  /** Each seat's team, by seat. */
  teams: readonly number[];
  /** Player counts the rules allow at all, before the team size narrows them. */
  playerLimits: { min: number; max: number };
  /** The map's seed, fixed while the table is set so the map can be shown. */
  seed: number;
  /** The level of the bot the host has put in their own seat to watch instead, or null. */
  hostBot: number | null;
  /** The colour each seat will play in, as CSS, once the deal is known. */
  seatColours?: readonly string[];
  /** The shape each seat will carry, dealt as the colours are. */
  seatShapes?: readonly PlayerShape[];
  /** Seats somebody has just taken, to be marked as they arrive. */
  arrived?: readonly number[];
  /** Seats the table has just gained, sliding in (`addedSeats`). */
  entering?: readonly number[];
  /** A link to this room from the internet, while the host's port is open there (PLAN 11.21). */
  invite?: string | null;
  /** Under Steam, an Invite button opening Steam's friend picker (STEAM.md §7.3), for the host. */
  steamInvite?: boolean;
  /**
   * The tournament's match the room is set for (ARCHIVE 12zj), or none. Its table
   * is the tournament's: the seats' bots are named, the teams too, and nothing can be
   * changed here — the host sets it from their tournament.
   */
  tournament?: TournamentTable | null;
  /**
   * The tournament's own tab beside the match's (TOURNAMENT §1.7), or none: a single
   * match's lobby has no tabs. The host's page makes it from its save, a teammate's from
   * the save the host sends.
   */
  tournamentTab?: TournamentTab | null;
  /** A line above it all: a match left to be played again, a save the browser refused. */
  notice?: string | null;
  /** The seat whose Remove the host has clicked once, asking to be sure (STEAM.md §5). */
  removing?: number | null;
  /**
   * The room's pause switch (protocol 56): on, anyone may pause a match of two people or more;
   * off, its menu is the opener's alone. Absent at a table on this computer, which seats one
   * person, who may always pause.
   */
  pauses?: boolean;
}

/** The lobby's tabs: the match to be played, and the tournament it belongs to. */
export type LobbyTab = 'match' | 'tournament';

export interface TournamentTab {
  /** The tournament tab's content: where the tournament stands. */
  markup: string;
  /** Beside the title: the settings that shape the tournament, as pills (`settingsChips`). */
  chips: string;
  /** Above both tabs: the host's team's road through the tournament, and what the next match decides. */
  header: string;
  /** The tab shown. */
  open: LobbyTab;
  /** The tournament's last match: its frame marked in gold. */
  lastMatch: boolean;
  /** A tag after each team's name in the match, by its place there: the host's, the archnemesis's. */
  teamTags: readonly string[];
}

/** The levels a seat's bot may play at, as the lobby offers them. */
const LEVELS = Array.from({ length: MAX_LEVEL - MIN_LEVEL + 1 }, (_, i) => MIN_LEVEL + i);

/** Every whole number in a range, as options with one selected. */
export function rangeOptions(min: number, max: number, selected: number): string {
  return Array.from({ length: max - min + 1 }, (_, i) => min + i)
    .map((n) => `<option value="${n}"${n === selected ? ' selected' : ''}>${n}</option>`)
    .join('');
}

function options(
  values: readonly number[],
  selected: number,
  name: (n: number) => string = String,
  short?: (n: number) => string,
): string {
  return values
    .map(
      (n) =>
        `<option value="${n}"${short === undefined ? '' : ` data-short="${escape(short(n))}"`}${n === selected ? ' selected' : ''}>${name(n)}</option>`,
    )
    .join('');
}

/** Team sizes that make at least one table seating everyone who has joined. */
export function teamSizesFor(view: LobbyView): number[] {
  const { min, max } = view.settingBounds.teamSize;
  const out: number[] = [];
  for (let size = min; size <= max; size++) {
    const counts = validPlayerCounts(size, view.playerLimits);
    if (counts.some((n) => n >= view.seats.length)) out.push(size);
  }
  return out;
}

/** The player counts the host is offered: those the team size allows, seating everyone joined. */
export function playerCountsFor(view: LobbyView): number[] {
  return validPlayerCounts(view.settings.teamSize, view.playerLimits).filter(
    (n) => n >= view.seats.length,
  );
}

/**
 * The host's settings that changed of themselves between two drawings of one table — their
 * choices or their value, through a change to another — so they can be marked for a moment
 * (2026-10-28): a team size of two took the odd player counts away unseen. `touched` is the
 * setting the host changed, which needs no marking.
 */
export function nudgedSettings(
  before: LobbyView,
  after: LobbyView,
  touched: string | null,
): string[] {
  const shown = (view: LobbyView): Record<string, string> => ({
    'team-size': `${teamSizesFor(view).join()}|${view.settings.teamSize}`,
    'player-count': `${playerCountsFor(view).join()}|${view.playerCount}`,
  });
  const was = shown(before);
  const now = shown(after);
  return Object.keys(now).filter((id) => id !== touched && was[id] !== now[id]);
}

/** The seats a table has gained since it was last drawn, to slide in: none at its first drawing. */
export function addedSeats(before: LobbyView | null, after: LobbyView): number[] {
  if (before === null || after.playerCount <= before.playerCount) return [];
  return Array.from(
    { length: after.playerCount - before.playerCount },
    (_, i) => before.playerCount + i,
  );
}

/**
 * The table's settings: controls for the host, a statement for everyone else. Each control's
 * meaning in a hover text, as the level pips have theirs (PLAN §11 item 4, UP3).
 */
function tableControls(view: LobbyView, isHost: boolean): string {
  const { maxRounds, teamSize } = view.settings;
  const teamName = (size: number): string =>
    size === 1 ? t('lobby.freeForAll') : t('lobby.teamsOf', { n: size });
  if (view.tournament) {
    const statement = t('lobby.tournamentStatement', {
      stage: view.tournament.stage,
      n: maxRounds,
    });
    // The rounds are a pill under the title and the stage lit on the road above (the menus'
    // polish, 2026-11-30); only the last match says so here, framed in gold. The host's pause
    // switch is on the map's corner (`mapControls`).
    if (view.tournamentTab?.lastMatch !== true) return '';
    return `<div class="settings last-match"><p class="note">${escape(statement)}</p><p class="last-line">${escape(t('tournament.lastMatch'))}</p></div>`;
  }
  // A guest reads the table from the pills under the title (`tableChips`).
  if (!isHost) return '';
  const counts = playerCountsFor(view);
  // No rounds or lives: the defaults, 10 and 3, were never changed in play, so they stay in
  // the config and off the screen (the user's, 2026-10-28).
  return `
    <div class="settings">
      <label data-tip="${escape(t('lobby.teamsTitle'))}">${t('lobby.teams')}
        <select id="team-size" data-ui="seg" aria-label="${t('lobby.teamSize')}">${options(teamSizesFor(view), teamSize, teamName, (n) => (n === 1 ? t('tournament.alone') : String(n)))}</select>
      </label>
      <label>${t('lobby.players')}
        <select id="player-count" data-ui="seg" aria-label="${t('lobby.players')}">${options(counts, view.playerCount)}</select>
      </label>
      ${
        // A room's pause switch beside the towers', in one row: the lobby is measured to a Steam
        // Deck's height, and a row more would make it scroll there (the user's, 2026-12-04).
        view.pauses === undefined
          ? specialsSwitch(view.settings.specials)
          : `<div class="switch-pair">${specialsSwitch(view.settings.specials)}${pausesSwitch(view.pauses)}</div>`
      }
      ${mutatorsButton(view.settings.mutators ?? [])}
    </div>`;
}

/**
 * The table as pills beside the title (the menus' polish, 2026-11-30), as the campaign's rooms say
 * where they stand: the rounds and lives the config sets — no longer offered, so read nowhere
 * else — and for a guest, who has no controls, the teams, the players and the towers too. Beside
 * the title, so the lobby keeps the height it was measured at. A tournament's are its
 * own, above its road (`settingsChips`), for the host who holds its save; a teammate in its
 * room, who has none, reads the match's rules from the table instead — the rounds, the lives,
 * the towers and every mutator played (the user's, 2026-12-03).
 */
export function tableChips(view: LobbyView): string {
  // A tournament's teammate reads the pause from the match's menu itself, which says whether
  // the match goes on: its row of pills is full already, and a pill more could take a line.
  if (view.tournament && view.tournamentTab) return view.tournamentTab.chips;
  const { teamSize, specials } = view.settings;
  // As the match will play them: Sprint and Sudden death have the rounds and lives over the
  // settings' (docs/MUTATORS.md §2).
  const rules = applySettings(defaultRuleset, view.settings, defaultConfigBundle.mutators);
  const maxRounds = rules.scoring.maxRounds ?? view.settings.maxRounds;
  const continues = rules.elimination.continues;
  // The host has the teams, the players and the towers in controls just below.
  const guest = view.humanPlayer !== view.hostId;
  const chips = [
    // A tournament's teams stand in their columns, under their names.
    ...(guest && !view.tournament
      ? [
          chip(
            playersIcon(Math.min(3, teamSize)),
            teamSize === 1 ? t('lobby.freeForAll') : t('lobby.teamsOf', { n: teamSize }),
          ),
          chip(playersIcon(3), t('lobby.playersChip', { n: view.playerCount })),
        ]
      : []),
    chip(MARKS.rounds, t('lobby.roundsChip', { n: maxRounds })),
    chip(LIFE, t('lobby.livesChip', { n: continues + 1 })),
    ...(guest && specials ? [chip(UPGRADE_ICONS.tower, t('lobby.specials'))] : []),
    ...mutatorSummaryChip(rules.mutators),
    // The host's pause switch, to a guest who cannot set it; the host has the switch itself.
    ...(guest && view.pauses !== undefined ? [pausesChip(view.pauses)] : []),
  ];
  return `<div class="chips table-chips">${chips.join('')}</div>`;
}

/** A life, as the scores' dots count them: a heart. */
const LIFE =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/></svg>';

/** An on-or-off setting of the host's, its meaning on hover. */
function switchControl(id: string, label: string, tip: string, on: boolean): string {
  const option = (value: boolean, text: string): string =>
    `<option value="${value ? 'on' : 'off'}"${value === on ? ' selected' : ''}>${text}</option>`;
  return `<label data-tip="${escape(tip)}">${label}
        <select id="${id}" data-ui="switch" aria-label="${label}">${option(false, t('lobby.specialsOff'))}${option(true, t('lobby.specialsOn'))}</select>
      </label>`;
}

/** The host's switch for special towers, under the table's other settings. */
export function specialsSwitch(on: boolean): string {
  return switchControl('specials', t('lobby.specials'), t('lobby.specialsTitle'), on);
}

/**
 * The host's pause switch (the user's, 2026-12-04), in every room — a single match's, a
 * tournament's, a campaign's: on, anyone may pause the match for everyone; off, the default, the
 * menu opens for its player alone and the match goes on. One person alone with bots may always
 * pause. Remembered for the host's next room (`pausePrefs.ts`).
 */
export function pausesSwitch(on: boolean): string {
  return switchControl('pauses', t('lobby.pauses'), t('lobby.pausesTitle'), on);
}

/** The pause switch to a guest, as a pill. */
export function pausesChip(on: boolean): string {
  return chip(PAUSE_ICON, t(on ? 'lobby.pausesOnChip' : 'lobby.pausesOffChip'));
}

/** Two bars, as the pause button has them. */
const PAUSE_ICON =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 5v14M16 5v14"/></svg>';

/**
 * The host's button for the mutators (docs/MUTATORS.md), opening their window: the flask and
 * none, the one chosen by its mark and name, or the marks of several (the mutators' polish,
 * 2026-12-03), their names said to a reader.
 */
export function mutatorsButton(chosen: readonly string[]): string {
  const face =
    chosen.length === 0
      ? `${MARKS.mutator}<span>${escape(t('lobby.mutatorsNone'))}</span>`
      : chosen.length === 1
        ? `${mutatorIcon(chosen[0] as string)}<span>${escape(mutatorName(chosen[0] as string))}</span>`
        : mutatorIconRow(chosen, 4);
  const named =
    chosen.length > 1 ? ` aria-label="${escape(chosen.map(mutatorName).join(', '))}"` : '';
  return `<label data-tip="${escape(t('lobby.mutatorsTitle'))}">${t('lobby.mutators')}
        <button type="button" id="mutators" class="mutators-button${chosen.length > 0 ? ' on' : ''}"${named}>${face}</button>
      </label>`;
}

/**
 * A seat's special tower, where the match plays them: the person's own a button opening the
 * tower menu, showing their choice — each tower at each cost, or none; a bot's, for the host,
 * the same button choosing for it, Random its draw from the seed and its seat (`drawnSpecial`,
 * the user's, 2026-10-25); anyone else's shown as the button is — icon, name and a pip a cannon
 * — but not to be pressed (the user's, 2026-10-23).
 */
function towerControl(
  view: LobbyView,
  index: number,
  special: TowerVariant | null | 'bot',
  isHost: boolean,
): string {
  if (!view.settings.specials) return '';
  // Small, after the seat's number and before its name, so a seat keeps to one line at eight
  // players (the user's, 2026-10-28); its name and what it does on hover.
  const badge = towerBadge;
  if (special === 'bot') {
    const choice = botTowerOf(view.botTowers, index);
    const shown =
      choice === 'drawn' ? drawnSpecial(view.seed, index, defaultRuleset.specials) : choice;
    const mark =
      choice === 'drawn'
        ? `<span class="drawn-mark" data-tip="${escape(t('towerMenu.random'))}">${dieSvg('currentColor')}</span>`
        : '';
    if (!isHost) return badge(shown, mark);
    const label = escape(`${towerNamed(shown)} · ${t('towerMenu.openBot', { n: index + 1 })}`);
    return (
      `<button type="button" class="tower-mini tower-button bot-tower" data-seat="${index}" data-choice="${choice ?? 'none'}" ` +
      `data-tip="${label}" aria-label="${label}">${towerFace(shown)}${mark}</button>`
    );
  }
  if (index !== view.humanPlayer) return badge(special);
  return ownTowerButton(special);
}

function towerNamed(shown: TowerVariant | null): string {
  return shown === null ? towerName(null) : towerName(variantKind(shown));
}

/** Someone else's tower at a seat: shown as the button is, its name and use on hover. */
export function towerBadge(shown: TowerVariant | null, mark = ''): string {
  const what = shown === null ? t('towerMenu.noneWhat') : towerWhat(shown);
  return `<span class="tower-mini tower-badge" data-tip="${escape(`${towerNamed(shown)}: ${what}`)}">${towerFace(shown)}${mark}</span>`;
}

/**
 * The person's own tower at their seat: a button showing the choice, opening the tower menu
 * (`towerMenu.ts`) — the list of every variant had stopped scaling (the user's, 2026-10-16).
 * What it does is told in the menu.
 */
export function ownTowerButton(special: TowerVariant | null): string {
  const label = escape(`${towerNamed(special)} · ${t('towerMenu.open')}`);
  return (
    `<button type="button" id="my-special" class="tower-mini tower-button" data-variant="${special ?? ''}" ` +
    `data-tip="${label}" aria-label="${label}">${towerFace(special)}</button>`
  );
}

/** A tower as a seat shows it: its icon, and under it a dot for each cannon it costs. */
export function towerFace(special: TowerVariant | null): string {
  if (special === null) return `${cannonSvg('currentColor')}<span class="pips"></span>`;
  const pips = `<span class="pips">${'•'.repeat(variantCost(special))}</span>`;
  return `${towerSvg(variantKind(special), 'currentColor')}${pips}`;
}

/**
 * Who sits in a seat: the name, and for the host a way to move somebody here, swapping with
 * whoever sat here — which, since teams belong to seats, is how people are put on the same
 * team or on opposing ones. With one person who could move, a button saying what it does
 * ("Sit here", "Swap with Bo"); with several, a small list of them behind "Seat…" or "Swap…".
 * A list of names had looked like a choice of bot, and offered at a local table only the
 * host's own move (2026-10-28).
 */
function occupant(
  view: LobbyView,
  index: number,
  isHost: boolean,
  name: string,
  bot = false,
): string {
  const plain = `<span class="who">${bot ? botBadge() : ''}${escape(name)}</span>`;
  // At a tournament's table the host seats their teammates, in their team's open seats only.
  const table = view.tournament;
  if (!isHost || (table && table.seats[index]?.open !== true)) return plain;
  const people = view.seats
    .filter((seat) => !table || seat.playerId !== view.hostId)
    .sort((a, b) => a.playerId - b.playerId);
  const here = people.some((seat) => seat.playerId === index);
  const others = people.filter((seat) => seat.playerId !== index);
  if (others.length === 0) return plain;
  const move = (person: Seat, text: string, extra = ''): string =>
    `<button type="button" class="sit${extra}" data-seat="${index}" data-player="${person.playerId}">${escape(text)}</button>`;
  if (others.length === 1) {
    const person = others[0]!;
    const text = here
      ? t('lobby.swapWith', { name: person.name })
      : person.playerId === view.humanPlayer
        ? t('lobby.sitHere')
        : t('lobby.seatHere', { name: person.name });
    return plain + move(person, text);
  }
  const list = others.map((person) => move(person, person.name, ' in-list')).join('');
  return (
    plain +
    `<details class="sit-pick"><summary>${t(here ? 'lobby.swapPick' : 'lobby.seatPick')}</summary>` +
    `<div class="sit-list">${list}</div></details>`
  );
}

/**
 * The seat's number, in the colour it will play in, and beside it the shape it will carry,
 * as its island is labelled on the map.
 */
function seatBadge(view: LobbyView, index: number): string {
  const colour = view.seatColours?.[index];
  const style = colour === undefined ? '' : ` style="background:${colour}"`;
  const shape = view.seatShapes?.[index];
  const mark = shape === undefined ? '' : shapeSvg(shape, colour ?? 'currentColor');
  return `<b class="num"${style}>${index + 1}</b>${mark}`;
}

/**
 * A bot's level: a stepper of Level 1 to 10 for the host — as arcade games number them,
 * where the military ranks before were hard to read — and a tag for everyone else. The pips
 * beside it said the level a second time, and are gone (the user's, 2026-10-28).
 */
function levelControl(level: number, isHost: boolean, attributes: string, label_: string): string {
  if (!isHost) return `<em class="tag level">${t('lobby.level', { n: level })}</em>`;
  // A stepper showing the level's number (`choices.ts`).
  return `<select ${attributes} data-ui="step" aria-label="${label_}">${LEVELS.map(
    (n) =>
      `<option value="${n}" data-short="${n}"${n === level ? ' selected' : ''}>${t('lobby.level', { n })}</option>`,
  ).join('')}</select>`;
}

/**
 * The host's own seat: a switch between playing it and a bot playing it, and for a bot its
 * level as every other bot's is set — where one list had held both, unlike the rest (the
 * user's, 2026-10-28).
 */
function hostSeatControl(view: LobbyView): string {
  const playing = view.hostBot === null;
  const option = (value: string, label: string, on: boolean): string =>
    `<option value="${value}"${on ? ' selected' : ''}>${label}</option>`;
  const who =
    `<select id="host-play" data-ui="seg" aria-label="${t('lobby.whoPlays')}">` +
    `${option('person', t('lobby.seatYou'), playing)}${option('bot', t('lobby.seatBot'), !playing)}</select>`;
  if (playing) return who;
  return who + levelControl(view.hostBot ?? 5, true, 'id="host-bot"', t('lobby.whoPlays'));
}

/**
 * The host's Remove on a guest's card (STEAM.md §5), asking to be sure at the first click: the
 * same button, its words and look changed in place, so the second click lands where the first did.
 */
function removeButton(seat: number, name: string, armed: boolean): string {
  return (
    `<button class="remove-seat quiet${armed ? ' armed' : ''}" data-seat="${seat}" data-name="${escape(name)}"` +
    ` data-tip="${escape(t('lobby.removeTip'))}" data-tip-side="left">${escape(removeLabel(name, armed))}</button>`
  );
}

function removeLabel(name: string, armed: boolean): string {
  return armed ? t('lobby.removeConfirm', { name }) : t('lobby.remove');
}

/** A Remove button shown asking to be sure, or not, without drawing the lobby again. */
export function showRemove(button: HTMLButtonElement, armed: boolean, name: string): void {
  button.textContent = removeLabel(name, armed);
  button.classList.toggle('armed', armed);
}

/** `isHost` sets the table — never a tournament's; `seats` moves people between seats. */
function seatRow(
  view: LobbyView,
  index: number,
  isHost: boolean,
  seats: boolean,
  defaultLevel: number,
): string {
  const seat = view.seats.find((s) => s.playerId === index);
  const arrived =
    (view.arrived?.includes(index) ? ' arrived' : '') +
    (view.entering?.includes(index) ? ' entering' : '');
  // The seat's colour, edging its card (PLAN §11 item 4, MS3).
  const colour = view.seatColours?.[index];
  const who = colour === undefined ? '' : ` style="--who:${colour}"`;

  if (seat) {
    const isHostSeat = seat.playerId === view.hostId;
    const tags = [
      // Not on the host's own seat for the host, whose You | Bot switch and tinted card say so,
      // and whose seat as a bot otherwise ran onto a second line (2026-10-28); nor at a
      // tournament's table, whose team heading says it already.
      seat.playerId === view.humanPlayer && !(isHost && isHostSeat) && !view.tournamentTab
        ? `<em class="tag you">${t('lobby.tagYou')}</em>`
        : '',
      isHostSeat ? `<em class="tag host">${t('lobby.tagHost')}</em>` : '',
      seat.connected || seat.isBot ? '' : `<em class="tag away">${t('lobby.tagAway')}</em>`,
      // Every guest says when they are ready; the host's Start is theirs.
      isHostSeat
        ? ''
        : seat.ready
          ? `<em class="tag ready">${t('lobby.tagReady')}</em>`
          : `<em class="tag unready">${t('lobby.tagNotReady')}</em>`,
    ].join('');
    const mine = seat.playerId === view.humanPlayer ? ' you' : '';
    // The host may hand their own seat to a bot and watch: with nobody else at the
    // table that is a match of bots alone, which is how watching is offered now.
    let control = '';
    let blurb = '';
    if (isHostSeat && isHost) control = hostSeatControl(view);
    else if (isHostSeat && view.hostBot !== null) {
      control = levelControl(view.hostBot, false, '', '');
    }
    // A teammate at a tournament's table plays in place of one of the team's bots.
    const stands = view.tournament?.seats[index];
    if (stands?.open === true && stands.level !== null) {
      blurb = `<small class="blurb">${escape(t('tournament.inPlaceOf', { bot: stands.name }))}</small>`;
    }
    // A host watching has a bot in their seat, which brings the seat's draw.
    const watched = isHostSeat && view.hostBot !== null;
    const tower = towerControl(view, index, watched ? 'bot' : seat.special, isHost);
    // The host's, at a room's table — a tournament's too — for each guest, never themselves.
    const remove =
      seats && view.code !== null && !isHostSeat
        ? removeButton(index, seat.name, view.removing === index)
        : '';
    return `<li class="seat${mine}${arrived}"${who}>${seatBadge(view, index)}${tower}${avatarImg(avatarUrl(seat.steamId))}${occupant(view, index, seats, seat.name)}${tags}${control}${remove}${blurb}</li>`;
  }

  const control = levelControl(
    view.bots[index] ?? defaultLevel,
    isHost,
    `class="bot-select" data-seat="${index}"`,
    t('lobby.botLevelAria', { n: index + 1 }),
  );
  // The name the match will give it (`botName`), as the room does.
  const bot =
    view.tournament?.seats[index]?.name ??
    botName(
      view.seed,
      index,
      defaultConfigBundle.ai.names,
      view.seats.map((s) => s.name),
    );
  return `<li class="seat bot${arrived}"${who}>${seatBadge(view, index)}${towerControl(view, index, 'bot', isHost)}${occupant(view, index, seats, bot, true)}${control}</li>`;
}

/**
 * The map, and for the host a die to draw another. Its seed is never shown: a number nobody
 * reads (the user's, 2026-10-28); `&seed=` still sets one.
 */
function mapControls(view: LobbyView, isHost: boolean): string {
  // Shaped by `PREVIEW_ASPECT`, never by the map, so the lobby keeps its size.
  const canvas = `<canvas id="map-preview" class="map-preview" style="aspect-ratio:1/${PREVIEW_ASPECT}" aria-label="${t('lobby.mapAria')}"></canvas>`;
  const reroll = isHost
    ? `<button id="reroll" class="map-reroll" data-tip="${escape(t('lobby.newMapTitle'))}" data-tip-side="right">${withIcon('dice', t('lobby.newMap'))}</button>`
    : '';
  // A tournament's host, its map not theirs to draw, has the pause switch in the die's corner: under
  // the map it made a lobby that already scrolled on a Steam Deck scroll further (766 → 796 px of
  // 750, the user's rule, 2026-12-04).
  const pauses =
    view.tournament && view.humanPlayer === view.hostId && view.pauses !== undefined
      ? `<div class="map-switch">${pausesSwitch(view.pauses)}</div>`
      : '';
  return `<div class="map-box">${canvas}${reroll}${pauses}</div>`;
}

/** Seats in a list, or in one column per team when there are teams. */
function seatLists(view: LobbyView, rows: readonly string[]): string {
  if (view.settings.teamSize === 1) return `<ul class="seats">${rows.join('')}</ul>`;
  const teams = new Map<number, string[]>();
  rows.forEach((row, i) => {
    const team = view.teams[i] ?? 0;
    teams.set(team, [...(teams.get(team) ?? []), row]);
  });
  const columns = [...teams.entries()]
    .sort(([a], [b]) => a - b)
    .map(
      ([team, members]) =>
        `<section class="team-column"><h2>${escape(view.tournament?.teamNames[team] ?? t('team.name', { letter: teamLetter(team) }))}${view.tournamentTab?.teamTags[team] ?? ''}</h2><ul class="seats">${members.join('')}</ul></section>`,
    )
    .join('');
  return `<div class="team-columns">${columns}</div>`;
}

/** The guests who have not yet said they are ready: the host may not start until none. */
export function notReady(view: LobbyView): number {
  return view.seats.filter((seat) => seat.playerId !== view.hostId && !seat.isBot && !seat.ready)
    .length;
}

/** Whether the table can start as it stands, and if not, why not. */
export function startBlocked(view: LobbyView): string | null {
  if (!teamsBalanced([...view.teams], view.settings.teamSize)) {
    return t('lobby.teamsUnequal', { n: view.settings.teamSize });
  }
  const waiting = notReady(view);
  if (waiting > 0) return t('lobby.waitingReady', { n: waiting });
  return null;
}

/**
 * A guest's button where the host's Start is: Ready, and once ready a way back, with the
 * wait for the host beside it.
 */
function readyControl(view: LobbyView): string {
  const ready = view.seats.find((seat) => seat.playerId === view.humanPlayer)?.ready === true;
  // Where a controller's focus starts (`padMenus.ts`), as the host's on Start.
  if (!ready) return `<button data-main id="ready" data-ready="true">${t('lobby.ready')}</button>`;
  return (
    `<button data-main id="ready" class="quiet" data-ready="false">${t('lobby.notReady')}</button>` +
    `<p class="note">${t('lobby.waiting')}</p>`
  );
}

/** The two tabs' buttons, the open one marked. */
function tabStrip(open: LobbyTab): string {
  const tab = (name: LobbyTab, label: string): string =>
    `<button class="tab${open === name ? ' on' : ''}" role="tab" data-tab="${name}" aria-selected="${open === name}">${label}</button>`;
  return `<div class="lobby-tabs" role="tablist">${tab('match', t('lobby.tabMatch'))}${tab('tournament', t('lobby.tabTournament'))}</div>`;
}

export function lobbyMarkup(view: LobbyView): string {
  const hosts = view.humanPlayer === view.hostId;
  // A tournament's table is the host's tournament's: here they only seat their teammates.
  const isHost = hosts && !view.tournament;
  const rows = Array.from({ length: view.playerCount }, (_, i) =>
    seatRow(view, i, isHost, hosts, 5),
  );

  const blocked = startBlocked(view);
  const start = !hosts
    ? readyControl(view)
    : `<button id="begin" class="primary"${blocked === null ? '' : ' disabled'}>${withIcon('play', t(view.tournament ? 'tournament.play' : 'lobby.start'))}</button>` +
      (blocked === null ? '' : `<p class="note warn">${escape(blocked)}</p>`);
  const roomNote =
    view.tournament && hosts && view.code !== null
      ? `<p class="note">${escape(t('tournament.roomNote'))}</p>`
      : '';

  const codeChip =
    view.code === null
      ? ''
      : `<div class="code-chip">
        <code id="room-code" class="room-code">${escape(view.code)}</code>
        <button id="copy-code" class="quiet">${t('lobby.copy')}</button>
      </div>`;
  const code =
    view.code === null
      ? ''
      : (view.steamInvite === true
          ? `<div class="code-row invite-row">
        <button id="steam-invite" data-tip="${escape(t('steam.inviteTip'))}">${withIcon('join', t('steam.invite'))}</button>
      </div>`
          : '') +
        (view.invite
          ? `<div class="code-row invite-row">
        <span class="invite-label">${t('lobby.invite')}</span>
        <code id="invite-link" class="invite-link">${escape(view.invite)}</code>
        <button id="copy-invite" class="quiet">${t('lobby.copy')}</button>
      </div>`
          : '') +
        roomNote;

  const body = `
      <div class="lobby-body">
        <div class="lobby-side">
          ${mapControls(view, isHost)}
          ${tableControls(view, isHost)}
        </div>
        <div class="lobby-seats">${seatLists(view, rows)}</div>
      </div>`;
  const side = view.tournamentTab ?? null;
  const panels =
    side === null
      ? body
      : `<div class="tournament-head">${side.header}</div>
      ${tabStrip(side.open)}
      <div class="tab-panels">
        <div class="tab-panel" data-panel="match"${side.open === 'match' ? '' : ' hidden'}>${body}</div>
        <div class="tab-panel" data-panel="tournament"${side.open === 'tournament' ? '' : ' hidden'}>${side.markup}</div>
      </div>`;
  // The host leaves a tournament for the menu, where it waits to be resumed.
  const leave = view.tournament && hosts ? t('watching.back') : t('lobby.leave');

  return `
    <div class="menu lobby${view.tournament ? ' tournament-lobby' : ''}">
      <div class="lobby-head">
        <div class="lobby-title">
          <h1>${view.tournament ? escape(t('lobby.tournament', { team: view.tournament.teamNames[view.tournament.seats.find((s) => s.level === null)?.team ?? 0] ?? '' })) : view.code === null ? t('lobby.table') : t('lobby.room')}</h1>
          ${tableChips(view)}
        </div>
        ${codeChip}
      </div>
      ${view.notice ? `<p class="note warn">${escape(view.notice)}</p>` : ''}
      ${code}
      ${panels}
      ${start}
      <button id="leave" class="quiet" data-back>${withIcon('back', leave)}</button>
    </div>
  `;
}
