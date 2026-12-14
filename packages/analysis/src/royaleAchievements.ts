import type { AchievementId, AchievementsConfig } from '@bollfort/config';
import type { MatchEvent, MatchState } from '@bollfort/sim';

import { AchievementWatcher, noStats, type StatIncrements } from './achievements.js';

/**
 * A battle royale's achievements (docs/STEAM_ACHIEVEMENTS.md §4.4), for the person's player of
 * the game. Two sources:
 *
 * - **The boards their page plays**, each watched by an `AchievementWatcher` of its own for the
 *   person's seat on it — the own (or the duo's) board and each battlefield — so versus play's
 *   feats count there as on any versus board. A board's watcher never sees the end of a match: a
 *   battle royale's boards never end one themselves, so the wins, the level floors and Untouchable
 *   are never earned there.
 * - **The standings**, the coordinator's, not any board's (the one exception to §3's rule 5, the
 *   user's, 2026-12-14): the cut, the last few, the win, the players outlasted — and Lights out
 *   and Cold shoulder, the rival going out on a board of their own after the battle.
 */

/** A player of the game as the achievements read them. */
export interface RoyaleEntrantView {
  isBot: boolean;
  /** In Duos, their team; absent in Solo. */
  team?: number | undefined;
}

export interface RoyaleTableView {
  /** The person's player number in the game. */
  you: number;
  players: readonly RoyaleEntrantView[];
  /** Rounds before the first cut (`royale.graceRounds`). */
  graceRounds: number;
}

/** A board of the game, as its `board` message names it. */
export interface RoyaleBoardView {
  id: number;
  kind: 'home' | 'battlefield';
  /** The game's players by the board's seats. */
  members: readonly number[];
}

/** The standings in effect, as the `standings` message says them. */
export interface RoyaleStandingsView {
  round: number;
  players: readonly {
    out: { round: number; by: 'failed' | 'cut' } | null;
    place: number | null;
  }[];
  winner: number | null;
}

export class RoyaleAchievementWatcher {
  private readonly earned: AchievementId[] = [];
  private drained = 0;
  private readonly held: Set<AchievementId>;
  private readonly watchers = new Map<number, AchievementWatcher>();
  /** The person's Fortified Towers over wall, by their place on the island, across boards. */
  private readonly overWall = new Set<string>();
  /**
   * The last battlefield the person fought on and its round, for the rivals who go out at that
   * round's resolution (a battle opens its round).
   */
  private field: { watcher: AchievementWatcher; members: readonly number[]; round: number } | null =
    null;
  /** Players seen out, so each going out is read once. */
  private readonly seenOut = new Set<number>();
  private ended = false;
  private outlasted = 0;

  constructor(
    private readonly config: AchievementsConfig,
    private readonly table: RoyaleTableView,
    held: Iterable<AchievementId> = [],
  ) {
    this.held = new Set(held);
  }

  /** The person's game over — their team out, or the game won — and its results read. */
  get done(): boolean {
    return this.ended;
  }

  /** What the game adds to Steam's stats: every board's, and the players outlasted. */
  get stats(): StatIncrements {
    const total = noStats();
    for (const watcher of this.watchers.values()) {
      const s = watcher.stats;
      total.castles_sealed += s.castles_sealed;
      total.walls_destroyed += s.walls_destroyed;
      total.towers_bought |= s.towers_bought;
      total.ships_sunk += s.ships_sunk;
      total.upgrades_taken |= s.upgrades_taken;
    }
    total.players_outlasted = this.outlasted;
    return total;
  }

  /** Achievements earned so far in this game, in the order earned. */
  get unlocked(): readonly AchievementId[] {
    return this.earned;
  }

  /** Those earned since the last call. */
  drain(): AchievementId[] {
    const fresh = this.earned.slice(this.drained);
    this.drained = this.earned.length;
    return fresh;
  }

  /**
   * After every step of a board the page plays, with its events: a board the person is not on —
   * one watched once out — counts for nothing. `present` as `AchievementWatcher.observe`'s.
   */
  observe(
    board: RoyaleBoardView,
    state: MatchState,
    events: readonly MatchEvent[],
    present = true,
  ): void {
    if (this.ended) return;
    const seat = board.members.indexOf(this.table.you);
    if (seat < 0) return;
    let watcher = this.watchers.get(board.id);
    if (watcher === undefined) {
      watcher = new AchievementWatcher(
        this.config,
        {
          seat,
          levels: board.members.map((id) => (this.table.players[id]?.isBot === true ? 1 : null)),
          overWall: this.overWall,
        },
        [...this.held, ...this.earned],
      );
      this.watchers.set(board.id, watcher);
    }
    if (board.kind === 'battlefield') {
      this.field = { watcher, members: board.members, round: state.round };
    }
    watcher.observe(state, events, present);
    for (const id of watcher.drain()) this.earn(id);
  }

  /** The standings in effect, each time they change: the cut, the outs, the end. */
  standings(standings: RoyaleStandingsView): void {
    if (this.ended) return;
    const { you, players, graceRounds } = this.table;
    const said = standings.players;
    const team = this.teammates(you);
    const teamIn = team.some((id) => said[id]?.out === null);
    const entrants = players.length;
    const duos = players.some((p) => p.team !== undefined);

    // Rivals gone out since the last word, at the resolution after the person's last battle:
    // Lights out and Cold shoulder read on it (§4.4), as versus play reads a life spent after the
    // barrage. The standings in effect come before and after their release, so each out is read
    // once, and only in the battle's own round.
    const field = this.field;
    for (const [id, p] of said.entries()) {
      if (p.out === null || this.seenOut.has(id)) continue;
      this.seenOut.add(id);
      if (team.includes(id) || field === null || p.out.round !== field.round) continue;
      const victim = field.members.indexOf(id);
      const me = field.members.indexOf(you);
      if (victim < 0 || me < 0) continue;
      const taken = field.watcher.barrageTaken.map((row) => row[victim] ?? 0);
      const mine = taken[me] ?? 0;
      if (mine > 0 && taken.every((n, p) => p === me || n < mine)) this.earn('LIGHTS_OUT');
      if (p.out.by === 'failed' && field.watcher.frozeInBarrage.has(victim)) {
        this.earn('COLD_SHOULDER');
      }
    }
    const { ROYALE_CUT, ROYALE_FINAL_FIVE, ROYALE_WIN, ROYALE_SIDE_BY_SIDE } = this.config;
    if (teamIn && standings.round > graceRounds && entrants >= ROYALE_CUT.minEntrants) {
      this.earn('ROYALE_CUT');
    }
    if (entrants >= ROYALE_FINAL_FIVE.minEntrants) {
      const last = duos ? ROYALE_FINAL_FIVE.teams : ROYALE_FINAL_FIVE.players;
      // Teams still in: in Solo each player is one.
      const left = new Set(
        said.flatMap((p, id) => (p.out === null ? [players[id]?.team ?? id] : [])),
      ).size;
      const place = team.map((id) => said[id]?.place ?? null).find((n) => n !== null) ?? null;
      if ((teamIn && left <= last) || (place !== null && place <= last)) {
        this.earn('ROYALE_FINAL_FIVE');
      }
    }
    const won = standings.winner !== null && team.includes(standings.winner);
    if (won && !duos && entrants >= ROYALE_WIN.minEntrants) this.earn('ROYALE_WIN');
    if (
      won &&
      duos &&
      entrants >= ROYALE_SIDE_BY_SIDE.minEntrants &&
      team.every((id) => said[id]?.out === null)
    ) {
      this.earn('ROYALE_SIDE_BY_SIDE');
    }

    if (standings.winner === null && teamIn) return;
    // The person's game is over: what versus play gives at a match's end.
    this.ended = true;
    this.earn('FIRST_MATCH');
    if (players.filter((p) => !p.isBot).length >= 2) this.earn('AMONG_FRIENDS');
    let towers = 0;
    for (const watcher of this.watchers.values()) towers += watcher.towersBought;
    if (won && towers >= this.config.TOWERING_VICTORY.towers) this.earn('TOWERING_VICTORY');
    // Everyone out before the person; still in at the end, everyone out.
    const mine = said[you]?.out ?? null;
    this.outlasted = said.filter(
      (p, id) => id !== you && p.out !== null && (mine === null || p.out.round < mine.round),
    ).length;
  }

  private teammates(player: number): number[] {
    const team = this.table.players[player]?.team;
    if (team === undefined) return [player];
    return this.table.players.flatMap((p, id) => (p.team === team ? [id] : []));
  }

  private earn(id: AchievementId): void {
    if (this.held.has(id) || this.earned.includes(id)) return;
    this.earned.push(id);
  }
}
