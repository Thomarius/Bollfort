import type { BoardKind } from '@bollfort/royale';
import { RoyaleBoards, type ServerMessage } from '@bollfort/protocol';
import {
  applyAction,
  drainEvents,
  hashMatchState,
  step,
  type Action,
  type MatchEvent,
  type MatchState,
} from '@bollfort/sim';

import { CATCH_UP_MARGIN_TICKS } from '../net/networkMatch.js';
import type { ServerConnection } from '../net/connection.js';

type Standings = Extract<ServerMessage, { type: 'standings' }>;
type Game = Extract<ServerMessage, { type: 'royale' }>;

/** A board as those told of its steps see it. */
export interface BoardView {
  readonly id: number;
  readonly kind: BoardKind;
  readonly members: readonly number[];
}

/** A board this page plays or is about to: its state and the commits not yet played. */
interface Played {
  id: number;
  kind: BoardKind;
  members: number[];
  state: MatchState;
  confirmed: number;
  buffered: Map<number, Action[]>;
  hash: { tick: number; hash: string } | null;
  /** A waiting board's events, kept for when it is shown. */
  events: MatchEvent[];
  /**
   * Brought by a change of whom a spectator watches (protocol 61): swapped in at once, the camera
   * cut to it, rather than at a move's moment.
   */
  cut: boolean;
}

/**
 * A battle royale as a page plays it (docs/BATTLE_ROYALE.md §4, BR6), against a room on a server
 * or in this computer's rooms' worker alike: the person's board, from the snapshot each `board`
 * message brings and the commits after it, played as a versus match's are — never ahead of what
 * the room has confirmed, a backlog caught up at once. A board the person is moved onto waits
 * (`pending`), played ahead as its commits come, until the screen takes it (`takeBoard`), so the
 * screen finishes its move in on the island before the board under it changes (§6.2).
 */
export class RoyaleClient {
  game: Game | null = null;
  boards: RoyaleBoards | null = null;
  /**
   * The newest standings the room sent. Sent at the last resolution, their outs and the game's end
   * take effect only at their `release` (§9.3), the leaderboard shown until then: `standings` is
   * what is in effect.
   */
  latest: Standings | null = null;
  /** The standings before the newest, in effect until the newest's release; null for none. */
  earlier: Standings | null = null;
  /**
   * Every round's standings heard, oldest first, a round's last word kept: the results' rank chart
   * and highlights at the end (BATTLE_ROYALE §12). A page come back mid-game has those since.
   */
  readonly history: Standings[] = [];
  /** The tick of the board shown as the newest standings came: a page come back mid-moment. */
  latestAt = 0;
  /** Bumped at every word of the standings and as the newest take effect, for whoever draws them. */
  version = 0;
  /** Whether the newest standings were in effect at the last look. */
  private inEffectSeen = true;
  /** Out of step with the room more often than a rejoin mends. */
  desynced = false;
  /** Out, the player of the game watched (BATTLE_ROYALE §8); null while in, or none chosen. */
  following: number | null = null;
  /** A change of whom is watched asked, its board not yet come. */
  private switching = false;
  private shown: Played | null = null;
  private pending: Played | null = null;
  private events: MatchEvent[] = [];
  private accumulatorMs = 0;
  private resyncing = false;
  private resyncs = 0;
  /** The round this page last said it was ready for its battlefield in; said again on a rejoin. */
  private saidReady: number | null = null;
  /** A hand-over's parts as they come (protocol 65), for the successor's page. */
  private parts: string[] = [];
  /**
   * The room's save once its parts are whole, for the page to pass to its app (BATTLE_ROYALE
   * §11.5), until taken (`takeHandover`).
   */
  private handover: string | null = null;
  /** Where the room went, as `royaleMoved` said, until the page has moved (`takeMove`). */
  private moved: { code: string; host: string } | null = null;
  /**
   * Told every step of every board this page plays, the waiting one's as it is played ahead, with
   * that step's events: the Steam achievements' detector (STEAM_ACHIEVEMENTS §4.4).
   */
  onStep: ((board: BoardView, state: MatchState, events: readonly MatchEvent[]) => void) | null =
    null;
  /** Told the standings in effect each time they change (`version`), for the same. */
  onStandings: ((standings: Standings) => void) | null = null;
  private versionTold = -1;

  constructor(
    private readonly connection: ServerConnection,
    private readonly resyncLimit = 3,
  ) {}

  get you(): number {
    return this.game?.you ?? -1;
  }

  get ready(): boolean {
    return this.game !== null && this.shown !== null;
  }

  get state(): MatchState {
    if (this.shown === null) throw new Error('royale: no board yet');
    return this.shown.state;
  }

  get kind(): BoardKind {
    return this.shown?.kind ?? 'home';
  }

  get members(): readonly number[] {
    return this.shown?.members ?? [];
  }

  /** Whose side the board is seen from: the person's, or out, the player they watch. */
  get viewer(): number {
    return this.following ?? this.you;
  }

  get humanPlayer(): number {
    return Math.max(0, this.members.indexOf(this.viewer));
  }

  /** The board shown's id, or -1 before any: for the transport suite to check it against the room's. */
  get boardId(): number {
    return this.shown?.id ?? -1;
  }

  /** Times the page rejoined for being out of step with the room. */
  get resyncCount(): number {
    return this.resyncs;
  }

  get pendingBoard(): Played | null {
    return this.pending;
  }

  /** Whether the newest standings are in effect: no release pending, or the board past it. */
  get inEffect(): boolean {
    const release = this.latest?.release ?? null;
    return release === null || this.shown === null || this.shown.state.tick >= release;
  }

  /**
   * The standings in effect (§9.3): the newest once their release is past; before it the ones
   * they followed — or, for a page come back mid-moment with no earlier, the newest without this
   * round's outs and winner.
   */
  get standings(): Standings | null {
    const latest = this.latest;
    if (latest === null || this.inEffect) return latest;
    if (this.earlier !== null) return { ...this.earlier, next: latest.next };
    return {
      ...latest,
      winner: null,
      players: latest.players.map((p) =>
        p.out !== null && p.out.round === latest.round ? { ...p, out: null, place: null } : p,
      ),
    };
  }

  /** Out, or the game over: nothing more for the person to play. */
  get finished(): boolean {
    return this.over || this.out;
  }

  /**
   * The person out of the game, spectating while it goes on. In duos once their team is out: a
   * partner out alone watches the other from the team's own boards, as one of its members (§8.4).
   */
  get out(): boolean {
    const players = this.standings?.players;
    if (players === undefined) return false;
    return this.teammates(this.you).every((id) => (players[id]?.out ?? null) !== null);
  }

  /** Teams of two (BATTLE_ROYALE §8): the game's players carry their teams. */
  get duos(): boolean {
    return this.game?.players.some((p) => p.team !== undefined) ?? false;
  }

  /** In duos, a player's team; undefined in Solo. */
  teamOf(player: number): number | undefined {
    return this.game?.players[player]?.team;
  }

  /** A player and their partner, by id, in the team's order; the player alone in Solo. */
  teammates(player: number): number[] {
    const team = this.teamOf(player);
    if (team === undefined) return [player];
    const players = this.game?.players ?? [];
    return players.flatMap((p, id) => (p.team === team ? [id] : []));
  }

  /** The game over: nobody left to watch. */
  get over(): boolean {
    const winner = this.standings?.winner;
    return winner !== null && winner !== undefined;
  }

  get tickFraction(): number {
    const tickMs = this.tickMs();
    return Math.min(1, this.accumulatorMs / tickMs);
  }

  /**
   * Out, and the board shown still the person's own: the room took it down at the release and
   * sends no more of it, so its tick stands still until they watch someone.
   */
  get takenDown(): boolean {
    return this.out && this.members.includes(this.you);
  }

  /** The board's clock in ticks, running on by the page's time once the board is taken down. */
  get clock(): number {
    const past = this.takenDown ? this.accumulatorMs / this.tickMs() : this.tickFraction;
    return this.state.tick + past;
  }

  private tickMs(): number {
    return 1000 / (this.shown?.state.ruleset.tickRateHz ?? 30);
  }

  receive(message: ServerMessage): void {
    switch (message.type) {
      case 'royale':
        if (this.game?.seed !== message.seed) this.boards = new RoyaleBoards(message);
        this.game = message;
        return;
      case 'board': {
        if (this.boards === null) return;
        const played: Played = {
          id: message.board,
          kind: message.kind,
          members: [...message.members],
          state: this.boards.board(message),
          confirmed: message.snapshot.tick - 1,
          buffered: new Map(),
          hash: null,
          events: [],
          cut: this.switching,
        };
        if (this.following !== null && message.members.includes(this.following)) {
          this.switching = false;
        }
        // The board shown sent again, or whichever board a rejoin brings: it replaces the one
        // shown. Any other is the next one.
        // A spectator's switch always waits to be swapped in, even onto the board shown: the
        // screen measures it again from the new player's side, colours and sound.
        const same = this.shown?.id === played.id && !played.cut;
        if (this.shown === null || this.resyncing || same) {
          this.shown = played;
          this.resyncing = false;
          this.accumulatorMs = 0;
        } else this.pending = played;
        return;
      }
      case 'commit': {
        const board = this.pending ?? this.shown;
        if (board === null) return;
        board.buffered.set(message.tick, message.actions);
        board.confirmed = Math.max(board.confirmed, message.tick);
        if (message.hash !== undefined) board.hash = { tick: message.tick, hash: message.hash };
        return;
      }
      case 'standings': {
        // Sent again at the game's end with nothing new but the release gone: the same round's.
        if (this.latest !== null && this.latest.round !== message.round) this.earlier = this.latest;
        // The same standings sent again — a rejoin, or the room moved to its new host (§11.5) —
        // were heard when they first came: the leaderboard plays on rather than jumping to its end.
        const again =
          this.latest !== null &&
          this.latest.round === message.round &&
          this.latest.release === message.release;
        this.latest = message;
        if (this.history.at(-1)?.round === message.round) this.history.pop();
        this.history.push(message);
        // Before any board (a page come back), as late as can be: nothing of it is animated.
        if (!again) this.latestAt = this.shown?.state.tick ?? Number.MAX_SAFE_INTEGER;
        this.inEffectSeen = this.inEffect;
        this.version++;
        return;
      }
      case 'welcome':
        // Back in a room, the same or the one it moved to: ready said again, since what was said
        // as the old room froze came after its save and is lost there (§11.5).
        if (this.game !== null && this.saidReady !== null) {
          this.connection.send({ type: 'royaleReady', round: this.saidReady });
        }
        return;
      case 'royaleHandover':
        if (message.part === 0) this.parts = [];
        if (message.part !== this.parts.length) return;
        this.parts.push(message.data);
        if (this.parts.length === message.parts) {
          this.handover = this.parts.join('');
          this.parts = [];
        }
        return;
      case 'royaleMoved':
        this.moved = { code: message.code, host: message.host };
        return;
      default:
        return;
    }
  }

  /** The room's save, whole, once: for the page to pass to its app (§11.5). */
  takeHandover(): string | null {
    const save = this.handover;
    this.handover = null;
    return save;
  }

  /** Where the room went, once: for the page to follow it (§11.5). */
  takeMove(): { code: string; host: string } | null {
    const moved = this.moved;
    this.moved = null;
    return moved;
  }

  /** Answers the room's offer: this page's app runs the game now, or could not (§11.5). */
  answerHandover(ok: boolean): void {
    this.connection.send({ type: 'handoverReady', ok });
  }

  /** The page ready for its next battlefield in this round, its looks made (protocol 60). */
  sayReady(round: number): void {
    this.saidReady = round;
    this.connection.send({ type: 'royaleReady', round });
  }

  /**
   * Out, watch this player still in (protocol 61): the room sends their board as it stands, which
   * waits as a move's board does, to be cut to at once. Nobody else is sent anything.
   */
  follow(player: number): void {
    if (!this.out || this.over || player === this.following) return;
    this.following = player;
    this.switching = true;
    this.connection.send({ type: 'follow', player });
  }

  /** The person's move, on the board they are on; none while being moved. */
  submit(action: Action): void {
    if (this.pending !== null || this.finished) return;
    // The coordinator's alone, never a page's (protocol 64): the server would not parse it.
    if (action.kind === 'royale_release') return;
    this.connection.send({ type: 'action', action });
  }

  /** The waiting board made the shown one; its events so far come with the next `advance`. */
  takeBoard(): boolean {
    const pending = this.pending;
    if (pending === null) return false;
    this.pending = null;
    this.shown = pending;
    this.events.push(...pending.events);
    pending.events = [];
    this.accumulatorMs = 0;
    return true;
  }

  advance(elapsedMs: number): MatchEvent[] {
    const shown = this.shown;
    if (shown !== null && !this.resyncing) {
      this.accumulatorMs += Math.min(elapsedMs, 250);
      const tickMs = this.tickMs();
      const behind = Math.max(0, shown.confirmed + 1 - shown.state.tick);
      let budget = Math.max(
        Math.floor(this.accumulatorMs / tickMs),
        behind - CATCH_UP_MARGIN_TICKS,
      );
      while (budget > 0 && shown.state.tick <= shown.confirmed) {
        if (!this.play(shown, this.events)) break;
        this.accumulatorMs = Math.max(0, this.accumulatorMs - tickMs);
        budget--;
      }
    }
    // A waiting board is played as far as confirmed: nothing of it is shown yet.
    const pending = this.pending;
    if (pending !== null && !this.resyncing) {
      while (pending.state.tick <= pending.confirmed) {
        if (!this.play(pending, pending.events)) break;
      }
    }
    // The newest standings taking effect as the board passes their release.
    const inEffect = this.inEffect;
    if (inEffect !== this.inEffectSeen) {
      this.inEffectSeen = inEffect;
      this.version++;
    }
    const standings = this.standings;
    if (this.onStandings !== null && this.version !== this.versionTold && standings !== null) {
      this.versionTold = this.version;
      this.onStandings(standings);
    }
    const events = this.events;
    this.events = [];
    return events;
  }

  /** One confirmed tick of a board; false where its hash disagreed and a rejoin is asked. */
  private play(board: Played, into: MatchEvent[]): boolean {
    const state = board.state;
    const actions = board.buffered.get(state.tick);
    if (actions !== undefined) {
      for (const action of actions) applyAction(state, action);
      board.buffered.delete(state.tick);
    }
    const tick = state.tick;
    step(state);
    const events = drainEvents(state);
    into.push(...events);
    this.onStep?.(board, state, events);
    if (board.hash !== null && board.hash.tick === tick) {
      const wrong = hashMatchState(state) !== board.hash.hash;
      board.hash = null;
      if (wrong) {
        this.resync();
        return false;
      }
    }
    return true;
  }

  /** Out of step with the room: rejoined for its board while the limit allows. */
  private resync(): void {
    if (this.resyncs >= this.resyncLimit) {
      this.desynced = true;
      return;
    }
    this.resyncs++;
    this.resyncing = true;
    this.pending = null;
    this.connection.rejoin();
  }
}
