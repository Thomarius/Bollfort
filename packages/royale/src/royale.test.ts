import { Bot, PlanningSlots, takeBotTurns } from '@bollfort/ai';
import { BALANCED, defaultConfigBundle, defaultRoyale, type RoyaleConfig } from '@bollfort/config';
import { streamFor } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Royale, type Board, type RoyaleEntrant, type RoyaleStep } from './royale.js';
import { battlefieldSizes, cutTarget, group, rank } from './rules.js';

describe('the cut', () => {
  /** Survivors round by round when the cut alone takes players, from round 4. */
  function survivors(start: number): number[] {
    const out: number[] = [];
    let n = start;
    for (let round = 1; n > 1; round++) {
      const next = cutTarget(defaultRoyale, round, n);
      if (next !== n) out.push(next);
      n = next;
    }
    return out;
  }

  it('leaves everyone through the opening rounds, then a quarter less, one at the least', () => {
    // BATTLE_ROYALE §1's table.
    expect(survivors(32)).toEqual([24, 18, 14, 11, 9, 7, 6, 5, 4, 3, 2, 1]);
    expect(survivors(64)).toEqual([48, 36, 27, 21, 16, 12, 9, 7, 6, 5, 4, 3, 2, 1]);
    expect(cutTarget(defaultRoyale, defaultRoyale.graceRounds, 20)).toBe(20);
  });
});

describe('the ranking', () => {
  it('goes by points, then the last round, then a draw from the seed', () => {
    const players = [
      { id: 0, score: 100, lastPoints: 50 },
      { id: 1, score: 300, lastPoints: 0 },
      { id: 2, score: 100, lastPoints: 80 },
      { id: 3, score: 100, lastPoints: 80 },
    ];
    const order = rank(1, 4, players).map((p) => p.id);
    expect(order.slice(0, 1)).toEqual([1]);
    expect(order.slice(1, 3).sort()).toEqual([2, 3]);
    expect(order[3]).toBe(0);
    expect(rank(1, 4, players)).toEqual(rank(1, 4, [...players].reverse()));
  });
});

describe('the grouping', () => {
  it('holds as few battlefields as can, their sizes a player apart', () => {
    expect(battlefieldSizes(32, 8)).toEqual([8, 8, 8, 8]);
    expect(battlefieldSizes(23, 8)).toEqual([8, 8, 7]);
    expect(battlefieldSizes(9, 8)).toEqual([5, 4]);
    expect(battlefieldSizes(2, 8)).toEqual([2]);
    expect(battlefieldSizes(1, 8)).toEqual([]);
  });

  it('deals every player once, and the same from the same seed', () => {
    const ranked = Array.from({ length: 23 }, (_, i) => i);
    for (const grouping of ['random', 'avoidRepeats', 'byPoints', 'swiss'] as const) {
      const groups = group(5, 3, grouping, 8, ranked, new Map());
      expect(groups.flat().sort((a, b) => a - b)).toEqual(ranked);
      expect(groups.map((g) => g.length)).toEqual([8, 8, 7]);
      expect(group(5, 3, grouping, 8, ranked, new Map())).toEqual(groups);
    }
  });

  it('keeps apart, where it can, those who met in the last battle', () => {
    const ranked = Array.from({ length: 16 }, (_, i) => i);
    // Last battle: 0–7 together, 8–15 together.
    const met = new Map(
      ranked.map((id) => [
        id,
        new Set(ranked.filter((other) => other !== id && other < 8 === id < 8)),
      ]),
    );
    const repeats = (groups: number[][]): number =>
      groups.reduce(
        (n, g) =>
          n + g.reduce((m, a) => m + g.filter((b) => b > a && met.get(a)?.has(b)).length, 0),
        0,
      );
    expect(repeats(group(2, 5, 'byPoints', 8, ranked, met))).toBe(56);
    // Two battlefields of eight from two of eight: four of each, the fewest repeats there are.
    expect(repeats(group(2, 5, 'avoidRepeats', 8, ranked, met))).toBe(24);
  });
});

/**
 * A whole game of bots, every move checked; `watch` sees each step. Solo, six on battlefields of
 * three; Duos, four teams on battlefields of up to three, the team labels given out of order. The
 * standings' hold as configured, or `standings` (null for none, §9).
 */
function playGame(
  seed: number,
  duos = false,
  watch?: (royale: Royale, result: RoyaleStep) => void,
  standings: RoyaleConfig['standings'] = defaultRoyale.standings,
): Royale {
  const players = duos ? 8 : 6;
  const royale = new Royale({
    seed,
    ruleset: defaultConfigBundle.ruleset,
    terrainConfig: defaultConfigBundle.terrain,
    royale: { ...defaultRoyale, battlefieldMax: duos ? 6 : 3, graceRounds: 1, standings },
    entrants: Array.from({ length: players }, (_, i) => ({
      name: `b${i}`,
      isBot: true,
      special: null,
      ...(duos ? { team: [7, 3, 7, 5, 3, 9, 5, 9][i] as number } : {}),
    })),
    checkMoves: true,
  });
  const tables = new Map<number, Bot[]>();
  const seat = (board: Board): void => {
    const slots = new PlanningSlots();
    tables.set(
      board.id,
      board.members.map(
        (id, p) =>
          // In Duos a team's second a Level 1, so that partners go out alone.
          new Bot(
            p,
            duos && id % 2 === 1 ? { level: 1, personality: BALANCED } : undefined,
            undefined,
            slots,
            {
              plansAhead: false,
            },
          ),
      ),
    );
  };
  royale.boards.forEach(seat);
  const rng = streamFor(seed, 'bots');
  let own: RoyaleStep['actions'] = new Map();
  while (!royale.finished && royale.tick < 60_000) {
    for (const board of royale.boards) {
      const bots = tables.get(board.id) as Bot[];
      takeBotTurns(board.state, rng, (p) => bots[p]);
    }
    // The coordinator's own, after the bots' as a room applies them.
    royale.applyOwn(own);
    // The battlefields decided at the resolution before are the ones the next battle is on.
    const planned = royale.nextBattlefields?.map((g) => [...g]) ?? null;
    const result = royale.step();
    const fields = result.added.filter((b) => b.kind === 'battlefield');
    if (fields.length > 0) expect(fields.map((b) => b.members)).toEqual(planned);
    result.removed.forEach((id) => tables.delete(id));
    result.added.forEach(seat);
    own = result.actions;
    watch?.(royale, result);
  }
  return royale;
}

describe('a battle royale of bots', () => {
  it('plays to one winner, every move carrying its players whole, the same from its seed', () => {
    const royale = playGame(3);
    expect(royale.finished).toBe(true);
    const places = royale.players.map((p) => p.place).sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(places).toEqual([1, 2, 3, 4, 5, 6]);
    expect(royale.players[royale.winner as number]?.place).toBe(1);
    expect(royale.boards).toEqual([]);
    // Battlefields of three for six: the cut from round 2 ends it in a few rounds.
    expect(royale.round).toBeGreaterThan(1);
    expect(playGame(3).hash).toBe(royale.hash);
  }, 120_000);
});

describe("a Haunted Tower's ghost in a battle royale", () => {
  it('scores for its owner on another battlefield, carried to them as they go home', () => {
    let owner: number | null = null;
    let credited = 0;
    let carried = false;
    playGame(3, false, (royale, result) => {
      const fields = royale.boards.filter((b) => b.kind === 'battlefield');
      if (owner === null && fields.length === 2 && fields[0]?.state.phase === 'combat') {
        // A ghost on the first battlefield's first island, its owner on the other battlefield.
        const [here, there] = fields as [Board, Board];
        const s = here.state;
        const island = s.players[0]?.islandId;
        const tile = s.structure.findIndex((v, i) => v === 1 && s.islandId[i] === island);
        owner = there.members[0] as number;
        s.ghosts = [
          { tile, owner: -1, ownerGame: owner, cost: 3, round: s.round - 1, delay: 5, struck: 0 },
        ];
        return;
      }
      if (owner === null) return;
      for (const events of result.events.values()) {
        for (const e of events) {
          if (e.kind === 'ghost_struck') credited += e.destroyed.length;
        }
      }
      const saved = new Map(royale.save().credits ?? []);
      if (!carried && credited > 0 && !saved.has(owner)) {
        // Gone from the waiting credits: carried home to its owner, whose count holds it.
        const home = royale.boards.find((b) => b.kind === 'home' && b.members.includes(owner!));
        expect(home).toBeDefined();
        const seat = home!.members.indexOf(owner);
        expect(home!.state.players[seat]?.wallsDestroyed).toBeGreaterThanOrEqual(credited);
        carried = true;
      } else if (!carried && credited > 0) {
        expect(saved.get(owner)).toBe(credited);
      }
    });
    expect(credited).toBeGreaterThan(0);
    expect(carried).toBe(true);
  }, 120_000);
});

describe('the standings between build and cannon phase (§9)', () => {
  const standings = defaultRoyale.standings as NonNullable<RoyaleConfig['standings']>;
  const ticks = (ms: number): number => Math.ceil((ms * 30) / 1000);
  const banner = ticks(defaultConfigBundle.ruleset.phases.transitionBannerMs);

  it('holds every own board until all have resolved, then releases them together', () => {
    let rounds = 0;
    let release: number | null = null;
    let doomed: number[] = [];
    let lastRound = false;
    /** Each round's own boards opening their cannon phase, by tick. */
    const opened = new Map<number, Set<number>>();
    const royale = playGame(3, false, (game, result) => {
      for (const [id, events] of result.events) {
        for (const e of events) {
          if (e.kind !== 'phase_changed' || e.phase !== 'cannon_place' || e.round === 0) continue;
          opened.set(game.tick, (opened.get(game.tick) ?? new Set()).add(id));
        }
      }
      if (result.resolved !== null) {
        rounds++;
        // The leaderboard's time from the last resolution: the short one before the first cut.
        const show = result.resolved <= 1 ? standings.graceShowMs : standings.showMs;
        expect(game.release).toBe(game.tick + ticks(standings.leadMs + show));
        release = game.release;
        // Nobody's board taken down yet, though some are out.
        expect(result.removed).toEqual([]);
        doomed = game.boards
          .filter((b) => b.members.every((id) => game.players[id]?.out !== null))
          .map((b) => b.id);
        lastRound = game.winner !== null;
        expect(game.finished).toBe(false);
        // Every board staying released at once, its banner after the leaderboard (§9.6).
        const staying = game.boards.filter((b) => !doomed.includes(b.id));
        expect([...result.actions.keys()].sort()).toEqual(
          lastRound ? [] : staying.map((b) => b.id).sort(),
        );
        for (const board of staying) {
          expect(board.state.royaleHeld).toBe(true);
          if (lastRound) continue;
          expect(result.actions.get(board.id)).toEqual([
            { kind: 'royale_release', player: 0, phaseEndTick: (release as number) + banner },
          ]);
        }
        return;
      }
      if (release !== null && game.tick < release) {
        expect(result.removed).toEqual([]);
        expect(game.finished).toBe(false);
      }
      if (release !== null && game.tick === release) {
        expect(result.released).toBe(true);
        expect(game.release).toBeNull();
        expect([...result.removed].sort()).toEqual(
          lastRound ? result.removed.slice().sort() : [...doomed].sort(),
        );
        expect(game.finished).toBe(lastRound);
        release = null;
      }
    });
    expect(royale.finished).toBe(true);
    expect(rounds).toBeGreaterThan(1);
    // Each round's cannon phases opened on one tick, the banner's length after the release.
    for (const boards of opened.values()) expect(boards.size).toBeGreaterThan(0);
    expect(opened.size).toBe(rounds - 1);
  }, 120_000);

  it('holds nothing without them, the boards going on as each resolves', () => {
    const royale = playGame(
      3,
      false,
      (game, result) => {
        expect(result.actions.size).toBe(0);
        expect(game.release).toBeNull();
        for (const board of game.boards) expect(board.state.royaleHeld).toBe(false);
      },
      null,
    );
    expect(royale.finished).toBe(true);
  }, 120_000);
});

describe('a battle royale of duos', () => {
  it('needs every entrant in a team of two, or none', () => {
    const entrant = (team?: number): RoyaleEntrant => ({
      name: 'b',
      isBot: true,
      special: null,
      ...(team === undefined ? {} : { team }),
    });
    const game = (entrants: RoyaleEntrant[]): Royale =>
      new Royale({
        seed: 1,
        ruleset: defaultConfigBundle.ruleset,
        terrainConfig: defaultConfigBundle.terrain,
        royale: defaultRoyale,
        entrants,
      });
    expect(() => game([entrant(0), entrant(0), entrant(1), entrant()])).toThrow();
    expect(() => game([entrant(0), entrant(0), entrant(1)])).toThrow();
    expect(() => game([entrant(0), entrant(0)])).toThrow();
    const two = game([entrant(4), entrant(2), entrant(2), entrant(4)]);
    expect(two.teams.map((t) => t.members)).toEqual([
      [0, 3],
      [1, 2],
    ]);
    // Each team's own board, the pair on it.
    expect(two.boards.map((b) => b.members)).toEqual([
      [0, 3],
      [1, 2],
    ]);
  });

  it('plays to one winning team, pairs together on every board, out partners carried along', () => {
    let loneSeen = false;
    const royale = playGame(2, true, (game) => {
      for (const board of game.boards) {
        // Every board holds whole teams, side by side, in the team's order.
        for (let seat = 0; seat < board.members.length; seat += 2) {
          const team = game.teams[game.players[board.members[seat] as number]?.team as number];
          expect(board.members.slice(seat, seat + 2)).toEqual(team?.members);
          expect(board.state.players[seat]?.team).toBe(board.state.players[seat + 1]?.team);
        }
        if (board.kind === 'home') {
          expect(board.members).toHaveLength(2);
        } else {
          expect(new Set(board.state.players.map((p) => p.team)).size).toBe(
            board.members.length / 2,
          );
        }
      }
      // A team is on a board while it is in, both members; never once it is out.
      for (const team of game.teams) {
        const seated = team.members.map((id) => game.seatOf(id)?.board.id ?? null);
        if (game.finished) continue;
        // Kept through the standings, out from the release (§9.3).
        if (team.out === null || (game.release !== null && team.out.round === game.round)) {
          expect(seated[0]).not.toBeNull();
          expect(seated[1]).toBe(seated[0]);
        } else {
          expect(seated).toEqual([null, null]);
        }
        const outAlone = team.out === null && team.members.some((id) => game.players[id]?.out);
        if (outAlone) {
          loneSeen = true;
          const id = team.members.find((m) => game.players[m]?.out) as number;
          const at = game.seatOf(id) as { board: Board; seat: number };
          expect(at.board.state.players[at.seat]?.eliminated).toBe(true);
          expect(game.players[id]?.place).toBeNull();
        }
      }
    });
    expect(royale.finished).toBe(true);
    // Places by team: both members a team's, the teams 1 to 4.
    for (const team of royale.teams) {
      expect(team.members.map((id) => royale.players[id]?.place)).toEqual([team.place, team.place]);
    }
    expect(royale.teams.map((t) => t.place).sort()).toEqual([1, 2, 3, 4]);
    expect(royale.teams[royale.winningTeam as number]?.place).toBe(1);
    expect(royale.teams[royale.winningTeam as number]?.members).toContain(royale.winner);
    expect(royale.boards).toEqual([]);
    expect(playGame(2, true).hash).toBe(royale.hash);
    // The seed has a partner out alone, a Level 1, and the team playing on.
    expect(loneSeen).toBe(true);
  }, 180_000);
});
