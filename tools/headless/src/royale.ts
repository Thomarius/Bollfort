/**
 * Battle royales played by bots (docs/BATTLE_ROYALE.md, BR2): each game's rounds and time, who
 * went out when and how, and whether the strongest bots win — the measure of a grouping rule's
 * skill against luck.
 *
 *   npx tsx tools/headless/src/royale.ts [--games 4] [--players 32] [--seed 1] [--levels 3-8]
 *     [--specials on|off] [--grouping random|avoidRepeats|byPoints|swiss] [--check-moves]
 *     [--slots board|room|workers:K|threads:K] [--plans N] [--steps N] [--home-pause MS]
 *     [--duos] [--standings-ms off|SHOW[,GRACE[,LEAD]]] [--handover] [--out players.csv] [--achievements]
 *
 * Every bot of the game shares one planning budget (BR3), `royale.planning`'s, or `--plans` plans
 * and `--steps` simulated pieces a tick; `--slots board` gives each board a versus table's own,
 * as BR2 measured; `--slots workers:K` splits the boards among K bots' workers as the room's pool
 * deals them (`BoardAssignment`, BR7), each with a budget of its own, and times each worker's
 * share of a tick — the busiest's is what a tick waits for on the room; `--slots threads:K` plays
 * the same on K real worker threads, the room's pool (`PooledBots`, BR7 W3), and times the room's
 * own thread and its waits for them: the same games, hash for hash, as `workers:K`.
 *
 * `--duos` plays teams of two (§8), players 2t and 2t + 1 a team: the cut and the places count
 * teams, and the summary says how often a team played on with one member out and how often such a
 * team won.
 *
 * `--handover` plays each game twice (BATTLE_ROYALE §11.7, BRH2): once unbroken, then saved at
 * every resolution's hold, sent through JSON and the wire's schema and restored, the bots kept by
 * board — and checks the second hash for hash against the first, every 30 ticks and at the end,
 * with the largest save's size; not with `--slots threads:K`.
 *
 * `--standings-ms` sets the standings between build and cannon phase (§9): the leaderboard's time
 * in a round with a cut, in a grace round, and the lead before it, `royale.standings`'s unless
 * given; `off` holds nothing, the games as before BRL1. The summary says how long the games took,
 * and the bots' time a tick in the first second of each cannon phase, the spike of every bot
 * placing its first guns at once, with how many boards opened theirs on one tick.
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import type { RoyaleConfig } from '@bollfort/config';
import { Bot, PlanningSlots, dealPersonalities, drawnSpecial, takeBotTurns } from '@bollfort/ai';
import {
  ROYALE_GROUPINGS,
  defaultAchievements,
  type Personality,
  type RoyaleGrouping,
} from '@bollfort/config';
import { loadConfigBundle } from '@bollfort/config/node';
import { RoyaleSaveSchema } from '@bollfort/protocol';
import { RoyaleAchievementWatcher } from '@bollfort/analysis';
import { BoardAssignment, Royale, type Board, type RoyaleEntrant } from '@bollfort/royale';
import type { Action, Rng } from '@bollfort/sim';
import { streamFor } from '@bollfort/sim';

import { PooledBots } from '@bollfort/server/royaleBots';
import { nodeWorkerTransport } from '@bollfort/server/royaleBots/node';

import { repoRoot, usageError, wholeNumber } from './cli.js';

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '4' },
    players: { type: 'string', default: '32' },
    seed: { type: 'string', default: '1' },
    levels: { type: 'string', default: '3-8' },
    specials: { type: 'string', default: 'off' },
    grouping: { type: 'string' },
    'check-moves': { type: 'boolean', default: false },
    slots: { type: 'string', default: 'room' },
    plans: { type: 'string' },
    steps: { type: 'string' },
    'home-pause': { type: 'string' },
    duos: { type: 'boolean', default: false },
    'standings-ms': { type: 'string' },
    handover: { type: 'boolean', default: false },
    out: { type: 'string' },
    achievements: { type: 'boolean', default: false },
  },
});

const games = wholeNumber('games', values.games, 1);
const playerCount = wholeNumber('players', values.players, 2);
const duos = values.duos;
if (duos && (playerCount % 2 !== 0 || playerCount < 4))
  usageError('--duos needs an even --players, 4 or more');
const firstSeed = wholeNumber('seed', values.seed, 0);
const range = /^(\d+)-(\d+)$/.exec(values.levels) ?? /^(\d+)$/.exec(values.levels);
if (range === null) usageError('--levels is a level or a range, 3-8');
const minLevel = Number(range[1]);
const maxLevel = Number(range[2] ?? range[1]);
if (values.specials !== 'on' && values.specials !== 'off') usageError('--specials is on or off');
const grouping = values.grouping as RoyaleGrouping | undefined;
if (grouping !== undefined && !(ROYALE_GROUPINGS as readonly string[]).includes(grouping)) {
  usageError(`--grouping is one of ${ROYALE_GROUPINGS.join(', ')}`);
}

const workersMatch = /^(workers|threads):(\d+)$/.exec(values.slots);
const workerCount = workersMatch === null ? null : Number(workersMatch[2]);
const threads = workersMatch?.[1] === 'threads';
if (values.slots !== 'board' && values.slots !== 'room' && (workerCount ?? 0) < 1) {
  usageError('--slots is board, room, workers:K or threads:K');
}
if (values.handover && threads) usageError('--handover keeps its bots by board: not with threads');
if (values.achievements && (workerCount !== null || values.handover)) {
  usageError('--achievements watches the boards on this thread: not with workers nor --handover');
}

const bundle = loadConfigBundle(repoRoot);
const budget =
  values.slots !== 'board'
    ? bundle.royale.planning
    : { plansPerTick: bundle.ai.plansPerTick, stepsPerTick: bundle.ai.planning.stepsPerTick };
const plansPerTick =
  values.plans === undefined ? budget.plansPerTick : wholeNumber('plans', values.plans, 1);
const stepsPerTick =
  values.steps === undefined ? budget.stepsPerTick : wholeNumber('steps', values.steps, 1);
/** `--standings-ms`: off, or the leaderboard's time and optionally its grace round's and lead. */
function standingsOption(text: string | undefined): RoyaleConfig['standings'] {
  if (text === undefined) return bundle.royale.standings;
  if (text === 'off') return null;
  const parts = text.split(',');
  if (parts.length > 3) usageError('--standings-ms is off or SHOW[,GRACE[,LEAD]]');
  const [show, grace, lead] = parts.map((part) => wholeNumber('standings-ms', part, 0));
  const base = bundle.royale.standings ?? { leadMs: 1000, showMs: 7500, graceShowMs: 5000 };
  return {
    showMs: show as number,
    graceShowMs: grace ?? base.graceShowMs,
    leadMs: lead ?? base.leadMs,
  };
}
const royaleConfig: RoyaleConfig = {
  ...bundle.royale,
  standings: standingsOption(values['standings-ms']),
  ...(grouping === undefined ? {} : { grouping }),
  ...(values['home-pause'] === undefined
    ? {}
    : { homePauseMs: wholeNumber('home-pause', values['home-pause'], 0) }),
};
const ruleset = {
  ...bundle.ruleset,
  specials: { ...bundle.ruleset.specials, enabled: values.specials === 'on' },
};
if (values.out !== undefined) {
  writeFileSync(values.out, 'game,seed,grouping,player,team,level,place,outRound,outBy,score\n');
}

console.log(
  `${games} battle royale(s) of ${playerCount} bots${duos ? ' in duos' : ''}, levels ${minLevel}-${maxLevel}, ` +
    `towers ${values.specials}, grouping ${royaleConfig.grouping}` +
    `, standings ${
      royaleConfig.standings === null
        ? 'off'
        : `${royaleConfig.standings.leadMs} + ${royaleConfig.standings.showMs} ms (grace ${royaleConfig.standings.graceShowMs})`
    }` +
    `${values['check-moves'] ? ', every move checked' : ''}` +
    `, planning ${
      values.slots === 'room'
        ? `one budget for the game, ${plansPerTick} plans and ${stepsPerTick} pieces a tick`
        : workerCount !== null
          ? `${workerCount} ${threads ? 'threads' : 'workers'}, each ${plansPerTick} plans and ${stepsPerTick} pieces a tick`
          : 'by board'
    }\n`,
);

interface GameResult {
  /** `--achievements`: each player's, by player id. */
  achievements: { level: number; earned: string[]; outlasted: number; walls: number }[];
  rounds: number;
  ticks: number;
  aliveByRound: number[];
  winnerLevel: number;
  topLevel: number;
  /** Spearman's correlation of level against place (1 is best): negative when skill tells. */
  rho: number;
  failed: number;
  cut: number;
  botMs: number[];
  /** The bots' time a tick in each cannon phase's first second, every board's. */
  openingMs: number[];
  /** The most own boards that opened their cannon phase on one tick. */
  openedTogether: number;
  /** The busiest worker's time a tick, with `--slots workers:K`. */
  workerMs: number[];
  /** Points gained at each resolution by each player who resolved it, Sudden Death's out at 0. */
  gains: number[];
  /** Duos: teams that played a round on with one member out, and whether the winners had. */
  loneTeams: number;
  loneWinner: boolean;
  /** The game's fingerprint every 30 ticks and at the end, for `--handover`. */
  hashes: string[];
  /** The hand-overs made, and the largest save as JSON, in bytes. */
  handovers: number;
  saveBytes: number;
}

const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Spearman's rank correlation of two equal-length lists, ties given their mean rank. */
function spearman(a: readonly number[], b: readonly number[]): number {
  const ranks = (xs: readonly number[]): number[] => {
    const order = xs.map((x, i) => ({ x, i })).sort((p, q) => p.x - q.x);
    const out = new Array<number>(xs.length);
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j + 1 < order.length && order[j + 1]?.x === order[i]?.x) j++;
      for (let k = i; k <= j; k++) out[(order[k] as { i: number }).i] = (i + j) / 2;
      i = j + 1;
    }
    return out;
  };
  const ra = ranks(a);
  const rb = ranks(b);
  const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
  const ma = mean(ra);
  const mb = mean(rb);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < ra.length; i++) {
    const x = (ra[i] as number) - ma;
    const y = (rb[i] as number) - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

async function play(game: number, seed: number, handOver = false): Promise<GameResult> {
  const levelRng = streamFor(seed, 'royale-levels');
  const levels = Array.from(
    { length: playerCount },
    () => minLevel + levelRng.nextInt(maxLevel - minLevel + 1),
  );
  const personalities = dealPersonalities(seed, new Array<boolean>(playerCount).fill(true));
  const entrants: RoyaleEntrant[] = levels.map((level, p) => ({
    name: `L${level} ${p}`,
    isBot: true,
    special: ruleset.specials.enabled ? drawnSpecial(seed, p, ruleset.specials) : null,
    ...(duos ? { team: Math.floor(p / 2) } : {}),
  }));
  let royale = new Royale({
    seed,
    ruleset,
    terrainConfig: bundle.terrain,
    royale: royaleConfig,
    entrants,
    checkMoves: values['check-moves'],
  });

  const bots = new Map<number, { bots: Bot[]; rng: Rng }>();
  const roomSlots = new PlanningSlots(plansPerTick, stepsPerTick);
  const assignment = workerCount === null ? null : new BoardAssignment(workerCount);
  const workerSlots = Array.from(
    { length: workerCount ?? 0 },
    () => new PlanningSlots(plansPerTick, stepsPerTick),
  );
  const seat = (board: Board): void => {
    const slots =
      assignment !== null
        ? (workerSlots[assignment.assign(board.id)] as PlanningSlots)
        : values.slots === 'room'
          ? roomSlots
          : new PlanningSlots(plansPerTick, stepsPerTick);
    bots.set(board.id, {
      rng: streamFor(seed, `royale-bots:${board.id}`),
      bots: board.members.map(
        (id, playerId) =>
          new Bot(
            playerId,
            { level: levels[id] as number, personality: personalities[id] as Personality },
            bundle.ai,
            slots,
            { plansAhead: true },
          ),
      ),
    });
  };
  const everyone = new Set(levels.map((_, id) => id));
  const pool = threads
    ? new PooledBots(royale, {
        gameMessage: {
          type: 'royale',
          seed,
          royale: royaleConfig,
          players: entrants.map((e) => ({ name: e.name, isBot: true })),
          you: 0,
          nemesis: null,
        },
        botsGame: {
          seed,
          ai: bundle.ai,
          setups: levels.map((level, id) => ({
            level,
            personality: personalities[id] as Personality,
          })),
        },
        budget: {
          worker: { plansPerTick, stepsPerTick },
          room: { plansPerTick, stepsPerTick },
        },
        transports: Array.from({ length: workerCount ?? 0 }, () => nodeWorkerTransport()),
        botPlayed: everyone,
        waits: bundle.royale.workers,
        log: (line) => console.warn(`  ${line}`),
      })
    : null;
  if (pool === null) for (const board of royale.boards) seat(board);

  const botMs: number[] = [];
  const workerMs: number[] = [];
  const share = new Array<number>(workerCount ?? 0).fill(0);
  const gains: number[] = [];
  const aliveByRound: number[] = [];
  let failed = 0;
  let cut = 0;
  const openingMs: number[] = [];
  let openedTogether = 0;
  /** The ticks left of the latest cannon phase's first second. */
  let opening = 0;
  const hashes: string[] = [];
  let handovers = 0;
  let saveBytes = 0;
  /** Whether the last step resolved a round: the next tick is a hand-over's (§11.5). */
  let resolvedLast = false;
  /** The coordinator's actions from the last step, applied as the next tick's after the bots'. */
  let coordinator = new Map<number, Action[]>();
  const applyCoordinator = (): Map<number, Action[]> => {
    const applied = coordinator;
    royale.applyOwn(applied);
    coordinator = new Map();
    return applied;
  };
  /** After a step: its actions kept, and the ticks of a cannon phase's first second timed. */
  const noted = (result: ReturnType<Royale['step']>, ms: number): void => {
    coordinator = result.actions;
    if (opening > 0) {
      openingMs.push(ms);
      opening--;
    }
    let opened = 0;
    for (const events of result.events.values()) {
      if (events.some((e) => e.kind === 'phase_changed' && e.phase === 'cannon_place')) opened++;
    }
    if (opened > 0) {
      opening = 30;
      openedTogether = Math.max(openedTogether, opened);
    }
  };
  while (pool !== null && !royale.finished) {
    // The room's wait for its workers, then its own thread's part: their actions applied, the
    // step, and what the workers are sent (the new boards' snapshots among it).
    const waiting = performance.now();
    while (!pool.ready()) await new Promise((done) => setImmediate(done));
    workerMs.push(performance.now() - waiting);
    const own = performance.now();
    pool.take(royale);
    const applied = applyCoordinator();
    const result = royale.step();
    pool.stepped(royale, applied, result, everyone);
    botMs.push(performance.now() - own);
    noted(result, botMs[botMs.length - 1] as number);
    for (const id of result.out) {
      const by = royale.players[id]?.out?.by;
      if (by === 'failed') failed++;
      else cut++;
    }
    if (result.resolved !== null) {
      aliveByRound[result.resolved] = royale.alive.length;
      for (const p of royale.players) {
        const resolvedNow = p.out === null || p.out.round === result.resolved;
        if (resolvedNow) gains.push(p.out?.by === 'failed' ? 0 : p.lastPoints);
      }
    }
    if (royale.tick > 200_000) throw new Error(`royale: game ${game} has not ended`);
  }
  pool?.dispose();
  // Every player's battle royale achievements, as a person's page would read them (§4.4 of
  // STEAM_ACHIEVEMENTS): each board's steps, and the standings at each resolution.
  const watchers = values.achievements
    ? royale.players.map(
        (_, you) =>
          new RoyaleAchievementWatcher(defaultAchievements, {
            you,
            players: royale.players.map((p) => ({
              isBot: false,
              ...(duos ? { team: p.team } : {}),
            })),
            graceRounds: royaleConfig.graceRounds,
          }),
      )
    : [];
  while (!royale.finished) {
    const thinking = performance.now();
    share.fill(0);
    for (const board of royale.boards) {
      const table = bots.get(board.id);
      if (table === undefined) continue;
      const started = performance.now();
      takeBotTurns(board.state, table.rng, (p) => table.bots[p]);
      const worker = assignment?.workerOf(board.id) ?? null;
      if (worker !== null) share[worker] = (share[worker] as number) + performance.now() - started;
    }
    botMs.push(performance.now() - thinking);
    if (assignment !== null) workerMs.push(Math.max(...share));
    applyCoordinator();
    if (handOver && resolvedLast) {
      const wire = JSON.stringify(royale.save());
      saveBytes = Math.max(saveBytes, wire.length);
      royale = Royale.restore(RoyaleSaveSchema.parse(JSON.parse(wire)), {
        checkMoves: values['check-moves'],
      });
      handovers++;
    }
    const result = royale.step();
    resolvedLast = result.resolved !== null;
    for (const board of royale.boards) {
      const events = result.events.get(board.id) ?? [];
      for (const id of board.members) watchers[id]?.observe(board, board.state, events);
    }
    if (result.resolved !== null || royale.finished) {
      const said = {
        round: royale.round,
        players: royale.players.map((p) => ({ out: p.out, place: p.place })),
        winner: royale.winner,
      };
      for (const watcher of watchers) watcher.standings(said);
    }
    if (royale.tick % 30 === 0) hashes.push(royale.hash);
    noted(result, botMs[botMs.length - 1] as number);
    for (const id of result.removed) {
      bots.delete(id);
      assignment?.release(id);
    }
    for (const board of result.added) seat(board);
    for (const id of result.out) {
      const by = royale.players[id]?.out?.by;
      if (by === 'failed') failed++;
      else cut++;
    }
    if (result.resolved !== null) {
      aliveByRound[result.resolved] = royale.alive.length;
      for (const p of royale.players) {
        const resolvedNow = p.out === null || p.out.round === result.resolved;
        if (resolvedNow) gains.push(p.out?.by === 'failed' ? 0 : p.lastPoints);
      }
    }
    if (royale.tick > 200_000) throw new Error(`royale: game ${game} has not ended`);
  }

  hashes.push(royale.hash);
  const places = royale.players.map((p) => p.place ?? playerCount);
  const winner = royale.winner as number;
  // A team that played on alone: a member out before the team.
  const lone = royale.teams.filter((t) =>
    t.members.some((id) => {
      const out = royale.players[id]?.out ?? null;
      return out !== null && (t.out === null || out.round < t.out.round);
    }),
  );
  const winningTeam = royale.teams[royale.winningTeam as number];
  // In Duos skill is read by team: the pair's mean level against the team's place.
  const ranked = duos
    ? {
        levels: royale.teams.map((t) => mean(t.members.map((id) => levels[id] as number))),
        places: royale.teams.map((t) => t.place ?? royale.teams.length),
      }
    : { levels, places };
  if (values.out !== undefined) {
    for (const p of royale.players) {
      appendFileSync(
        values.out,
        `${game},${seed},${royaleConfig.grouping},${p.id},${p.team},${levels[p.id]},${p.place},` +
          `${p.out?.round ?? ''},${p.out?.by ?? ''},${p.score}\n`,
      );
    }
  }
  console.log(
    `  seed ${String(seed).padStart(4)}  ${String(royale.round).padStart(2)} rounds  ` +
      `${(royale.tick / 30 / 60).toFixed(1).padStart(5)} min  winner ` +
      `${(winningTeam?.members ?? [winner]).map((id) => `L${levels[id]}`).join('+')} ` +
      `(${(winningTeam?.members ?? [winner]).reduce((n, id) => n + (royale.players[id]?.score ?? 0), 0)} points)` +
      `${duos && winningTeam !== undefined && lone.includes(winningTeam) ? ', one out' : ''}` +
      `  failed ${failed}, cut ${cut}  hash ${royale.hash}` +
      (handOver
        ? `  handed over ${handovers} times, largest save ${(saveBytes / 1024).toFixed(0)} KiB`
        : ''),
  );
  return {
    rounds: royale.round,
    ticks: royale.tick,
    aliveByRound,
    winnerLevel: Math.max(...(winningTeam?.members ?? [winner]).map((id) => levels[id] as number)),
    topLevel: Math.max(...levels),
    rho: spearman(ranked.levels, ranked.places),
    loneTeams: lone.length,
    loneWinner: winningTeam !== undefined && lone.includes(winningTeam),
    failed,
    cut,
    botMs,
    openingMs,
    openedTogether,
    workerMs,
    gains,
    hashes,
    handovers,
    saveBytes,
    achievements: watchers.map((w, id) => ({
      level: levels[id] as number,
      earned: [...w.unlocked],
      outlasted: w.stats.players_outlasted,
      walls: w.stats.walls_destroyed,
    })),
  };
}

const started = Date.now();
const results: GameResult[] = [];
let mismatched = 0;
for (let g = 0; g < games; g++) {
  if (!values.handover) {
    results.push(await play(g, firstSeed + g));
    continue;
  }
  const unbroken = await play(g, firstSeed + g);
  const handed = await play(g, firstSeed + g, true);
  const from = handed.hashes.findIndex((h, i) => h !== unbroken.hashes[i]);
  const same = from < 0 && handed.hashes.length === unbroken.hashes.length;
  if (!same) mismatched++;
  console.log(
    same
      ? `    hash for hash with the game unbroken, ${handed.hashes.length} fingerprints`
      : `    DIFFERS from the game unbroken from fingerprint ${from} of ${unbroken.hashes.length}`,
  );
  results.push(handed);
}

const quantiles = (xs: number[]): string => {
  const sorted = [...xs].sort((a, b) => a - b);
  const at = (q: number): string =>
    (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0).toFixed(1);
  return (
    `p50 ${at(0.5)} ms, p99 ${at(0.99)} ms, p99.9 ${at(0.999)} ms, worst ${at(1)} ms, ` +
    `${((100 * sorted.filter((ms) => ms > 33).length) / sorted.length).toFixed(2)}% of ticks over 33 ms`
  );
};
const longest = Math.max(...results.map((r) => r.aliveByRound.length));
const survivors = Array.from({ length: longest }, (_, round) => {
  const known = results.map((r) => r.aliveByRound[round]).filter((n) => n !== undefined);
  return known.length === 0 ? '-' : mean(known).toFixed(1);
}).slice(1);

console.log(
  `\n${games} game(s) in ${((Date.now() - started) / 1000).toFixed(0)} s` +
    `\nrounds: mean ${mean(results.map((r) => r.rounds)).toFixed(1)}, ` +
    `time ${mean(results.map((r) => r.ticks / 30 / 60)).toFixed(1)} min of play` +
    `\nsurvivors after each round from 1 (mean): ${survivors.join(', ')}` +
    `\nout by failing to seal ${mean(results.map((r) => r.failed)).toFixed(1)}, ` +
    `by the cut ${mean(results.map((r) => r.cut)).toFixed(1)} a game` +
    `\nwinner${duos ? 's with' : ''} at the field's top level: ${results.filter((r) => r.winnerLevel === r.topLevel).length} of ${games}; ` +
    `winners' levels ${results.map((r) => r.winnerLevel).join(', ')}` +
    (duos
      ? `\nteams that played on with one member out: ${mean(results.map((r) => r.loneTeams)).toFixed(1)} a game; ` +
        `such a team won ${results.filter((r) => r.loneWinner).length} of ${games}`
      : '') +
    `\nlevel against place, Spearman (−1 the strongest always placed best${duos ? ', by team' : ''}): ` +
    `mean ${mean(results.map((r) => r.rho)).toFixed(2)}` +
    `\nbots' play: ${mean(results.flatMap((r) => r.gains)).toFixed(0)} points a player a round, ` +
    `${((100 * results.reduce((n, r) => n + r.failed, 0)) / results.reduce((n, r) => n + r.gains.length, 0)).toFixed(1)}% of player-rounds failed to seal` +
    (threads
      ? `\nthe room's own thread a tick: ${quantiles(results.flatMap((r) => r.botMs))}` +
        `\nthe room's wait for its workers a tick: ${quantiles(results.flatMap((r) => r.workerMs))}`
      : `\nbots' time a tick, every board: ${quantiles(results.flatMap((r) => r.botMs))}` +
        (workerCount === null
          ? ''
          : `\nthe busiest worker's time a tick: ${quantiles(results.flatMap((r) => r.workerMs))}`)) +
    `\nin each cannon phase's first second, ${threads ? "the room's own thread" : 'the bots'}: ` +
    `${quantiles(results.flatMap((r) => r.openingMs))}; ` +
    `at most ${Math.max(...results.map((r) => r.openedTogether))} boards opened theirs on one tick`,
);
if (values.handover) {
  console.log(
    mismatched === 0
      ? `every game handed over played on hash for hash`
      : `${mismatched} of ${games} game(s) handed over came out different`,
  );
  if (mismatched > 0) process.exitCode = 1;
}
if (values.achievements) {
  // Each level's seat-games: the share earning each achievement, and the players outlasted.
  const seats = results.flatMap((r) => r.achievements);
  const byLevel = new Map<number, typeof seats>();
  for (const seat of seats) byLevel.set(seat.level, [...(byLevel.get(seat.level) ?? []), seat]);
  const ids = [...new Set(seats.flatMap((s) => s.earned))].sort();
  console.log('\nachievements, the share of each level’s seat-games earning each:');
  for (const [level, of] of [...byLevel].sort((a, b) => a[0] - b[0])) {
    const share = (id: string): string =>
      `${id} ${((100 * of.filter((s) => s.earned.includes(id)).length) / of.length).toFixed(0)}%`;
    console.log(
      `  L${level} (${of.length}): ${ids.map(share).join(', ')}; ` +
        `outlasted ${mean(of.map((s) => s.outlasted)).toFixed(1)}, walls ${mean(of.map((s) => s.walls)).toFixed(0)} a game`,
    );
  }
}
