import {
  BotTowerSchema,
  MAX_LEVEL,
  MIN_LEVEL,
  defaultConfigBundle,
  type BotTower,
  type TowerVariant,
} from '@bollfort/config';
import { PROTOCOL_VERSION, type ServerMessage } from '@bollfort/protocol';

import { app, audio, showError } from '../app.js';
import { browserId } from '../browserId.js';
import { enhanceChoices } from '../choices.js';
import { escape } from '../html.js';
import { openHowToPlay } from '../howToPlay.js';
import { t } from '../i18n.js';
import { withIcon } from '../icons.js';
import { ownTowerButton, specialsSwitch, towerBadge, towerFace } from '../lobby.js';
import { dieSvg } from '../towerIcons.js';
import { runSession } from '../matchScreen.js';
import { teamLetter } from '../scores.js';
import type { Common } from '../menu.js';
import { showMenu } from '../menu.js';
import { DEFAULT_RETRY, ServerConnection } from '../net/connection.js';
import { STEAM_RETRY } from '../net/steamDial.js';
import { dialWebSocket } from '../net/transport.js';
import type { NetworkReading } from '../network.js';
import { DEFAULT_SETTINGS } from '../session.js';
import { store, stored } from '../storage.js';
import { preferredTower, saveTower } from '../towers.js';
import { openTowerMenu } from '../towerMenu.js';
import { choice, randomNames, rangeRow, tipped } from '../tournamentSetup.js';
import {
  forgetHostedRoyale,
  keepHostedRoyale,
  keepsLeftRoyale,
  keptHostedRoyale,
  serverIsHere,
} from './hostedRoyale.js';
import { lobbyKind, steamPlay } from '../steam/steamPlay.js';
import {
  guestSteamRoyale,
  hostSteamRoyale,
  type RoyaleGameState,
  type RoyaleSteam,
} from '../steam/steamRoyale.js';
import { takePartInHandover, type HandoverWays } from './handover.js';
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
/** The bot partner a person brings to duos while alone, kept for their next game (protocol 63). */
const PARTNER_KEY = 'bollfort.royalePartner';

export interface Partner {
  name: string;
  tower: BotTower;
}

/** The partner as last set, or a name from the tournament's pool and its tower left to the draw. */
function rememberedPartner(): Partner {
  try {
    const raw = JSON.parse(stored(PARTNER_KEY) ?? 'null') as Partial<Partner> | null;
    const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 16) : '';
    const tower = BotTowerSchema.safeParse(raw?.tower);
    if (name !== '') return { name, tower: tower.success ? tower.data : 'drawn' };
  } catch {
    // A partner never kept, or kept by an older page: a fresh one.
  }
  return { name: randomNames().player(), tower: 'drawn' };
}

/**
 * A partner's tower where the room plays them: a small icon before their name, as a tournament's
 * teammate's (`mateTower`), opening the tower menu — Random, a die, until chosen.
 */
function partnerTower(partner: Partner): string {
  const face =
    partner.tower === 'drawn'
      ? `${dieSvg('currentColor')}<span class="pips"></span>`
      : towerFace(partner.tower);
  const label = escape(t('tournament.mateTower', { name: partner.name }));
  return (
    `<button type="button" id="partner-tower" class="tower-mini tower-button" ` +
    `data-tip="${label}" aria-label="${label}">${face}</button>`
  );
}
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
  /** In duos, the bot partner this person brings while alone, as last set here. */
  partner?: Partner;
  /** The room on this computer's server, so a host's app runs it (`serverIsHere`). */
  serverHere?: boolean;
  /** Under Steam (BATTLE_ROYALE §11.8): the host's Steam code shown, and the friends' invite. */
  steamCode?: string | null;
  steamInvite?: boolean;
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
    ? duoTeams(room, view.you, person, view.partner ?? null)
    : `<ul class="seats">${room.seats
        .map(
          (seat) =>
            `<li class="seat${seat.playerId === view.you ? ' you' : ''}">${person(seat)}</li>`,
        )
        .join('')}</ul>`;
  const bots = room.duos
    ? t('royale.botTeams', { n: Math.max(0, room.players / 2 - lobbyTeams(room).length) })
    : t('royale.bots', { n: Math.max(0, room.players - room.seats.length) });
  const invite =
    view.steamInvite === true
      ? `<button id="steam-invite" data-tip="${escape(t('steam.inviteTip'))}">${withIcon('join', t('steam.invite'))}</button>`
      : '';
  const code = view.online
    ? `<p class="room-code">${t('royale.code')} <b>${escape(view.steamCode ?? room.code)}</b></p>${invite}`
    : `<p class="note">${t('royale.offline')}</p>`;
  const others = room.seats.filter((s) => s.playerId !== room.hostId);
  const allReady = others.every((s) => s.ready);
  const me = room.seats.find((s) => s.playerId === view.you);
  const action = host
    ? `<button id="royale-start" class="primary"${allReady ? '' : ' disabled'}>${withIcon('crown', t('royale.start'))}</button>`
    : `<button id="royale-ready" class="primary">${withIcon('play', me?.ready === true ? t('royale.notReady') : t('royale.imReady'))}</button>`;
  // The host told before the start that the game runs in their app (BATTLE_ROYALE §11.6): only
  // where it does, a room on this computer's server.
  const keepOpen =
    host && view.online && view.serverHere === true
      ? `<p class="note keep-open">${t(view.steamCode !== undefined && view.steamCode !== null ? 'royale.keepOpenSteam' : 'royale.keepOpen')}</p>`
      : '';
  // Below the config's limit, this machine's cores set it (`hostPlayerLimit`): the host told why.
  const roomMax = room.duos
    ? defaultConfigBundle.royale.room.maxPlayers - (defaultConfigBundle.royale.room.maxPlayers % 2)
    : defaultConfigBundle.royale.room.maxPlayers;
  const hostLimit =
    host && room.playerLimits.max < roomMax
      ? `<p class="note host-limit">${t('royale.hostLimit', { n: room.playerLimits.max })}</p>`
      : '';
  const archName = `<label${arch ? '' : ' class="off"'}>${t('tournament.archName')}<input id="royale-arch-name" type="text" maxlength="16" value="${escape(room.archnemesis ?? view.archName)}"${arch && host ? '' : ' disabled'} /></label>`;
  return `
    <div class="menu lobby tournament-setup royale-lobby${view.online ? '' : ' offline'}">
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
          ${hostLimit}
        </section>
      </div>
      ${action}
      ${keepOpen}
      <div class="split">
        <button id="royale-how" class="quiet">${withIcon('help', t('menu.howToPlay'))}</button>
        <button id="back" class="quiet" data-back>${withIcon('back', t('tournament.back'))}</button>
      </div>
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
  partner: Partner | null,
): string {
  const me = room.seats.find((s) => s.playerId === you);
  const mine = me?.team ?? null;
  // One's own bot partner, named and its tower chosen here, as a tournament's teammate is.
  const own = me?.partner ?? partner;
  const bot =
    own === null
      ? `<span class="seat place bot">${t('royale.botPartner')}</span>`
      : `<span class="seat place bot">${room.specials ? partnerTower(own) : ''}` +
        `<input id="partner-name" class="who" type="text" maxlength="16" value="${escape(own.name)}" ` +
        `aria-label="${escape(t('royale.partnerAria'))}" /></span>`;
  // Each team one framed card, its letter on top and a plus between the partners (the users'
  // test, 2026-12-14): two cards a row spaced as the rows were read as columns, as teams.
  const rows = lobbyTeams(room).map((team, i) => {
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
          ? bot
          : `<button class="place quiet" data-team="${team}">${withIcon('join', t('royale.joinTeam'))}</button>`,
      );
    }
    const head = `<span class="duo-head">${escape(t('team.name', { letter: teamLetter(i) }))}</span>`;
    const and = '<span class="duo-and" aria-hidden="true">+</span>';
    return `<li class="duo-team${team === mine ? ' mine' : ''}">${head}${places.join(and)}</li>`;
  });
  const paired = mine !== null && room.seats.filter((s) => s.team === mine).length > 1;
  const free = lobbyTeams(room).length < room.players / 2;
  const alone =
    paired && free
      ? `<button class="quiet" data-team="own">${withIcon('people', t('royale.ownTeam'))}</button>`
      : '';
  // Under `.seats`, so a place's tower button and tags are a seat's, as compact as Solo's.
  return `<ul class="seats duo-teams">${rows.join('')}</ul>${alone}`;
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
      // Under Steam the room is this app's, and guests reach it through its Steam lobby (§11.8).
      const p = steamPlay();
      const steam = p === null ? null : await hostSteamRoyale(p, welcome.code, lobbyKind());
      royaleLobby(common, server, welcome, true, true, null, start, steam);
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
 * Back into the battle royale this page left (BRH1; a guest's since 2026-12-09): the room gives the
 * seat back by its token, and the game is caught up as any rejoin is — played again by a person
 * still in, watched by one out. Back to the menu, saying so, where the room has gone meanwhile.
 */
export function rejoinHostedRoyale(common: Common): void {
  const kept = keptHostedRoyale();
  if (kept === null) {
    showMenu();
    return;
  }
  app!.innerHTML = `<div class="menu interim"><h1>${t('royale.title')}</h1><p class="note">${t('menu.lookingForServer')}</p></div>`;
  const connection = new ServerConnection(ServerConnection.defaultUrl());
  connection.browserId = browserId();
  let settled = false;
  const fail = (): void => {
    if (settled) return;
    settled = true;
    connection.close();
    forgetHostedRoyale();
    showMenu(t(kept.host ? 'royale.hostedOver' : 'royale.leftOver'));
  };
  connection.onMessage((message) => {
    if (settled) return;
    if (message.type === 'welcome') {
      settled = true;
      // Under Steam the lobby kept while the host was away taken up again.
      const p = steamPlay();
      if (p === null || !kept.host) {
        royaleLobby(common, connection, message, true, false, null);
        return;
      }
      void hostSteamRoyale(p, kept.code, null).then((steam) =>
        royaleLobby(common, connection, message, true, false, null, null, steam),
      );
    } else if (message.type === 'error') {
      fail();
    }
  });
  setTimeout(fail, SERVER_WAIT_MS * 2);
  connection.connect().catch(fail);
  connection.joinRoom(common.name, kept.code, kept.token);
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
  /** Under Steam, the room's Steam side (§11.8): the host's lobby, or a guest's kept game. */
  steam: RoyaleSteam | null = null,
  /** What the connection said before this lobby had it: a game come back to, its `royale`. */
  heard: readonly ServerMessage[] = [],
): void {
  const client = new RoyaleClient(connection);
  const gameState = (): RoyaleGameState => ({
    started: client.game !== null,
    over: client.over,
    round: client.standings?.round ?? 0,
  });
  let room = first;
  let playing = false;
  let left = false;
  // The mode is the room's, fixed as it was made; a guest learns it from the room's first word.
  const duos = (): boolean => room?.duos === true;
  let table = { ...rememberedTable(first?.duos === true), ...(start ?? {}) };
  let partner = rememberedPartner();
  const sendPartner = (): void => {
    store(PARTNER_KEY, JSON.stringify(partner));
    connection.send({ type: 'royalePartner', name: partner.name, tower: partner.tower });
  };
  const you = welcome.playerId;
  const leave = (): void => {
    if (left) return;
    left = true;
    connection.close();
    steam?.left(gameState());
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
    app!.innerHTML = royaleLobbyMarkup({
      room,
      you,
      online,
      archName: table.archName,
      partner,
      serverHere: serverIsHere(),
      steamCode: steam?.code ?? null,
      steamInvite: steam?.invite !== undefined,
    });
    enhanceChoices(app!);
  };
  // The host as the room renumbered its seats at the start, as the game numbers its players; a
  // page come back into a game under way has heard no lobby, only the welcome, which says it too.
  // Once the game runs, the latest welcome's: after a hand-over the successor is the host.
  let hostId = welcome.hostId;
  const isHost = (): boolean =>
    (client.game !== null ? hostId : (room?.hostId ?? hostId)) === client.you;
  /**
   * The hand-over (BATTLE_ROYALE §11.5): the room's save passed to this app when this page is the
   * successor, and the room followed when it moves (`takePartInHandover`), the Steam side then the
   * new host's, or a guest's of the new host. Only the Steam build's app can run a game handed
   * over; any other page refuses the offer at once.
   */
  const handOver = (message: ServerMessage): void => {
    const p = steamPlay();
    const ways: HandoverWays | null =
      p === null
        ? null
        : {
            steamId: p.steamId,
            name: common.name,
            home: {
              url: ServerConnection.defaultUrl(),
              dial: dialWebSocket,
              policy: DEFAULT_RETRY,
            },
            away: { dial: p.dial, policy: STEAM_RETRY },
            adopt: (save) => p.host.royaleAdopt(save),
          };
    if (left) return;
    const to = takePartInHandover(message, client, connection, ways);
    if (to === null || p === null) return;
    steam?.moved();
    steam = null;
    if (to.host === p.steamId) {
      void hostSteamRoyale(p, to.code, null).then((side) => {
        if (left) side.left(gameState());
        else steam = side;
      });
    } else {
      steam = guestSteamRoyale(p, to.host, to.code);
    }
  };
  const beginGame = (): void => {
    playing = true;
    // Back in the game it left, or in another: no longer one left behind.
    if (keptHostedRoyale()?.code === welcome.code) forgetHostedRoyale();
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
        () => {
          // The game runs on without this page: the menu says so, and offers the way back in —
          // the host's on this computer's server (BATTLE_ROYALE §11.6), a guest's outside Steam.
          const kept = keepsLeftRoyale({
            steam: steamPlay() !== null,
            host: isHost(),
            serverHere: serverIsHere(),
          });
          if (online && kept.keep && !client.over) {
            keepHostedRoyale({ code: welcome.code, token: welcome.token, host: kept.host });
          }
          leave();
        },
        isHost,
      ),
      {
        seats: [null],
        seed: client.game?.seed ?? 0,
        styles: common.styles,
        name: common.name,
        settings: DEFAULT_SETTINGS,
      },
      {
        // The results' way on: a new battle royale's lobby, as the menu's button opens it, Solo or
        // duos as this one was (BATTLE_ROYALE §12).
        next: {
          label: 'royale.playAgain',
          go: () => {
            leave();
            void openRoyaleLobby(common, null, online ? 'try' : 'never', client.duos).catch(
              (error: unknown) => showError(t('error.failedToStart'), error),
            );
          },
        },
      },
    ).catch((error: unknown) => showError(t('error.failedToStart'), error));
  };
  // Out and watching too, until the game is over (BATTLE_ROYALE §8).
  connection.rejoinWhile(() => client.ready && !client.over);
  const onMessage = (message: ServerMessage): void => {
    if (left) return;
    client.receive(message);
    steam?.heard(message, gameState());
    if (message.type === 'welcome') hostId = message.hostId;
    handOver(message);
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
  };
  for (const message of heard) onMessage(message);
  connection.onMessage(onMessage);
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
    // The partner's name kept as typed, told the room once the field is left.
    if (target.id === 'partner-name') {
      partner = { ...partner, name: target.value };
      return;
    }
    if (target.id !== 'royale-arch-name') return;
    table = { ...table, archName: target.value };
    store(tableKey(duos()), JSON.stringify(table));
  };
  const onCommit = (event: Event): void => {
    const id = (event.target as HTMLElement).id;
    if (id === 'royale-arch-name') send({});
    if (id === 'partner-name') {
      partner = { ...partner, name: partner.name.trim().slice(0, 16) || randomNames().player() };
      sendPartner();
    }
  };
  const onClick = (event: Event): void => {
    const button = (event.target as HTMLElement).closest('button');
    if (button === null || !root.contains(button) || playing || left) return;
    if (button.id === 'royale-start') {
      audio.play('select');
      connection.send({ type: 'start' });
    } else if (button.id === 'partner-tower') {
      // One's bot partner's tower: Random until chosen, drawn from the seed at the start.
      audio.play('select');
      openTowerMenu({
        chosen: partner.tower,
        random: true,
        title: t('tournament.mateTower', { name: partner.name }),
        onChoose: (tower) => {
          partner = { ...partner, tower };
          sendPartner();
        },
        click: () => audio.play('select'),
        alive: () => !playing && !left && document.querySelector('#partner-tower') !== null,
      });
    } else if (button.dataset['team'] !== undefined) {
      audio.play('select');
      const team = button.dataset['team'];
      connection.send({ type: 'royaleTeam', team: team === 'own' ? null : Number(team) });
    } else if (button.id === 'steam-invite') {
      audio.play('select');
      steam?.invite?.();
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
    } else if (button.id === 'royale-how') {
      // How to play at the battle royale's own pages, over the lobby: a guest from Find a game
      // may never have met the mode.
      audio.play('select');
      openHowToPlay(undefined, () => audio.play('select'), 'royale');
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
  // One's bot partner as last set, for a duos room; a Solo room takes no notice.
  sendPartner();
  draw();
}
