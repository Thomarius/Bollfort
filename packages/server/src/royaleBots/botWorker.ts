import { Bot, PlanningSlots, takeBotTurns } from '@bollfort/ai';
import type { AiConfig, BotSetup } from '@bollfort/config';
import { HASH_EVERY_TICKS, RoyaleBoards } from '@bollfort/protocol';
import {
  applyAction,
  drainEvents,
  hashMatchState,
  step,
  streamFor,
  type Action,
  type MatchState,
  type Rng,
} from '@bollfort/sim';

import {
  ROYALE_BOTS_VERSION,
  type FromBotWorker,
  type InitMessage,
  type ToBotWorker,
  type TurnMessage,
} from './protocol.js';

interface Held {
  members: number[];
  state: MatchState;
  bots: Bot[];
  rng: Rng;
}

/**
 * The whole of what a battle royale's bots' worker does, with no worker in it (as the versus
 * `BotTable`), so it is tested as it is: a message in, the answer out, or null for none.
 *
 * Each board dealt is rebuilt from its snapshot as a page rebuilds one (`RoyaleBoards`) and its
 * bots made as the room makes them — one a seat, the board's own stream — on this worker's
 * budget alone. The room stays the only authority: this follows what it applied and stepped, and
 * the hashes it answers with say whether it still does.
 */
export class RoyaleBotWorker {
  private game: {
    boards: RoyaleBoards;
    seed: number;
    ai: AiConfig;
    setups: BotSetup[];
    slots: PlanningSlots;
  } | null = null;
  private readonly held = new Map<number, Held>();
  /** The tick the next turn must be for; null until the first. */
  private next: number | null = null;
  private broken = false;

  handle(message: ToBotWorker): FromBotWorker | null {
    if (this.broken) return null;
    if (message.version !== ROYALE_BOTS_VERSION) {
      return this.fail(-1, `protocol ${message.version} is not ${ROYALE_BOTS_VERSION}`);
    }
    try {
      return message.type === 'init' ? this.init(message) : this.turn(message);
    } catch (error) {
      return this.fail(message.type === 'turn' ? message.tick : -1, String(error));
    }
  }

  private init(message: InitMessage): null {
    this.game = {
      boards: new RoyaleBoards(message.game),
      seed: message.game.seed,
      ai: message.ai,
      setups: message.setups,
      slots: new PlanningSlots(message.budget.plansPerTick, message.budget.stepsPerTick),
    };
    this.held.clear();
    this.next = null;
    return null;
  }

  private turn(message: TurnMessage): FromBotWorker {
    const game = this.game;
    if (game === null) return this.fail(message.tick, 'a turn before the game');
    if (this.next !== null && message.tick !== this.next) {
      return this.fail(message.tick, `a turn for tick ${message.tick}, not ${this.next}`);
    }
    for (const id of message.removed) this.held.delete(id);

    let hashes: { board: number; hash: string }[] | undefined;
    if (message.stepped) {
      const after = new Map(message.after.map((a) => [a.board, a.actions]));
      for (const [id, board] of this.held) {
        for (const action of after.get(id) ?? []) {
          const rejection = applyAction(board.state, action);
          if (rejection !== null) {
            return this.fail(message.tick, `board ${id} refused an action: ${rejection}`);
          }
        }
        step(board.state);
        // Nothing reads the boards' events here; left, they would pile up all game.
        drainEvents(board.state);
      }
      if ((message.tick - 1) % HASH_EVERY_TICKS === 0) {
        hashes = [...this.held].map(([board, held]) => ({
          board,
          hash: hashMatchState(held.state),
        }));
      }
    }

    for (const dealt of message.added) {
      const state = game.boards.board({
        type: 'board',
        board: dealt.id,
        kind: dealt.kind,
        members: dealt.members,
        snapshot: dealt.snapshot,
      });
      this.held.set(dealt.id, {
        members: dealt.members,
        state,
        rng: streamFor(game.seed, `royale-bots:${dealt.id}`),
        bots: dealt.members.map(
          (id, seat) => new Bot(seat, game.setups[id] as BotSetup, game.ai, game.slots),
        ),
      });
    }

    const botPlayed = new Set(message.botPlayed);
    const boards: { board: number; actions: Action[] }[] = [];
    for (const [id, held] of this.held) {
      if (held.state.tick !== message.tick) {
        return this.fail(message.tick, `board ${id} is on tick ${held.state.tick}`);
      }
      const actions: Action[] = [];
      for (const { action, rejection } of takeBotTurns(held.state, held.rng, (seat) =>
        botPlayed.has(held.members[seat] as number) ? held.bots[seat] : null,
      )) {
        if (rejection === null) actions.push(action);
      }
      boards.push({ board: id, actions });
    }
    this.next = message.tick + 1;
    return {
      type: 'turns',
      version: ROYALE_BOTS_VERSION,
      tick: message.tick,
      boards,
      ...(hashes === undefined ? {} : { hashes }),
    };
  }

  /** Once failed, a worker says nothing more: its boards are the room's from then on. */
  private fail(tick: number, message: string): FromBotWorker {
    this.broken = true;
    return { type: 'failed', version: ROYALE_BOTS_VERSION, tick, message };
  }
}
