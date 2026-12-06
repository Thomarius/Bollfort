import {
  defaultConfigBundle,
  type Personality,
  type RoyaleConfig,
  type Ruleset,
  type TowerVariant,
} from '@bollfort/config';
import {
  Bot,
  PlanningSlots,
  botName,
  dealPersonalities,
  drawnSpecial,
  takeBotTurns,
} from '@bollfort/ai';
import { Royale, type Board, type BoardKind, type RoyalePlayer } from '@bollfort/royale';
import {
  applyAction,
  streamFor,
  type Action,
  type MatchEvent,
  type MatchState,
  type Rng,
} from '@bollfort/sim';

/**
 * A battle royale on this computer, against bots (docs/BATTLE_ROYALE.md §6.3, BR5): the
 * coordinator and every bot in the page, the person player 0 of the game. It plays exactly as a
 * room does (`RoyaleRoom`): each board's bots in turn order on one planning budget for the game,
 * the person's moves on the board they are on, then every board stepped.
 *
 * The match screen sees one board, the person's: `state` is it, and when the person is moved —
 * onto a battlefield, or home after one — the new board waits (`pending`) until the screen takes
 * it (`takeBoard`), its events kept for then, so the screen can finish the camera's move in on the
 * island before the board under it changes (§6.2). Bots on the page's thread for now; in workers
 * with the offline game's lobby (BR6).
 */

export interface RoyaleOptions {
  seed: number;
  /** Players in all, the person among them. */
  players: number;
  /** The range each bot's level is drawn from, uniformly. */
  levels: { min: number; max: number };
  name: string;
  /** The person's tower, where the rules play them. */
  special: TowerVariant | null;
  ruleset?: Ruleset;
  royale?: RoyaleConfig;
}

/** A board the person is moved onto, waiting for the screen. */
interface Pending {
  board: Board;
  events: MatchEvent[];
}

export class LocalRoyale {
  readonly game: Royale;
  /** The person's number in the game. */
  readonly you = 0;
  readonly levels: readonly number[];
  readonly config: RoyaleConfig;
  private board: Board;
  private pending: Pending | null = null;
  private readonly tables = new Map<number, { bots: Bot[]; rng: Rng }>();
  private readonly slots: PlanningSlots;
  private readonly setups: { level: number; personality: Personality }[];
  private readonly tickMs: number;
  private accumulator = 0;
  private queued: Action[] = [];
  private events: MatchEvent[] = [];
  /** Bumped at every resolution and the end, for whoever draws the standings. */
  version = 0;

  constructor(options: RoyaleOptions) {
    const bundle = defaultConfigBundle;
    this.config = options.royale ?? bundle.royale;
    const ruleset = options.ruleset ?? bundle.ruleset;
    const seed = options.seed;
    const count = Math.max(2, options.players);
    const isBot = Array.from({ length: count }, (_, id) => id !== this.you);
    const personalities = dealPersonalities(seed, isBot);
    const levelRng = streamFor(seed, 'royale-levels');
    const span = options.levels.max - options.levels.min + 1;
    this.levels = isBot.map((bot) =>
      bot ? options.levels.min + levelRng.nextInt(span) : options.levels.max,
    );
    this.setups = this.levels.map((level, id) => ({
      level,
      personality: personalities[id] as Personality,
    }));
    const entrants = isBot.map((bot, id) => ({
      name: bot ? botName(seed, id - 1, bundle.ai.names, [options.name]) : options.name,
      isBot: bot,
      special: !ruleset.specials.enabled
        ? null
        : bot
          ? drawnSpecial(seed, id, ruleset.specials)
          : options.special,
    }));
    this.game = new Royale({
      seed,
      ruleset,
      terrainConfig: bundle.terrain,
      royale: this.config,
      entrants,
    });
    this.slots = new PlanningSlots(
      this.config.planning.plansPerTick,
      this.config.planning.stepsPerTick,
    );
    for (const board of this.game.boards) this.seat(board);
    this.board = this.game.seatOf(this.you)?.board as Board;
    this.tickMs = 1000 / this.game.ruleset.tickRateHz;
  }

  /** The board the screen shows: the person's, or the last they were on. */
  get state(): MatchState {
    return this.board.state;
  }

  get kind(): BoardKind {
    return this.board.kind;
  }

  /** The person's number on the board shown. */
  get humanPlayer(): number {
    return Math.max(0, this.board.members.indexOf(this.you));
  }

  /** The game's player in each of the shown board's seats. */
  get members(): readonly number[] {
    return this.board.members;
  }

  get players(): readonly RoyalePlayer[] {
    return this.game.players;
  }

  /** Out, or the game over: nothing more for the person to play. */
  get finished(): boolean {
    return this.game.finished || this.game.players[this.you]?.out !== null;
  }

  get tickFraction(): number {
    return Math.min(1, this.accumulator / this.tickMs);
  }

  /** The board waiting for the screen, and its members, or null. */
  get pendingBoard(): { state: MatchState; members: readonly number[] } | null {
    const board = this.pending?.board;
    return board === undefined ? null : { state: board.state, members: board.members };
  }

  /**
   * The board the person goes to next, as soon as it is known, laid out with nothing on it: the
   * next battlefield once the round before is resolved, home through a battle. For the screen to
   * make its looks in good time (docs/BATTLE_ROYALE.md §6.2). Null once out or over.
   */
  get next(): { key: string; members: readonly number[]; state: MatchState } | null {
    if (this.finished) return null;
    // The board after the one shown: a battlefield waiting to be taken is the next one still.
    const members =
      this.board.kind === 'battlefield'
        ? [this.you]
        : (this.game.nextBattlefields?.find((g) => g.includes(this.you)) ?? null);
    if (members === null) return null;
    const key = members.join(',');
    if (this.preview?.key !== key) {
      this.preview = { key, members, state: this.game.preview(members) };
    }
    return this.preview;
  }

  private preview: { key: string; members: readonly number[]; state: MatchState } | null = null;

  /** The kind of the board waiting for the screen, or null. */
  get pendingKind(): BoardKind | null {
    return this.pending?.board.kind ?? null;
  }

  /** The waiting board made the shown one; its events so far come with the next `advance`. */
  takeBoard(): boolean {
    const pending = this.pending;
    if (pending === null) return false;
    this.pending = null;
    this.board = pending.board;
    this.events.push(...pending.events);
    return true;
  }

  submit(action: Action): void {
    if (this.pending !== null || this.finished) return;
    this.queued.push({ ...action, player: this.humanPlayer });
  }

  advance(elapsedMs: number): MatchEvent[] {
    if (!this.finished) {
      this.accumulator += Math.min(elapsedMs, 250);
      while (this.accumulator >= this.tickMs && !this.finished) {
        this.accumulator -= this.tickMs;
        this.tick();
      }
    }
    const events = this.events;
    this.events = [];
    return events;
  }

  private seat(board: Board): void {
    this.tables.set(board.id, {
      rng: streamFor(this.game.seed, `royale-bots:${board.id}`),
      bots: board.members.map(
        (id, playerId) =>
          new Bot(
            playerId,
            this.setups[id] as { level: number; personality: Personality },
            defaultConfigBundle.ai,
            this.slots,
          ),
      ),
    });
  }

  private tick(): void {
    const game = this.game;
    for (const board of game.boards) {
      const table = this.tables.get(board.id);
      if (table === undefined) continue;
      takeBotTurns(board.state, table.rng, (p) =>
        board.members[p] === this.you ? null : table.bots[p],
      );
    }
    // The person's moves on their board as it now is: one being moved waits for the screen.
    const where = game.seatOf(this.you);
    if (where !== null && where.board === this.board) {
      for (const action of this.queued) applyAction(where.board.state, action);
    }
    this.queued = [];

    const result = game.step();
    for (const id of result.removed) this.tables.delete(id);
    for (const board of result.added) this.seat(board);
    if (result.resolved !== null || game.finished) this.version++;

    const now = game.seatOf(this.you)?.board ?? null;
    const shown = this.pending?.board ?? this.board;
    const events = result.events.get(shown.id) ?? [];
    if (this.pending === null) this.events.push(...events);
    else this.pending.events.push(...events);
    if (now !== null && now !== shown) {
      this.pending = { board: now, events: [...(result.events.get(now.id) ?? [])] };
    }
  }
}
