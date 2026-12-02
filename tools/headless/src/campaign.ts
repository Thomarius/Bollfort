import { writeFileSync } from 'node:fs';

import {
  AchievementWatcher,
  RoundStats,
  levelRows,
  levelsCsv,
  statsCsv,
  type LevelRow,
  type StatRow,
} from '@bollfort/analysis';
import { Bot, PlanningSlots, takeBotTurns } from '@bollfort/ai';
import {
  awaitingUpgrades,
  campaignRuleset,
  chooseTower,
  chooseUpgrade,
  continueLevel,
  levelOutcome,
  levelSetup,
  newCampaign,
  newCarry,
  recordLevel,
  recordingTag,
  type CampaignLevelSetup,
  type CampaignSave,
} from '@bollfort/campaign';
import {
  ACHIEVEMENT_IDS,
  BALANCED,
  defaultAchievements,
  type AchievementId,
  type BotSetup,
  type CampaignDifficulty,
  type ConfigBundle,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import {
  Rng,
  createMatch,
  drainEvents,
  step,
  streamFor,
  type MatchEvent,
  type MatchState,
} from '@bollfort/sim';

/** What `--campaign` plays with bots (docs/CAMPAIGN.md CA12). */
export interface CampaignRun {
  /** A level, 1 to 6, played alone from a fresh start; or `all`, whole campaigns. */
  campaign: number | 'all';
  /** Its players, 1 to 3, all bots of the level played: a co-op team planning as one. */
  players: number;
  difficulty: CampaignDifficulty;
  /** Bot levels, each played through the same seeds: a sweep, never seats. */
  levels: readonly number[];
  matches: number;
  seed: number;
  /** A single level's upgrades for the bot (CAMPAIGN §10), as if chosen before it. */
  upgrades: readonly UpgradeKind[];
  /** The tower it brings with the Special tower card, or null. */
  tower: TowerVariant | null;
  maxTicks: number;
  stats: string | null;
  levelTable: string | null;
  /** What each seat would have earned of the Steam achievements, and the feats they read. */
  achievements: boolean;
}

/**
 * One seat's level as the Steam achievements see it (docs/STEAM_ACHIEVEMENTS.md §4.3): what it
 * would have earned, every seat taken for a person, and the counts the campaign's thresholds are
 * set from — the most grunts one piece walled in, the most ships sunk in one combat phase, the
 * ships sunk in all.
 */
interface SeatFeats {
  level: number;
  unlocked: readonly AchievementId[];
  kettle: number;
  broadside: number;
  sunk: number;
}

/** Watches a level's seats for `--achievements`. */
class LevelFeats {
  private readonly watchers: AchievementWatcher[];
  private readonly kettles: Map<string, number>[];
  readonly broadside: number[];
  private readonly barrage: number[];

  constructor(
    players: number,
    private readonly botLevel: number,
  ) {
    const levels = Array.from({ length: players }, () => null);
    this.watchers = levels.map(
      (_, seat) => new AchievementWatcher(defaultAchievements, { seat, levels }),
    );
    this.kettles = levels.map(() => new Map());
    this.broadside = levels.map(() => 0);
    this.barrage = levels.map(() => 0);
  }

  observe(state: MatchState, events: readonly MatchEvent[]): void {
    for (const watcher of this.watchers) watcher.observe(state, events);
    for (const e of events) {
      if (e.kind === 'phase_changed' && e.phase === 'combat') this.barrage.fill(0);
      if (e.kind === 'ship_sunk') {
        this.barrage[e.player] = (this.barrage[e.player] ?? 0) + 1;
        this.broadside[e.player] = Math.max(this.broadside[e.player] ?? 0, this.barrage[e.player]!);
      }
      if (e.kind === 'grunt_killed' && e.how === 'walled') {
        const kettle = this.kettles[e.player];
        kettle?.set(String(e.tick), (kettle.get(String(e.tick)) ?? 0) + 1);
      }
    }
  }

  seats(): SeatFeats[] {
    return this.watchers.map((watcher, seat) => ({
      level: this.botLevel,
      unlocked: watcher.unlocked,
      kettle: Math.max(0, ...(this.kettles[seat]?.values() ?? [])),
      broadside: this.broadside[seat] ?? 0,
      sunk: watcher.stats.ships_sunk,
    }));
  }
}

/** A bot's counts of where its build phases left their plan, summed over a level. */
interface BotCounts {
  /** Build phases played from a plan made in advance. */
  planned: number;
  diverged: number;
  gaveUp: number;
}

/**
 * Plays one level with a bot in each seat — a co-op team of bots plans its build phases as one
 * (`TeamBoard`), so a teammate's pieces turn no grunt its plan did not see — their stream drawn
 * from `botSeed`, which changes with each try: a continue replays the level's seed, and bots
 * drawing the same would lose it the same way.
 */
function playLevel(
  bundle: ConfigBundle,
  setup: CampaignLevelSetup,
  bot: BotSetup,
  botSeed: number,
  sampler: RoundStats,
  maxTicks: number,
  counts: BotCounts,
  feats: LevelFeats | null = null,
): MatchState {
  const state = createMatch({
    seed: setup.seed,
    ruleset: campaignRuleset(bundle.campaign, bundle.ruleset, setup),
    terrainConfig: bundle.terrain,
    // A campaign's players are one team (CAMPAIGN §6.1), as a room seats them.
    players: botNames(setup.players).map((name) => ({ name, isBot: true, team: 0 })),
  });
  const rng = new Rng(botSeed);
  const slots = new PlanningSlots(bundle.ai.plansPerTick, bundle.ai.planning.stepsPerTick);
  const bots = state.players.map((p) => new Bot(p.id, bot, bundle.ai, slots));
  const plans = new Set<unknown>();
  while (state.phase !== 'game_over' && state.tick < maxTicks) {
    takeBotTurns(state, rng, (player) => bots[player]);
    for (const b of bots) if (b.lastPlan !== null) plans.add(b.lastPlan);
    step(state);
    const events = drainEvents(state);
    sampler.observe(state, events);
    feats?.observe(state, events);
  }
  counts.planned += plans.size;
  for (const b of bots) {
    counts.diverged += b.diverged;
    counts.gaveUp += b.gaveUp;
  }
  return state;
}

/** `--campaign N|all` with bots: single levels from a fresh start, or whole campaigns. */
export function runCampaigns(bundle: ConfigBundle, run: CampaignRun): void {
  const rows: StatRow[] = [];
  const counts: BotCounts = { planned: 0, diverged: 0, gaveUp: 0 };
  const runs: { level: number; seed: number; save: CampaignSave }[] = [];
  const feats: SeatFeats[] | null = run.achievements ? [] : null;
  const started = performance.now();

  for (const botLevel of run.levels) {
    const bot: BotSetup = { level: botLevel, personality: BALANCED };
    for (let m = 0; m < run.matches; m++) {
      const seed = run.seed + m;
      if (run.campaign === 'all') {
        const save = playCampaign(bundle, run, bot, seed, rows, counts, feats);
        runs.push({ level: botLevel, seed, save });
        console.log(`  L${botLevel} seed ${seed}: ${campaignLine(bundle, save)}`);
      } else {
        const level = run.campaign - 1;
        const carry = newCarry(bundle.campaign, run.difficulty, run.players);
        const setup: CampaignLevelSetup = {
          difficulty: run.difficulty,
          level,
          players: run.players,
          seed: streamFor(seed, `campaign-level:${level}`).nextU32(),
          carry: {
            ...carry,
            upgrades: carry.upgrades.map(() => [...run.upgrades]),
            towers: carry.towers.map(() => run.tower),
            roundsPlayed: 0,
          },
        };
        const id = `sim-L${botLevel}-${seed}`;
        const sampler = new RoundStats(bundle, id, seed, () => bot, 1);
        const watch = feats === null ? null : new LevelFeats(run.players, botLevel);
        playLevel(bundle, setup, bot, seed, sampler, run.maxTicks, counts, watch);
        rows.push(...sampler.rows);
        if (watch !== null) feats?.push(...watch.seats());
      }
    }
  }

  const levels = levelRows(bundle.campaign, rows);
  if (run.campaign !== 'all') summariseLevels(levels);
  else summariseCampaigns(bundle, runs, levels);
  console.log(
    `\n  build phases planned ${counts.planned}, left mid-phase ${counts.diverged}, ` +
      `given up ${counts.gaveUp}` +
      `  (${((performance.now() - started) / 1000).toFixed(0)} s)`,
  );
  if (feats !== null) summariseFeats(feats);
  if (run.stats !== null) {
    writeFileSync(run.stats, statsCsv(rows), 'utf8');
    console.log(`  ${rows.length} row(s) written to ${run.stats}`);
  }
  if (run.levelTable !== null) {
    writeFileSync(run.levelTable, levelsCsv(levels), 'utf8');
    console.log(`  ${levels.length} level(s) written to ${run.levelTable}`);
  }
}

/**
 * A whole campaign played by one bot through `run.ts`, as a page plays it: a level lost is played
 * again from its start, free in its first round or for a continue, until the campaign is won or
 * out of continues.
 */
function playCampaign(
  bundle: ConfigBundle,
  run: CampaignRun,
  bot: BotSetup,
  seed: number,
  rows: StatRow[],
  counts: BotCounts,
  feats: SeatFeats[] | null,
): CampaignSave {
  const config = bundle.campaign;
  let save = newCampaign(config, {
    id: `sim-L${bot.level}-${seed}`,
    difficulty: run.difficulty,
    names: botNames(run.players),
    seed,
    now: '',
  });
  // Bounded, should a rule ever let a campaign go round for good (Easy has no limit of continues).
  for (let tries = 0; tries < 60 && !save.finished; tries++) {
    if (save.defeated) save = continueLevel(save, '');
    // A bot takes the first card of every offer: the offer is drawn at random already, so whole
    // campaigns see every upgrade (CAMPAIGN §10).
    // The Special tower card opens a choice of towers: the bot takes the first of those too.
    while (awaitingUpgrades(save)) {
      const towers = save.towerOffers.findIndex((o) => o !== null);
      if (towers >= 0) {
        save = chooseTower(save, towers, save.towerOffers[towers]?.[0] as TowerVariant, '');
        continue;
      }
      const player = save.offers.findIndex((o) => o !== null);
      save = chooseUpgrade(config, save, player, save.offers[player]?.[0] as UpgradeKind, '');
    }
    const tag = recordingTag(save);
    const id = `${save.id}-s${tag.stage}-t${tag.attempt}`;
    const sampler = new RoundStats(bundle, id, seed, () => bot, tag.attempt);
    const botSeed = streamFor(seed, `campaign-bot:${tag.stage}:${tag.attempt}`).nextU32();
    const watch = feats === null ? null : new LevelFeats(run.players, bot.level);
    const state = playLevel(
      bundle,
      levelSetup(config, save),
      bot,
      botSeed,
      sampler,
      run.maxTicks,
      counts,
      watch,
    );
    rows.push(...sampler.rows);
    if (watch !== null) feats?.push(...watch.seats());
    if (state.phase !== 'game_over') break;
    save = recordLevel(config, save, levelOutcome(state), '');
  }
  return save;
}

/**
 * `--achievements`: by bot level, the share of seat-levels earning each achievement a level can
 * give, and the spread of the counts the campaign's thresholds read (STEAM_ACHIEVEMENTS.md §4.3).
 */
function summariseFeats(feats: readonly SeatFeats[]): void {
  const groups = [...new Set(feats.map((f) => f.level))];
  const of = (level: number): SeatFeats[] => feats.filter((f) => f.level === level);
  const width = 22;
  console.log(
    '\nachievements by seat-level' +
      '\n' +
      'achievement'.padEnd(width) +
      groups.map((g) => `L${g} (${of(g).length})`.padStart(12)).join(''),
  );
  const pct = (n: number, d: number): string => `${Math.round((100 * n) / Math.max(1, d))}%`;
  for (const id of ACHIEVEMENT_IDS) {
    if (!feats.some((f) => f.unlocked.includes(id))) continue;
    const cells = groups.map((g) =>
      pct(of(g).filter((f) => f.unlocked.includes(id)).length, of(g).length).padStart(12),
    );
    console.log(id.padEnd(width) + cells.join(''));
  }
  const spread = (name: string, count: (f: SeatFeats) => number): void => {
    console.log(`\n${name}: share of seat-levels reaching at least n`);
    for (const n of [2, 3, 4, 5, 6, 8]) {
      const cells = groups.map((g) =>
        pct(of(g).filter((f) => count(f) >= n).length, of(g).length).padStart(12),
      );
      console.log(`  ${n}`.padEnd(width) + cells.join(''));
    }
  };
  spread('grunts walled in by one piece (Kettled)', (f) => f.kettle);
  spread('ships sunk in one combat phase (Broadside)', (f) => f.broadside);
  const mean = (xs: number[]): string =>
    (xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)).toFixed(1);
  console.log(
    '\nships sunk a seat-level'.padEnd(width + 1) +
      groups.map((g) => mean(of(g).map((f) => f.sunk)).padStart(12)).join(''),
  );
}

/** The seats' names: `Bot` solo, `Bot 1` to `Bot 3` in co-op. */
function botNames(players: number): string[] {
  return players === 1 ? ['Bot'] : Array.from({ length: players }, (_, k) => `Bot ${k + 1}`);
}

/** How far a campaign got: won, or the stage it ended on, with its continues and points. */
function campaignLine(bundle: ConfigBundle, save: CampaignSave): string {
  const order = bundle.campaign.difficulties[save.difficulty].levelOrder;
  const won = save.finished && save.history.at(-1)?.result === 'cleared';
  const reached = won ? 'WON' : `ended at stage ${save.stage + 1}/${order.length}`;
  const score = save.carry.scores.reduce((a, b) => a + b, 0);
  return (
    `${reached}${save.finished ? '' : ' (unfinished)'}, ${save.carry.continuesUsed} continue(s), ` +
    `${save.history.length} level(s) played, ${score} pts`
  );
}

/** Whole campaigns by bot level: won, stages reached, continues, and then their levels. */
function summariseCampaigns(
  bundle: ConfigBundle,
  runs: readonly { level: number; save: CampaignSave }[],
  levels: readonly LevelRow[],
): void {
  summariseLevels(levels);
  const stages = (save: CampaignSave): number =>
    save.finished && save.history.at(-1)?.result === 'cleared'
      ? bundle.campaign.difficulties[save.difficulty].levelOrder.length
      : save.stage;
  console.log('\ncampaigns by bot level: won, stages cleared (mean, each), continues (mean)');
  for (const level of [...new Set(runs.map((r) => r.level))]) {
    const mine = runs.filter((r) => r.level === level).map((r) => r.save);
    const won = mine.filter((s) => s.finished && s.history.at(-1)?.result === 'cleared').length;
    const cleared = mine.map(stages);
    const mean = (xs: number[]): string =>
      (xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)).toFixed(1);
    console.log(
      `  L${level}  ${won}/${mine.length} won  stages ${mean(cleared)} [${cleared.join(' ')}]` +
        `  continues ${mean(mine.map((s) => s.carry.continuesUsed))}`,
    );
  }
}

/**
 * Campaign levels played, people's or bots', as the console shows them (docs/CAMPAIGN.md CA12):
 * a line per level, then each level's results by difficulty and who played it.
 */
export function summariseLevels(levels: readonly LevelRow[]): void {
  if (levels.length === 0) return;
  console.log('\ncampaign levels:');
  for (const l of levels) {
    const points = l.territoryPoints + l.gunPoints + l.shipPoints + l.gruntKillPoints;
    const aim = l.shotsAtSea === 0 ? '-' : `${Math.round((100 * l.shipHits) / l.shotsAtSea)}%`;
    console.log(
      `  ${l.match}  ${l.difficulty} L${l.campaignLevel} try ${l.attempt || '?'} ${l.upgrades || 'no upgrades'}` +
        `  ${l.seats}  ${l.end} after ${l.rounds}  ${points} pts (+${l.clearPoints})` +
        `  sunk ${l.raidersSunk}/${l.transportsSunk}/${l.frostshipsSunk}` +
        ` of ${l.raidersArrived}/${l.transportsArrived}/${l.frostshipsArrived}` +
        `  grunts ${l.gruntsShot + l.gruntsWalled}/${l.gruntsLanded}` +
        `  castles taken ${l.castlesTaken}  hits ${l.shipHits}/${l.shotsAtSea} (${aim})` +
        (l.minesLaid === 0 ? '' : `  mines ${l.mineHits}/${l.minesLaid}`),
    );
  }

  const groups = new Map<string, LevelRow[]>();
  for (const l of levels) {
    const key = `${l.difficulty} L${l.campaignLevel} ${l.seats}`;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  if (groups.size === levels.length) return;
  console.log('\n  by level and seats: played, cleared by threat / by the round limit, lost');
  for (const [key, group] of groups) {
    const n = (end: LevelRow['end']): number => group.filter((l) => l.end === end).length;
    const rounds = group.reduce((sum, l) => sum + l.rounds, 0) / group.length;
    console.log(
      `  ${key.padEnd(28)} ${String(group.length).padStart(3)}  ${n('threat')} / ` +
        `${n('round_limit')}, ${n('lost')} lost  ${rounds.toFixed(1)} rounds`,
    );
  }
}
