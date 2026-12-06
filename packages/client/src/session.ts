import {
  applySettings,
  defaultConfigBundle,
  defaultSettings,
  mergeSettings,
  parsePersonality,
  type MatchSettings,
  type Personality,
  type Ruleset,
  TOWER_VARIANTS,
  type BotTower,
  type TowerVariant,
} from '@bollfort/config';
import type { Seat } from '@bollfort/protocol';
import { type Action, type MatchEvent, type MatchState } from '@bollfort/sim';

import { type NetworkReading } from './network.js';
import { type LookChoices } from './looks.js';
import { t } from './i18n.js';
import type { MatchLog } from './summary.js';
import { LocalMatch } from './localMatch.js';
import { botWorker } from './bots/botWorkerTransport.js';
import { perf } from './perf.js';
import { RecordingUpload } from './recordingUpload.js';
import type { ServerConnection } from './net/connection.js';
import type { NetworkMatch } from './net/networkMatch.js';
import { params, timeScale } from './app.js';
import { preferredTower } from './towers.js';
import { avatarUrl, avatarsVersion } from './steam/avatars.js';
import type { RoyaleSession } from './royale/royaleSession.js';

/** A match as the render loop sees it, played on this computer or against a server. */

/** What the render loop needs, whichever way the match is being played. */
export interface Session {
  readonly state: MatchState;
  readonly humanPlayer: number;
  readonly tickFraction: number;
  readonly finished: boolean;
  advance(elapsedMs: number): MatchEvent[];
  submit(action: Action): void;
  /**
   * Who paused the match — a player id, or -1 for somebody watching a local match — or
   * null while it runs. A paused match is not stepped, so every clock in it waits.
   */
  readonly pausedBy: number | null;
  /** Pauses or resumes: at once locally, and for everyone once a server agrees. */
  setPaused(paused: boolean): void;
  /**
   * Whether opening the menu pauses the match (the user's, 2026-12-04): online, while the room's
   * pause switch is on or one person is at the table; absent, always — a match on this
   * computer has one person. Otherwise the menu is the opener's alone, and the match goes on.
   */
  canPause?(): boolean;
  /** Extra line for the HUD: watching a match on this computer. */
  status(): string;
  /** The connection, for the badge beside Pause; null for a match on this computer. */
  network(): NetworkReading | null;
  /**
   * Whether the board was replaced since last asked — a rejoin after a drop or a desync —
   * so what was drawn from the old one is drawn again. Online only.
   */
  takeResynced?(): boolean;
  /** The players whose person has dropped, a bot playing for them until they are back. */
  away?(): ReadonlySet<number>;
  /** Players' Steam avatars by player, as their seats name them (S3.4); none outside Steam. */
  avatars?(): ReadonlyMap<number, string>;
  /**
   * The people away whom this page may invite back, by Steam ID — the Steam host's, in a match
   * still running (S3.6); absent or empty anywhere else.
   */
  invitable?(): readonly { id: string; name: string }[];
  /** A Steam invite straight to one of them. */
  inviteBack?(steamId: string): void;
  /**
   * Leaving for the menu: online the connection closes, so the seat goes to a bot after
   * the grace a dropped player gets (§6), and no ping is left running behind the menu.
   */
  leave(): void;
  /**
   * The rematch at the end (PLAN 11.18 Y6): the player's to call, the host's to call while
   * they wait, or none — a match started from a link, with no table to go back to, or a
   * room its host has left. Read each frame, since the host may leave as the summary shows.
   */
  readonly rematch: 'mine' | 'host' | null;
  requestRematch(): void;
  /** The match screen is gone: whatever still works for the match stops (a local one's bots). */
  dispose?(): void;
  /**
   * Every step from now on, with its events, and a board replaced by the server's (a rejoin,
   * steps missed): the achievements' detector (AC3).
   */
  watchSteps?(
    step: (state: MatchState, events: readonly MatchEvent[]) => void,
    replaced: (state: MatchState) => void,
  ): void;
  /** Each player's bot level by player id, null for a person, where the page knows it better than the setup's seats do. */
  readonly botLevels?: readonly (number | null)[];
  /** The summary's log so far, where the match was fast-forwarded to its state (a dev snapshot). */
  readonly matchLog?: MatchLog | null;
  /**
   * A battle royale (docs/BATTLE_ROYALE.md §6): its boards swapped under the screen, `state` and
   * `humanPlayer` each board's in turn. Absent from every other match.
   */
  readonly royale?: RoyaleSession;
}

export interface Setup {
  /** One per seat: null for the person, otherwise the bot's level, 1 to 10. */
  seats: (number | null)[];
  seed: number;
  styles: LookChoices;
  name: string;
  /** The host's choices, offline as online, so a round limit can be felt out alone. */
  settings: MatchSettings;
  /** Each seat's team, by seat. Omitted, free-for-all. */
  teams?: readonly number[];
  /** Each seat's name, by seat, where the table names it rather than numbering bots. */
  names?: readonly (string | null)[];
  /** Each seat's bot's personality, by seat, where the table gives one. */
  personalities?: readonly (Personality | null)[];
  /** The person's special tower, by seat, where the match plays towers; bots draw theirs. */
  specials?: readonly (TowerVariant | null)[];
  /** Each seat's bot's tower, by seat, as the host set it; omitted, every bot its draw. */
  botTowers?: readonly BotTower[];
  /** The tournament the match belongs to, for its recording. */
  tournament?: { id: string; step: number };
  /**
   * Each player's colour, a slot of the players' palette with its shape, where the table chose
   * them — a campaign's (protocol 45); omitted, each player's by id, or their team's.
   */
  colours?: readonly number[];
  /** The campaign level the match is, for its recording (`recordingTag`). */
  campaign?: { id: string; stage: number; attempt: number };
  /** Each team's name, by team label in order, where the table names them. */
  teamNames?: readonly string[];
  /**
   * The rules in full, where the table brings its own — a campaign level's — rather than the
   * default rules with `settings` over them.
   */
  ruleset?: Ruleset;
}

export const SETTING_BOUNDS = defaultConfigBundle.server.lobbySettings;

export const DEFAULT_SETTINGS = defaultSettings(defaultConfigBundle.ruleset, SETTING_BOUNDS);

/** `?personality=offensive` and the like: every bot of a local match plays it (PLAN 11.6). */
const FIXED_PERSONALITY: Personality | null =
  params.get('personality') === null ? null : parsePersonality(params.get('personality') ?? '');

/**
 * `&bots=thread` keeps a local match's bots on the page's thread, as they were before the
 * worker (PLAN §11 item 3): for timing the two, and should a browser's worker misbehave.
 */
const BOTS_ON_THREAD = params.get('bots') === 'thread';

/**
 * An offline match on the default rules with the menu's settings over them, recorded
 * for tuning unless `record` is false — a dev shortcut into a phase is not a match
 * anyone played. The recording goes to the server the page came from; see
 * `recordingUpload.ts`. Its bots think in the page's worker where there is one, unless
 * `worker` is false: a dev fast-forward needs them on the page's thread.
 */
export function localMatchFor(setup: Setup, record = true, worker = true): LocalMatch {
  const transport = worker && !BOTS_ON_THREAD ? botWorker() : null;
  return new LocalMatch({
    seed: setup.seed,
    seats: setup.seats,
    // ?personality= fixes every bot's, for testing; otherwise each is dealt from the seed.
    ...(FIXED_PERSONALITY === null ? {} : { personality: FIXED_PERSONALITY }),
    ...(setup.teams === undefined ? {} : { teams: setup.teams }),
    ...(setup.names === undefined ? {} : { names: setup.names }),
    ...(setup.personalities === undefined ? {} : { personalities: setup.personalities }),
    ...(setup.specials === undefined ? {} : { specials: setup.specials }),
    ...(setup.botTowers === undefined ? {} : { botTowers: setup.botTowers }),
    ...(setup.tournament === undefined ? {} : { tournament: setup.tournament }),
    ...(setup.campaign === undefined ? {} : { campaign: setup.campaign }),
    ...(setup.teamNames === undefined ? {} : { teamNames: setup.teamNames }),
    ruleset:
      setup.ruleset ??
      applySettings(defaultConfigBundle.ruleset, setup.settings, defaultConfigBundle.mutators),
    ...(record ? { record: new RecordingUpload().write } : {}),
    ...(transport === null ? {} : { worker: transport }),
    // The worker's answers are applied and stepped between frames: the sim's work still.
    timed: (work) => {
      perf.begin('sim');
      work();
      perf.end('sim');
    },
  });
}

/** A new seat's bot, at the server's default level. */
export const DEFAULT_BOT = defaultConfigBundle.server.botLevel;

export const DEFAULT_PLAYERS = 3;

export function localSession(match: LocalMatch, rematch: (() => void) | null = null): Session {
  // Not advancing is most of a local pause: a recording gains a line only for a tick that
  // was stepped. The bots' worker may have a turn out, which still lands; `halted` sends
  // no other.
  let pausedBy: number | null = null;
  return {
    get state() {
      return match.state;
    },
    humanPlayer: match.humanPlayer,
    get tickFraction() {
      return match.tickFraction;
    },
    get finished() {
      return match.finished;
    },
    advance: (ms) => (pausedBy === null ? match.advance(ms * timeScale) : []),
    submit: (action) => {
      if (pausedBy === null) void match.submit(action);
    },
    get pausedBy() {
      return pausedBy;
    },
    setPaused: (paused) => {
      pausedBy = paused && !match.finished ? match.humanPlayer : null;
      match.halted = pausedBy !== null;
    },
    status: () => (match.humanPlayer < 0 ? t('watching.status') : ''),
    network: () => null,
    leave: () => match.dispose(),
    rematch: rematch === null ? null : 'mine',
    requestRematch: () => rematch?.(),
    dispose: () => match.dispose(),
    watchSteps: (step) => {
      match.onStep = step;
    },
    matchLog: match.fastForwardLog,
    // Seats are dealt onto players, so the setup's seats are not in player order here.
    botLevels: match.state.players.map((p) => match.setups.get(p.id)?.level ?? null),
  };
}

export function networkSession(
  match: NetworkMatch,
  connection: ServerConnection,
  watching = false,
  isHost: () => boolean = () => false,
  hostHere: () => boolean = () => true,
  seats: () => readonly Seat[] = () => [],
  /** The Steam host's invite straight to a player (S3.6); absent for a guest or outside Steam. */
  inviteBack?: (steamId: string) => void,
): Session {
  // Kept until the seats change, since the HUD asks every frame.
  let seen: readonly Seat[] | null = null;
  let away: ReadonlySet<number> = new Set();
  let pictured: { seats: readonly Seat[] | null; version: number; map: Map<number, string> } = {
    seats: null,
    version: -1,
    map: new Map(),
  };
  return {
    get state() {
      if (match.state === null) throw new Error('match has no state yet');
      return match.state;
    },
    get humanPlayer() {
      return watching ? -1 : match.humanPlayer;
    },
    get tickFraction() {
      return match.tickFraction;
    },
    get finished() {
      return match.finished;
    },
    advance: (ms) => match.advance(ms),
    submit: (action) => {
      // The server drops a move made while paused; not sending it saves the trip.
      if (match.pausedBy === null) match.submit(action);
    },
    get pausedBy() {
      return match.pausedBy;
    },
    setPaused: (paused) => match.requestPause(paused),
    canPause: () => match.pausable,
    status: () => '',
    network: () => ({
      latencyMs: connection.latencyMs,
      behind: match.behind,
      desynced: match.desynced,
      link:
        connection.ended === 'host_left'
          ? 'hostLeft'
          : connection.ended === 'server_closed'
            ? 'serverClosed'
            : connection.lost
              ? 'lost'
              : connection.state === 'reconnecting'
                ? 'reconnecting'
                : 'open',
    }),
    takeResynced: () => match.takeResynced(),
    away: () => {
      const now = seats();
      if (now !== seen) {
        seen = now;
        // A bot's seat has no connection and is never away: every bot's card said AWAY
        // online (the S3 bench, 2026-11-09). A person dropped keeps `isBot` false.
        away = new Set(
          now.filter((seat) => !seat.connected && !seat.isBot).map((seat) => seat.playerId),
        );
      }
      return away;
    },
    avatars: () => {
      const now = seats();
      if (now !== pictured.seats || avatarsVersion() !== pictured.version) {
        const map = new Map<number, string>();
        for (const seat of now) {
          const url = avatarUrl(seat.steamId);
          if (url !== null) map.set(seat.playerId, url);
        }
        pictured = { seats: now, version: avatarsVersion(), map };
      }
      return pictured.map;
    },
    ...(inviteBack === undefined
      ? {}
      : {
          invitable: () =>
            !isHost() || match.finished
              ? []
              : seats()
                  .filter(
                    (seat) => !seat.connected && !seat.isBot && typeof seat.steamId === 'string',
                  )
                  .map((seat) => ({ id: seat.steamId as string, name: seat.name })),
          inviteBack,
        }),
    leave: () => connection.close(),
    // The host gone, or the room, nobody will call the next match: the summary keeps only
    // its way back to the menu, where a guest once waited on the button for good.
    get rematch() {
      if (isHost()) return 'mine';
      return hostHere() && connection.state !== 'closed' ? 'host' : null;
    },
    requestRematch: () => connection.send({ type: 'rematch' }),
    watchSteps: (step, replaced) => {
      match.onStep = step;
      match.onReplaced = replaced;
    },
  };
}

/**
 * `?rounds=N`, ignored when it is outside what a host could choose; `&specials=1` plays
 * special towers; `&mutators=suddenDeath,sprint` plays mutators (docs/MUTATORS.md), the whole
 * list ignored when the config refuses it.
 */
export function settingsFromParams(): MatchSettings {
  const rounds = Number(params.get('rounds') ?? DEFAULT_SETTINGS.maxRounds);
  const specials =
    params.get('specials') === null ? {} : { specials: params.get('specials') === '1' };
  const listed = params.get('mutators');
  const mutators = listed === null ? {} : { mutators: listed.split(',').filter((id) => id !== '') };
  const merge = (change: Partial<MatchSettings>): MatchSettings | null =>
    mergeSettings(DEFAULT_SETTINGS, change, SETTING_BOUNDS, defaultConfigBundle.mutators);
  return (
    merge({ maxRounds: rounds, ...specials, ...mutators }) ??
    merge({ maxRounds: rounds, ...specials }) ??
    DEFAULT_SETTINGS
  );
}

/** `&botTower=frost3` and the like: every bot's tower in a match started from the address. */
export function botTowerFromParams(): TowerVariant | null {
  const asked = params.get('botTower');
  return (TOWER_VARIANTS as readonly string[]).includes(asked ?? '')
    ? (asked as TowerVariant)
    : null;
}

/**
 * `&tower=bertha3` and the like, a tower at its cost: the person's tower in a match started
 * from the address.
 */
export function towerFromParams(): TowerVariant | null {
  const asked = params.get('tower');
  return (TOWER_VARIANTS as readonly string[]).includes(asked ?? '')
    ? (asked as TowerVariant)
    : preferredTower();
}
