import type { RoyaleConfig } from '@bollfort/config';
import {
  buildBoard,
  dealOrientations,
  generateIsland,
  type GeneratedIsland,
  type MatchState,
  type Orientation,
} from '@bollfort/sim';

import type { ServerMessage } from './messages.js';
import { applySnapshot, type Snapshot } from './snapshot.js';

type RoyaleMessage = Extract<ServerMessage, { type: 'royale' }>;
type BoardMessage = Extract<ServerMessage, { type: 'board' }>;

/**
 * A battle royale's boards as a page rebuilds them (docs/BATTLE_ROYALE.md §4, BR4): the island
 * once from the seed, each player's mirroring, and for every board its terrain laid out from its
 * members — nothing of it on the wire — with the snapshot over it, as a versus page lays a
 * snapshot over the match `createMatch` makes from the seed.
 */
export class RoyaleBoards {
  /** The island, kept by its terrain config as text: each snapshot parses a new object. */
  private island: { key: string; island: GeneratedIsland } | null = null;
  private readonly orientations: Orientation[];

  constructor(readonly game: RoyaleMessage) {
    this.orientations = dealOrientations(game.seed, game.players.length);
  }

  get royale(): RoyaleConfig {
    return this.game.royale;
  }

  /** Teams of two (BATTLE_ROYALE §8): the players carry their teams. */
  get duos(): boolean {
    return this.game.players.some((p) => p.team !== undefined);
  }

  /** The rules and terrain of the boards, as the last board's snapshot gave them. */
  private rules: { ruleset: Snapshot['ruleset']; terrain: Snapshot['terrain'] } | null = null;

  /** The board the message names, as its server holds it. */
  board(message: BoardMessage): MatchState {
    const { snapshot } = message;
    this.rules = { ruleset: snapshot.ruleset, terrain: snapshot.terrain };
    const state = this.laidOut(message.members);
    applySnapshot(state, snapshot);
    return state;
  }

  /**
   * A board of these players laid out with nothing on it, as the coordinator's `preview`: the
   * next board, for its looks to be made before it comes. Null before any board has come.
   */
  preview(members: readonly number[]): MatchState | null {
    return this.rules === null ? null : this.laidOut(members);
  }

  private laidOut(members: readonly number[]): MatchState {
    const { ruleset, terrain } = this.rules as NonNullable<RoyaleBoards['rules']>;
    const key = JSON.stringify(terrain);
    if (this.island?.key !== key) {
      this.island = { key, island: generateIsland(terrain, this.game.seed) };
    }
    // Each seat's team on the board, counted as the teams first sit, as the coordinator counts.
    const order: number[] = [];
    const teams = members.map((id) => {
      const team = this.game.players[id]?.team ?? id;
      if (!order.includes(team)) order.push(team);
      return order.indexOf(team);
    });
    return buildBoard({
      seed: this.game.seed,
      ruleset,
      terrainConfig: terrain,
      royale: this.game.royale,
      island: this.island.island,
      duos: this.duos,
      seats: members.map((id, i) => ({
        orientation: this.orientations[id] as Orientation,
        carry: null,
        name: this.game.players[id]?.name ?? '',
        isBot: this.game.players[id]?.isBot ?? true,
        special: null,
        team: teams[i] as number,
      })),
      tick: 0,
      round: 0,
      phase: 'intermission',
      pendingPhase: null,
      phaseEndTick: 0,
    });
  }
}
