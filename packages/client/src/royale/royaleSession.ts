import { defaultConfigBundle } from '@bollfort/config';
import type { BoardKind } from '@bollfort/royale';
import { ticksFor, type MatchEvent, type MatchState } from '@bollfort/sim';

import { islandBox, type TileBox } from '../islandZoom.js';
import type { Session } from '../session.js';
import type { NetworkReading } from '../network.js';
import type { ServerConnection } from '../net/connection.js';
import type { RoyaleClient, BoardView } from './royaleClient.js';
import { boardPalette, type BoardPalette } from './colours.js';
import { standingsFor, type StandingPlayer, type Standings } from './standings.js';
import { leaderboardRows } from './leaderboard.js';
import { royaleResults, type RoyaleResults } from './results.js';
import type { LeaderboardShown } from './royaleLeaderboard.js';
import type { Spectating } from './royaleHud.js';
import { firstToFollow, peopleStillIn } from './spectating.js';

/**
 * What the match screen asks of a battle royale beyond any match (docs/BATTLE_ROYALE.md §6): the
 * board shown and the one waiting to be swapped in, the colours of each board's players, the own
 * board's shape for the camera's moves, and the standings.
 */
export interface RoyaleSession {
  readonly kind: BoardKind;
  readonly pendingKind: BoardKind | null;
  /** The board waiting for the screen, for its looks to be made before it is swapped in. */
  readonly pendingState: MatchState | null;
  /**
   * The board after the one shown, as soon as it is known: its key (its players), laid out with
   * nothing on it, and its colours — for its looks to be made ahead, a little each frame.
   */
  next(): { key: string; state: MatchState; palette: BoardPalette } | null;
  /** The key of the board waiting to be swapped in, as `next` names it; null for none. */
  readonly pendingKey: string | null;
  /**
   * The waiting board brought by a change of whom is watched (§8): swapped in at once, the
   * camera cut to it, never at a move's moment.
   */
  readonly pendingCut: boolean;
  /** The waiting board swapped in, `Session.state` and `humanPlayer` its from now. */
  takeBoard(): boolean;
  /**
   * The colours of the board shown, or of the waiting one: the person's always the first, so their
   * island looks the same on every board (the user's, 2026-12-06), the others the next ones in seat
   * order; in duos by team, the person's team's family the first (`boardPalette`).
   */
  palette(pending?: boolean): BoardPalette;
  /**
   * The person's own board as every one of them is: its size, and their island on it — in duos
   * the pair's, both islands, which the camera holds through a swap (§8.2).
   */
  readonly home: { width: number; height: number; box: TileBox };
  /** The seats of the viewer's team on the board shown: the viewer's alone in Solo. */
  readonly team: readonly number[];
  /** The person's number in the game. */
  readonly you: number;
  /** Out, with the game going on: watching a player still in (BATTLE_ROYALE §8). */
  readonly out: boolean;
  /**
   * Out, whom is watched and whether the host is warned on leaving; null while in, once over, and
   * until the end card's Watch is pressed. Watching someone is kept up as they go out, by
   * `firstToFollow`.
   */
  spectating(): Spectating | null;
  /** Out, watch this player still in instead. */
  follow(player: number): void;
  /** Out, the end card's Watch pressed: spectating begins. */
  watchNow(): void;
  /** The game's players out, by the standings. */
  outPlayers(): number[];
  /** The person and, in duos, their partner. */
  readonly partners: readonly number[];
  /** The game's player in each seat of the board shown. */
  readonly members: readonly number[];
  /** The page ready for its next battlefield, its looks made, in this round (BR7). */
  ready(round: number): void;
  standings(): Standings;
  /**
   * The leaderboard between build and cannon phase (§9.4), from `leadMs` after the last
   * resolution through the cannon phase's banner after the release, fading over its second half,
   * by the board's clock; null at any other time.
   */
  leaderboard(): LeaderboardShown | null;
  /**
   * The person's board resolved and held, the others still building, the leaderboard not yet come:
   * "Waiting for the other islands…" (§9.6).
   */
  waiting(): boolean;
  /** Bumped as the standings change: every round resolved, and the end. */
  readonly version: number;
  /** The game over, its end in effect: the results, and the winner's celebration (§12). */
  readonly over: boolean;
  /** The results once the game is over, from every round's standings heard; null before. */
  results(): RoyaleResults | null;
  /**
   * The Steam achievements' detector (STEAM_ACHIEVEMENTS §4.4) told every step of every board the
   * page plays and the standings in effect as they change, from now on; with the game as it
   * began, or false before the game is known.
   */
  watch(observer: RoyaleObserver): boolean;
}

/** What `RoyaleSession.watch` tells. */
export interface RoyaleObserver {
  /** The game: the person, its players, the rounds before the first cut. */
  begin(table: {
    you: number;
    players: readonly { isBot: boolean; team?: number | undefined }[];
    graceRounds: number;
  }): void;
  step(board: BoardView, state: MatchState, events: readonly MatchEvent[]): void;
  standings(standings: StandingsMessage): void;
}

type StandingsMessage = NonNullable<RoyaleClient['latest']>;

/**
 * A battle royale as the match screen plays it (BR6): against a room on a server, or in this
 * computer's rooms' worker, through a `RoyaleClient` either way. `network` is the connection's
 * reading for the badge, online; none on this computer.
 */
export function royaleSession(
  client: RoyaleClient,
  connection: ServerConnection,
  network: () => NetworkReading | null = () => null,
  onLeave: () => void = () => {},
  host: () => boolean = () => false,
): Session {
  const first = client.state;
  const teamSeats = (): number[] => {
    const mates = client.teammates(client.viewer);
    return client.members.flatMap((id, seat) => (mates.includes(id) ? [seat] : []));
  };
  const box = teamBox(first, teamSeats());
  if (box === null) throw new Error('royale: the person has no island');
  const home = { width: first.width, height: first.height, box };
  const teamOf = client.duos ? (id: number): number | undefined => client.teamOf(id) : null;
  let preview: { key: string; state: MatchState } | null = null;
  // Going out is held under the end card until Watch is pressed (the users' tests, 2026-12-08 and
  // 2026-12-14): a hold of four seconds ran out under the leaderboard, which covers the card, and
  // the view cut to someone else's board with no word of why.
  let watchNow = false;
  // Worked out once, as the game ends: the history no longer changes.
  let results: { version: number; results: RoyaleResults | null } | null = null;
  const royale: RoyaleSession = {
    get kind() {
      return client.kind;
    },
    get pendingKind() {
      return client.pendingBoard?.kind ?? null;
    },
    get pendingState() {
      return client.pendingBoard?.state ?? null;
    },
    get pendingKey() {
      return client.pendingBoard?.members.join(',') ?? null;
    },
    get pendingCut() {
      return client.pendingBoard?.cut ?? false;
    },
    // Out, the boards to come are the watched player's, from their side.
    next: () => {
      if (client.over || client.boards === null) return null;
      if (client.out && client.following === null) return null;
      const viewer = client.viewer;
      const members =
        client.kind === 'battlefield'
          ? client.teammates(viewer)
          : (client.standings?.next?.find((g) => g.includes(viewer)) ?? null);
      if (members === null) return null;
      const key = members.join(',');
      if (preview?.key !== key) {
        const state = client.boards.preview(members);
        if (state === null) return null;
        preview = { key, state };
      }
      return { key, state: preview.state, palette: boardPalette(members, viewer, teamOf) };
    },
    takeBoard: () => client.takeBoard(),
    palette: (pending = false) =>
      boardPalette(
        (pending ? client.pendingBoard?.members : null) ?? client.members,
        client.viewer,
        teamOf,
      ),
    home,
    get team() {
      return teamSeats();
    },
    get you() {
      return client.you;
    },
    get members() {
      return client.members;
    },
    get out() {
      return client.out && !client.over;
    },
    spectating: () => {
      if (!client.out || client.over) return null;
      // The last board held under the end card, saying why, until the person asks to watch.
      if (!watchNow) return null;
      const game = client.game;
      const players = (game?.players ?? []).map((p, id) => ({
        id,
        isBot: p.isBot,
        out: client.standings?.players[id]?.out ?? null,
      }));
      // Nobody watched yet, or the one watched gone out: the next by the user's order.
      const following = client.following;
      if (following === null || players[following]?.out !== null) {
        const next = firstToFollow(
          royale.standings().ranking,
          players,
          game?.nemesis ?? null,
          client.you,
        );
        if (next !== null) client.follow(next);
      }
      return {
        following: client.following,
        host: host(),
        people: peopleStillIn(players, client.you),
      };
    },
    follow: (player) => client.follow(player),
    watchNow: () => {
      watchNow = true;
    },
    outPlayers: () =>
      (client.standings?.players ?? []).flatMap((p, id) => (p.out === null ? [] : [id])),
    get partners() {
      return client.teammates(client.you);
    },
    // Out, nobody waits for this page (the room's `mayRegroup`), so it says nothing.
    ready: (round) => {
      if (!client.out) client.sayReady(round);
    },
    leaderboard: () => {
      const latest = client.latest;
      const game = client.game;
      const timing = game?.royale.standings ?? null;
      if (latest === null || latest.release === null || game === null || timing === null) {
        return null;
      }
      // The end card stands until Watch or Back: a later round's leaderboard does not cover it.
      if (client.takenDown && !client.inEffect) return null;
      const state = client.state;
      const rate = state.ruleset.tickRateHz;
      const grace = latest.round <= game.royale.graceRounds;
      const showTicks = Math.ceil(((grace ? timing.graceShowMs : timing.showMs) * rate) / 1000);
      const start = latest.release - showTicks;
      const now = client.clock;
      // Kept through the cannon phase's banner, which begins at the release, fading out over its
      // second half (the users' play, 2026-12-08); a game decided ends at the release, as its end
      // screen follows.
      const banner =
        latest.winner === null ? ticksFor(state.ruleset.phases.transitionBannerMs, rate) : 0;
      const fadeFrom = latest.release + banner / 2;
      const end = latest.release + banner;
      if (now < start || now >= end) return null;
      const opacity = now < fadeFrom ? 1 : Math.max(0, (end - now) / (end - fadeFrom));
      return {
        board: leaderboardRows(
          client.earlier === null ? null : playersOf(client.earlier.players),
          playersOf(latest.players),
          client.you,
          latest.round,
          game.seed,
          game.royale,
        ),
        round: latest.round,
        elapsedMs: ((now - start) * 1000) / rate,
        // Come back after it began: the final state, not the animation from the middle.
        animate: client.latestAt <= start,
        opacity,
      };
    },
    waiting: () => {
      // Out, nobody waits for this page, nor it for them: the end card stands alone.
      if (client.over || client.out) return false;
      const state = client.state;
      if (!state.royaleHeld) return false;
      const latest = client.latest;
      return latest === null || latest.release === null || latest.round !== state.round;
    },
    standings: () => {
      const game = client.game;
      const said = client.standings;
      const players = playersOf(said?.players ?? []);
      return standingsFor(
        players,
        client.you,
        client.state.round,
        game?.seed ?? 0,
        game?.royale ?? defaultConfigBundle.royale,
        said?.winner !== null && said?.winner !== undefined,
        game?.nemesis ?? null,
      );
    },
    get version() {
      return client.version;
    },
    get over() {
      return client.over;
    },
    results: () => {
      if (!client.over) return null;
      if (results?.version !== client.version) {
        const game = client.game;
        results = {
          version: client.version,
          results: royaleResults(
            client.history.map((h) => ({ round: h.round, players: playersOf(h.players) })),
            new Set((game?.players ?? []).flatMap((p, id) => (p.isBot ? [id] : []))),
            client.you,
            game?.seed ?? 0,
            game?.royale ?? defaultConfigBundle.royale,
          ),
        };
      }
      return results.results;
    },
    watch: (observer) => {
      const game = client.game;
      if (game === null) return false;
      observer.begin({
        you: game.you,
        players: game.players,
        graceRounds: game.royale.graceRounds,
      });
      client.onStep = (board, state, events) => observer.step(board, state, events);
      client.onStandings = (standings) => observer.standings(standings);
      return true;
    },
  };
  /** The game's players as the standings read them, by what a standings message says of each. */
  function playersOf(said: readonly StandingsEntry[]): StandingPlayer[] {
    return (client.game?.players ?? []).map((p, id) => {
      const s = said[id];
      return {
        id,
        name: p.name,
        score: s?.score ?? 0,
        lastPoints: s?.lastPoints ?? 0,
        out: s?.out ?? null,
        place: s?.place ?? null,
        ...(p.team === undefined ? {} : { team: p.team }),
      };
    });
  }
  // No pause in a battle royale (the user's): its menu opens over a game that goes on.
  return {
    get state() {
      return client.state;
    },
    get humanPlayer() {
      return client.humanPlayer;
    },
    get tickFraction() {
      return client.tickFraction;
    },
    get finished() {
      return client.finished;
    },
    advance: (ms) => client.advance(ms),
    submit: (action) => client.submit(action),
    pausedBy: null,
    setPaused: () => {},
    canPause: () => false,
    status: () => '',
    network,
    leave: () => {
      connection.close();
      onLeave();
    },
    rematch: null,
    requestRematch: () => {},
    royale,
  };
}

/** One player's line of a standings message. */
type StandingsEntry = NonNullable<RoyaleClient['latest']>['players'][number];

/** The tiles of these seats' islands together: the pair's in duos, an island alone in Solo. */
export function teamBox(state: MatchState, seats: readonly number[]): TileBox | null {
  let box: TileBox | null = null;
  for (const seat of seats) {
    const own = islandBox(state, state.players[seat]?.islandId ?? -1);
    if (own === null) continue;
    box =
      box === null
        ? own
        : {
            minX: Math.min(box.minX, own.minX),
            minY: Math.min(box.minY, own.minY),
            maxX: Math.max(box.maxX, own.maxX),
            maxY: Math.max(box.maxY, own.maxY),
          };
  }
  return box;
}

/** The players' and levels' defaults of a battle royale started from the address. */
export const ROYALE_DEFAULTS = defaultConfigBundle.royale.room;
