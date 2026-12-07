import { MAX_LEVEL, MIN_LEVEL, defaultConfigBundle, type TowerVariant } from '@bollfort/config';
import { PROTOCOL_VERSION, type ServerMessage } from '@bollfort/protocol';

import { app, audio, showError } from '../app.js';
import { browserId } from '../browserId.js';
import { enhanceChoices } from '../choices.js';
import { escape } from '../html.js';
import { t } from '../i18n.js';
import { withIcon } from '../icons.js';
import { ownTowerButton, specialsSwitch, towerBadge } from '../lobby.js';
import { runSession } from '../matchScreen.js';
import type { Common } from '../menu.js';
import { showMenu } from '../menu.js';
import { ServerConnection } from '../net/connection.js';
import type { NetworkReading } from '../network.js';
import { DEFAULT_SETTINGS } from '../session.js';
import { store, stored } from '../storage.js';
import { preferredTower, saveTower } from '../towers.js';
import { openTowerMenu } from '../towerMenu.js';
import { choice, rangeRow, tipped } from '../tournamentSetup.js';
import { RoyaleClient } from './royaleClient.js';
import { royaleSession } from './royaleSession.js';
import { dialRooms, stopRooms } from './workerDial.js';

/**
 * A battle royale's lobby (docs/BATTLE_ROYALE.md §6.3, BR6): the table its host sets — the
 * players, the range the bots' levels are drawn from, an archnemesis and the towers, as a new
 * tournament sets them and in its controls — the people seated, and the start. One lobby for a
 * room on the server and one in this computer's rooms' worker: the menu's entry tries the server
 * first, as Play does, and plays on this computer where none answers.
 */

type RoyaleRoom = Extract<ServerMessage, { type: 'royaleRoom' }>;

/** The host's table as they last set it, kept for their next. */
export interface RoyaleTable {
  players: number;
  levels: { min: number; max: number };
  archnemesis: boolean;
  archName: string;
  specials: boolean;
}

const TABLE_KEY = 'bollfort.royaleTable';
/** Each mode's table kept apart: their counts differ, and Duos' are even (§8.3). */
const tableKey = (duos: boolean): string => (duos ? `${TABLE_KEY}.duos` : TABLE_KEY);
const SERVER_WAIT_MS = 2000;
/** One try for the rooms' worker: it is on this computer, and there is nothing to wait out. */
const ONCE = { delaysMs: [0], tries: 1 };

/** The players a host may choose, within the room's limits; whole teams in duos. */
export function playerChoices(limits: { min: number; max: number }, duos = false): number[] {
  const steps = [limits.min, 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, limits.max];
  return [...new Set(steps)]
    .filter((n) => n >= limits.min && n <= limits.max && (!duos || n % 2 === 0))
    .sort((a, b) => a - b);
}

export function defaultTable(): RoyaleTable {
  const room = defaultConfigBundle.royale.room;
  return {
    players: room.players,
    levels: { ...room.levels },
    archnemesis: false,
    archName: t('tournament.archDefault'),
    specials: false,
  };
}

function rememberedTable(duos: boolean): RoyaleTable {
  try {
    const raw = stored(tableKey(duos));
    return raw === null ? defaultTable() : { ...defaultTable(), ...(JSON.parse(raw) as object) };
  } catch {
    return defaultTable();
  }
}

/** What the lobby shows: the room as it last said, whose it is, and the host's table. */
export interface RoyaleLobbyView {
  room: RoyaleRoom;
  you: number;
  online: boolean;
  /** The archnemesis's name as typed, the room told once it is left. */
  archName: string;
}

/** The lobby's markup, from the room's word: the host's controls, or the same shown to a guest. */
export function royaleLobbyMarkup(view: RoyaleLobbyView): string {
  const { room } = view;
  const host = view.you === room.hostId;
  const arch = room.archnemesis !== null;
  const top = arch ? MAX_LEVEL - 1 : MAX_LEVEL;
  // Each person's tower where towers are played, as a versus lobby's seats show it (the users'
  // test, 2026-12-07): their own a button opening the tower menu, everyone else's shown.
  const tower = (seat: RoyaleRoom['seats'][number]): string =>
    !room.specials
      ? ''
      : seat.playerId === view.you
        ? ownTowerButton(seat.special)
        : towerBadge(seat.special);
  const person = (seat: RoyaleRoom['seats'][number]): string =>
    `${tower(seat)}<span class="who">${escape(seat.name)}</span>` +
    `${seat.playerId === room.hostId ? `<span class="tag">${t('royale.host')}</span>` : seat.ready ? `<span class="tag">${t('royale.ready')}</span>` : ''}`;
  const seats = room.duos
    ? duoTeams(room, view.you, person)
    : `<ul class="seats">${room.seats
        .map(
          (seat) =>
            `<li class="seat${seat.playerId === view.you ? ' you' : ''}">${person(seat)}</li>`,
        )
        .join('')}</ul>`;
  const bots = room.duos
    ? t('royale.botTeams', { n: Math.max(0, room.players / 2 - lobbyTeams(room).length) })
    : t('royale.bots', { n: Math.max(0, room.players - room.seats.length) });
  const code = view.online
    ? `<p class="room-code">${t('royale.code')} <b>${escape(room.code)}</b></p>`
    : `<p class="note">${t('royale.offline')}</p>`;
  const others = room.seats.filter((s) => s.playerId !== room.hostId);
  const allReady = others.every((s) => s.ready);
  const me = room.seats.find((s) => s.playerId === view.you);
  const action = host
    ? `<button id="royale-start" class="primary"${allReady ? '' : ' disabled'}>${withIcon('crown', t('royale.start'))}</button>`
    : `<button id="royale-ready" class="primary">${withIcon('play', me?.ready === true ? t('royale.notReady') : t('royale.imReady'))}</button>`;
  const archName = `<label${arch ? '' : ' class="off"'}>${t('tournament.archName')}<input id="royale-arch-name" type="text" maxlength="16" value="${escape(room.archnemesis ?? view.archName)}"${arch && host ? '' : ' disabled'} /></label>`;
  return `
    <div class="menu lobby tournament-setup royale-lobby">
      <h1>${t(room.duos ? 'royale.titleDuos' : 'royale.title')}</h1>
      <div class="lobby-body">
        <section class="setup-team">
          <h2>${t(room.duos ? 'royale.teams' : 'royale.people')}</h2>
          ${code}
          ${seats}
          <p class="note">${bots}</p>
        </section>
        <section class="setup-shape">
          <h2>${t('royale.table')}</h2>
          <fieldset class="settings"${host ? '' : ' disabled'}>
            <label>${tipped(t('royale.players'), t('royale.tip.players'))}${choice('royale-players', t('royale.players'), playerChoices(room.playerLimits, room.duos), room.players, String, 'step')}</label>
            ${rangeRow('royale-levels', t('tournament.opponents'), room.levels, { min: MIN_LEVEL, max: top }, t('tournament.tip.opponents'))}
            <label>${tipped(t('tournament.archnemesis'), t('royale.tip.archnemesis'))}${choice('royale-arch', t('tournament.archnemesis'), ['no', 'yes'] as const, arch ? 'yes' : 'no', (v) => (v === 'yes' ? t('tournament.archOn') : t('tournament.archOff')), 'switch')}</label>
            ${archName}
            ${specialsSwitch(room.specials)}
          </fieldset>
        </section>
      </div>
      ${action}
      <button id="back" class="quiet" data-back>${withIcon('back', t('tournament.back'))}</button>
    </div>`;
}

/** The people's teams of a duos lobby, by team, in order. */
function lobbyTeams(room: RoyaleRoom): number[] {
  return [...new Set(room.seats.map((s) => s.team ?? 0))].sort((a, b) => a - b);
}

/**
 * A duos lobby's people by team (BATTLE_ROYALE §8.3): a row of two places each. A free place is a
 * button to sit in for everyone outside the team, a bot's for the one alone in it; a person in a
 * pair may leave it for a team of their own.
 */
function duoTeams(
  room: RoyaleRoom,
  you: number,
  person: (seat: RoyaleRoom['seats'][number]) => string,
): string {
  const mine = room.seats.find((s) => s.playerId === you)?.team ?? null;
  const rows = lobbyTeams(room).map((team) => {
    const members = room.seats
      .filter((s) => (s.team ?? 0) === team)
      .sort((a, b) => a.playerId - b.playerId);
    const places = members.map(
      (seat) =>
        `<span class="seat place${seat.playerId === you ? ' you' : ''}">${person(seat)}</span>`,
    );
    if (members.length < 2) {
      places.push(
        team === mine
          ? `<span class="place bot">${t('royale.botPartner')}</span>`
          : `<button class="place quiet" data-team="${team}">${withIcon('join', t('royale.joinTeam'))}</button>`,
      );
    }
    return `<li class="duo-team">${places.join('')}</li>`;
  });
  const paired = mine !== null && room.seats.filter((s) => s.team === mine).length > 1;
  const free = lobbyTeams(room).length < room.players / 2;
  const own =
    paired && free
      ? `<button class="quiet" data-team="own">${withIcon('people', t('royale.ownTeam'))}</button>`
      : '';
  // Under `.seats`, so a place's tower button and tags are a seat's, as compact as Solo's.
  return `<ul class="seats duo-teams">${rows.join('')}</ul>${own}`;
}

/** Creates a room on this connection, and the room's welcome or null when none came in time. */
function created(
  connection: ServerConnection,
  name: string,
  isPublic: boolean,
  waitMs: number,
  duos: boolean,
): Promise<Extract<ServerMessage, { type: 'welcome' }> | null> {
  const answer = new Promise<Extract<ServerMessage, { type: 'welcome' }> | null>((resolve) => {
    connection.onMessage((message) => {
      if (message.type === 'welcome') resolve(message);
      if (message.type === 'error') resolve(null);
    });
    setTimeout(() => resolve(null), waitMs);
  });
  connection.connect().catch(() => undefined);
  connection.send({
    type: 'create',
    protocol: PROTOCOL_VERSION,
    name,
    players: 2,
    public: isPublic,
    mode: 'royale',
    ...(duos ? { duos: true } : {}),
    ...(connection.browserId === null ? {} : { browserId: connection.browserId }),
  });
  return answer;
}

/** The menu's way in: a room on the server where one answers, on this computer otherwise. */
export async function openRoyaleLobby(
  common: Common,
  start: Partial<RoyaleTable> | null = null,
  online: 'try' | 'never' | 'only' = 'try',
  duos = false,
): Promise<void> {
  app!.innerHTML = `<div class="menu interim"><h1>${t('menu.settingTable')}</h1><p class="note">${t('menu.lookingForServer')}</p></div>`;
  if (online !== 'never') {
    const server = new ServerConnection(ServerConnection.defaultUrl());
    server.browserId = browserId();
    const welcome = await created(server, common.name, common.isPublic, SERVER_WAIT_MS, duos);
    if (welcome !== null) {
      royaleLobby(common, server, welcome, true, true, null, start);
      return;
    }
    server.close();
    if (online === 'only') {
      showError(
        t('error.couldNotHost'),
        t('error.noServer', { url: ServerConnection.defaultUrl() }),
      );
      return;
    }
  }
  const local = new ServerConnection('rooms:', ONCE, dialRooms);
  const welcome = await created(local, common.name, false, 10_000, duos);
  if (welcome === null) {
    stopRooms();
    showError(t('error.couldNotHost'), t('royale.noWorker'));
    return;
  }
  royaleLobby(common, local, welcome, false, true, null, start);
}

/**
 * The lobby on a connection whose room has welcomed this page: made by it (`made`), or joined —
 * a code or Find a game, handed over by the versus lobby as the room turned out a battle
 * royale's, its first word `first`. `start`, the address's table, set and begun at once.
 */
export function royaleLobby(
  common: Common,
  connection: ServerConnection,
  welcome: Extract<ServerMessage, { type: 'welcome' }>,
  online: boolean,
  made: boolean,
  first: RoyaleRoom | null,
  start: Partial<RoyaleTable> | null = null,
): void {
  const client = new RoyaleClient(connection);
  let room = first;
  let playing = false;
  let left = false;
  // The mode is the room's, fixed as it was made; a guest learns it from the room's first word.
  const duos = (): boolean => room?.duos === true;
  let table = { ...rememberedTable(first?.duos === true), ...(start ?? {}) };
  const you = welcome.playerId;
  const leave = (): void => {
    if (left) return;
    left = true;
    connection.close();
    if (!online) stopRooms();
  };
  const send = (change: Partial<RoyaleTable>): void => {
    table = { ...table, ...change };
    store(tableKey(duos()), JSON.stringify(table));
    connection.send({
      type: 'royaleConfigure',
      players: table.players,
      levels: table.levels,
      specials: table.specials,
      archnemesis: table.archnemesis ? table.archName.trim() || t('tournament.archDefault') : null,
    });
  };
  const draw = (): void => {
    if (room === null || playing || left) return;
    app!.innerHTML = royaleLobbyMarkup({ room, you, online, archName: table.archName });
    enhanceChoices(app!);
  };
  const beginGame = (): void => {
    playing = true;
    const network = (): NetworkReading | null =>
      online
        ? {
            latencyMs: connection.latencyMs,
            behind: 0,
            desynced: client.desynced,
            link: connection.lost
              ? 'lost'
              : connection.state === 'reconnecting'
                ? 'reconnecting'
                : 'open',
          }
        : null;
    void runSession(
      royaleSession(
        client,
        connection,
        network,
        leave,
        // The host as the room renumbered its seats at the start, as the game numbers its players.
        () => room !== null && room.hostId === client.you,
      ),
      {
        seats: [null],
        seed: client.game?.seed ?? 0,
        styles: common.styles,
        name: common.name,
        settings: DEFAULT_SETTINGS,
      },
    ).catch((error: unknown) => showError(t('error.failedToStart'), error));
  };
  // Out and watching too, until the game is over (BATTLE_ROYALE §8).
  connection.rejoinWhile(() => client.ready && !client.over);
  connection.onMessage((message) => {
    if (left) return;
    client.receive(message);
    if (message.type === 'royaleRoom') {
      const before = room;
      room = message;
      // A host's room told its mode at last: their table for it, sent as the room first speaks.
      if (made && before === null) {
        table = { ...rememberedTable(message.duos), ...(start ?? {}) };
        if (message.duos) table.players += table.players % 2;
        send({});
        if (start !== null) connection.send({ type: 'start' });
      }
      draw();
    }
    if (client.ready && !playing) beginGame();
  });
  connection.onLost(() => {
    if (playing || left) return;
    left = true;
    showMenu(t('royale.lost'));
  });

  const root = app!;
  const onChange = (event: Event): void => {
    const target = event.target as HTMLSelectElement;
    if (playing || left || !root.contains(target) || room === null) return;
    audio.play('select');
    const value = Number(target.value);
    switch (target.id) {
      case 'royale-players':
        return send({ players: value });
      case 'royale-levels-min':
        return send({ levels: { min: value, max: Math.max(value, table.levels.max) } });
      case 'royale-levels-max':
        return send({ levels: { min: Math.min(value, table.levels.min), max: value } });
      case 'royale-arch':
        return send({ archnemesis: target.value === 'yes' });
      case 'specials':
        return send({ specials: target.value === 'on' });
    }
  };
  const onInput = (event: Event): void => {
    const target = event.target as HTMLInputElement;
    if (target.id !== 'royale-arch-name') return;
    table = { ...table, archName: target.value };
    store(tableKey(duos()), JSON.stringify(table));
  };
  const onCommit = (event: Event): void => {
    if ((event.target as HTMLElement).id === 'royale-arch-name') send({});
  };
  const onClick = (event: Event): void => {
    const button = (event.target as HTMLElement).closest('button');
    if (button === null || !root.contains(button) || playing || left) return;
    if (button.id === 'royale-start') {
      audio.play('select');
      connection.send({ type: 'start' });
    } else if (button.dataset['team'] !== undefined) {
      audio.play('select');
      const team = button.dataset['team'];
      connection.send({ type: 'royaleTeam', team: team === 'own' ? null : Number(team) });
    } else if (button.id === 'royale-ready') {
      audio.play('select');
      const me = room?.seats.find((s) => s.playerId === you);
      connection.send({ type: 'ready', ready: me?.ready !== true });
    } else if (button.id === 'my-special') {
      audio.play('select');
      const current = button.dataset['variant'];
      openTowerMenu({
        chosen: current === '' || current === undefined ? null : (current as TowerVariant),
        onChoose: (special) => {
          // A person's menu offers no Random.
          if (special === 'drawn') return;
          saveTower(special);
          connection.send({ type: 'special', special });
        },
        click: () => audio.play('select'),
        // Gone with the lobby, a game begun, or the host turning towers off.
        alive: () => !playing && !left && document.querySelector('#my-special') !== null,
      });
    } else if (button.id === 'back') {
      audio.play('select');
      leave();
      detach();
      showMenu();
    }
  };
  const detach = (): void => {
    root.removeEventListener('change', onChange);
    root.removeEventListener('input', onInput);
    root.removeEventListener('focusout', onCommit);
    root.removeEventListener('click', onClick);
  };
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('focusout', onCommit);
  root.addEventListener('click', onClick);
  const stopWhenPlaying = setInterval(() => {
    if (playing || left) {
      detach();
      clearInterval(stopWhenPlaying);
    }
  }, 250);

  // Everyone's tower as they last chose it, for where the host plays towers — a guest's too,
  // which had never been sent (the users' test, 2026-12-07). The host's table as they last set
  // it; from the address, begun at once.
  connection.send({ type: 'special', special: preferredTower() });
  draw();
}
