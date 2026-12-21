import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs as parseFlags } from 'node:util';

import {
  BALANCED,
  CAMPAIGN_DIFFICULTIES,
  UPGRADE_KINDS,
  CAMPAIGN_LEVELS,
  MAX_LEVEL,
  MIN_LEVEL,
  RulesetSchema,
  TOWER_VARIANTS,
  parsePersonality,
  personalityWords,
  validateConfigBundle,
  applyMutators,
  mutatorsProblem,
  type AiConfig,
  type BotSetup,
  type CampaignDifficulty,
  AiConfigSchema,
  CampaignConfigSchema,
  type CampaignLevelRules,
  type ConfigBundle,
  type Personality,
  type Ruleset,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import { loadConfigBundle } from '@bollfort/config/node';
import { campaignRuleset, newCarry } from '@bollfort/campaign';
import { Bot, PlanningSlots, dealPersonalities, drawnSpecial, takeBotTurns } from '@bollfort/ai';
import {
  Rng,
  createMatch,
  drainEvents,
  generateCampaignTerrain,
  generateTerrain,
  hashMatchState,
  renderAscii,
  seatOrder,
  step,
  type Action,
  type MatchState,
} from '@bollfort/sim';
import { MatchRecorder } from '@bollfort/protocol';

import { repoRoot, usageError, wholeNumber } from './cli.js';
import { replayAchievements, replayAll } from './replay.js';
import { runCampaigns, summariseLevels } from './campaign.js';
import { runTournaments } from './tournament.js';
import { summariseStats } from './summary.js';
import {
  RoundStats,
  levelRows,
  levelsCsv,
  outcomeOf,
  outcomesCsv,
  statsCsv,
  type MatchOutcome,
  type StatRow,
} from '@bollfort/analysis';

/**
 * Headless harness: runs matches with no renderer.
 *
 * Its job is to catch what a UI cannot show you — a phase machine that stalls, a
 * seed that generates no valid map, a replay that does not reproduce. Beyond the
 * outcome it can also record, per round, the handful of quantities every open
 * question about the bots turns out to be about: see `--stats`.
 */

interface Args {
  matches: number;
  players: number;
  seed: number;
  maxTicks: number;
  map: boolean;
  /**
   * A campaign level, 1 to 6, whose map `--map` prints or which bots play alone; `all`, whole
   * campaigns played by bots (CA12); null for versus play.
   */
  campaign: number | 'all' | null;
  /**
   * A campaign level's upgrades for its bot (CAMPAIGN §10), `--upgrades shotSpeed+firstHit`; an
   * upgrade's value other than the config's as `shotSpeed@1.5`, for tuning.
   */
  upgrades: UpgradeKind[];
  /** The tower the bot brings with the Special tower card, or null. */
  tower: TowerVariant | null;
  /** The upgrades' values the command line set, over `campaign.upgrades`. */
  upgradeValues: Partial<Record<UpgradeKind | 'roundCannons', number>>;
  difficulty: CampaignDifficulty;
  /** Skill level per seat, repeating if shorter than the table. */
  levels: number[];
  /** Personality per seat, repeating; `dealt` deals one from the seed as a match does. */
  personalities: (Personality | 'dealt')[];
  /** Whether the matches play special towers (`--specials on`). */
  specials: boolean;
  /** The mutators played (`--mutators suddenDeath,sprint`, docs/MUTATORS.md). */
  mutators: string[];
  /** Each seat's tower, repeating: a kind, none, or `random` — drawn as a match draws a bot's. */
  towers: (TowerVariant | null | 'random')[];
  stats: string | null;
  /** A row per campaign level played (`levelRows`), with `--replay`. */
  levelTable: string | null;
  /** One row per match: who won, how it ended, the final scores (`MatchOutcome`). */
  outcomes: string | null;
  /** Players per team; 1 is free-for-all. Seats go into teams in order, then shuffle. */
  teams: number;
  /** Overrides `scoring.maxRounds`; undefined keeps the ruleset's, null lifts the cap. */
  maxRounds: number | null | undefined;
  /** Recordings to replay, files or directories of them, instead of running bots. */
  replay: string[];
  /** With `--replay`: what each seat would have earned of the Steam achievements. */
  achievements: boolean;
  /** Per seat, repeating: whether its bot plays each build phase out in advance. */
  plans: boolean[];
  /** Every planned phase's strategies and their scores, a JSON line each. */
  planLog: string | null;
  /** A folder to write each match into as a recording, as the server would, for tools reading them. */
  record: string | null;
  /** The strategies a planning bot weighs, by name; all when null. */
  planSet: string[] | null;
  /** Simulated pieces a tick the table's planning bots share; unlimited when null. */
  planSteps: number | null;
  /** Per seat, repeating: the minimum of guns a plan should leave; the config's when null. */
  minGuns: number[] | null;
  /** Per seat, repeating: whether it fails a round on purpose short of them. */
  failOnPurpose: boolean[] | null;
  /** Ruleset values to override, `path=json` each (`--set`). */
  set: string[];
  /** The bots' config values to override, `path=json` each (`--ai-set`). */
  aiSet: string[];
  /** The campaign config's values to override, `path=json` each (`--campaign-set`). */
  campaignSet: string[];
}

/**
 * The ruleset with `--set` values written over it, `specials.architect.3.repairRadius=2.6`
 * each, the value read as JSON and the whole checked by the schema as the file is: a soak
 * tries a lever without editing config/, which a soak running beside it would read.
 */
function withOverrides(ruleset: Ruleset, overrides: readonly string[]): Ruleset {
  return overridden(ruleset, RulesetSchema, overrides, '--set');
}

/**
 * Values written over a config file's, `path=json` each, checked by its schema: the ruleset's
 * (`--set`), the bots' (`--ai-set aim.laysMines=false`, CAMPAIGN §10.1), or the campaign's
 * (`--campaign-set fleet.aim.stoneOncePerBattle=true`).
 */
function overridden<T>(
  config: T,
  schema: {
    safeParse(value: unknown): { success: true; data: T } | { success: false; error: Error };
  },
  overrides: readonly string[],
  flag: string,
): T {
  const out = structuredClone(config) as unknown as Record<string, unknown>;
  for (const override of overrides) {
    const eq = override.indexOf('=');
    if (eq < 1) usageError(`${flag} wants path=value, not ${override}`);
    const path = override.slice(0, eq).split('.');
    let value: unknown;
    try {
      value = JSON.parse(override.slice(eq + 1));
    } catch {
      usageError(`${flag} ${override}: the value is not JSON`);
    }
    let node = out;
    for (const key of path.slice(0, -1)) {
      const next = node[key];
      if (typeof next !== 'object' || next === null) usageError(`${flag}: no ${path.join('.')}`);
      node = next as Record<string, unknown>;
    }
    // A key the file leaves out may be set — a tower on trial, kept out of the default ruleset
    // (`specials.firering`); the schemas are strict, so a key misspelt is refused all the same.
    const last = path.at(-1) as string;
    node[last] = value;
  }
  const parsed = schema.safeParse(out);
  if (!parsed.success) usageError(`${flag}: ${parsed.error.message}`);
  return parsed.data;
}

/**
 * Seat levels: one sets the whole table; a comma-separated list sets each seat in turn
 * and repeats if it is shorter than the table. A table of identical bots answers "do
 * matches end?" but cannot answer "does Level 8 beat Level 5?", the ladder 11.6 tunes.
 */
function parseLevels(value: string | undefined): number[] | null {
  if (value === undefined) return null;
  const levels = value.split(',').map((n) => Number(n.trim()));
  if (levels.some((l) => !Number.isInteger(l) || l < MIN_LEVEL || l > MAX_LEVEL)) return null;
  return levels;
}

/** Seat personalities, likewise: `offensive`, `defensive,balanced`, or `dealt`. */
/** Seat towers, each at its cost: `bertha3`, `none`, `random`, or a list of them. */
function parseTowers(value: string | undefined): (TowerVariant | null | 'random')[] | null {
  if (value === undefined) return ['random'];
  const out: (TowerVariant | null | 'random')[] = [];
  for (const text of value.split(',').map((t) => t.trim())) {
    if (text === 'none') out.push(null);
    else if (text === 'random' || (TOWER_VARIANTS as readonly string[]).includes(text)) {
      out.push(text as TowerVariant | 'random');
    } else return null;
  }
  return out;
}

function parsePersonalities(value: string | undefined): (Personality | 'dealt')[] | null {
  if (value === undefined) return null;
  const out: (Personality | 'dealt')[] = [];
  for (const text of value.split(',').map((t) => t.trim())) {
    if (text === 'dealt') {
      out.push('dealt');
      continue;
    }
    const personality = parsePersonality(text);
    if (personality === null) return null;
    out.push(personality);
  }
  return out;
}

const USAGE =
  'usage: npm start -w @bollfort/headless -- [--matches N] [--players N] [--seed N] ' +
  '[--max-ticks N] [--max-rounds N|none] [--teams N] [--level 1-10[,...]] ' +
  '[--personality offensive|dealt|...[,...]] [--specials on|off] [--mutators id[,...]] [--special bertha2|bertha3|architect2|architect3|lightning2|lightning3|biggest2|biggest3|laser2|laser3|frost2|frost3|lullaby2|lullaby3|subwoofer2|subwoofer3|drone2|drone3|none|random[,...]] [--plans 1,0[,...]] [--set path=json ...] [--stats FILE] [--outcomes FILE] [--record DIR] [--map [--campaign 1-6 [--difficulty easy|normal|veteran|legend]]]\n' +
  '       npm start -w @bollfort/headless -- --campaign 1-6|all [--players 1-3] [--difficulty D] [--level 1-10[,...]] [--matches N] [--seed N] [--upgrades ${UPGRADE_KINDS.join(' +
  ')}] [--stats FILE] [--level-table FILE] [--achievements]\n' +
  '       npm start -w @bollfort/headless -- --replay recordings/ [more files or dirs] [--stats FILE] [--level-table FILE] [--achievements]\n' +
  '       npm start -w @bollfort/headless -- --tournament [--help for its flags]';

/**
 * The flags, refused whole when one is unknown, lacks its value or is not a number: they
 * were once read loosely, so a typo ran the defaults and `--stats --level 5` wrote a file
 * called `--level`. What `--replay` replays are the arguments that are not flags.
 */
function parseArgs(argv: string[]): Args {
  let parsed: ReturnType<typeof parseFlags<{ options: typeof FLAGS; allowPositionals: true }>>;
  try {
    parsed = parseFlags({ args: argv, options: FLAGS, allowPositionals: true, strict: true });
  } catch (error) {
    usageError(`${(error as Error).message}\n${USAGE}`);
  }
  const { values, positionals } = parsed;
  if (values.help === true) {
    console.log(USAGE);
    process.exit(0);
  }
  if (positionals.length > 0 && values.replay !== true) {
    usageError(`unexpected ${positionals.join(' ')}: only --replay takes files\n${USAGE}`);
  }
  if (values.achievements === true && values.replay !== true && values.campaign === undefined) {
    usageError(
      '--achievements reads recordings or campaign levels: use it with --replay or --campaign',
    );
  }
  if (values.replay === true && positionals.length === 0) {
    usageError('--replay wants recordings: files, or directories of them');
  }
  const levels = values.level === undefined ? [5] : parseLevels(values.level);
  if (levels === null)
    usageError(`--level wants ${MIN_LEVEL}-${MAX_LEVEL}, or a comma-separated list`);
  // Balanced unless asked, so a soak measures what it says rather than a random draw.
  const personalities =
    values.personality === undefined ? [BALANCED] : parsePersonalities(values.personality);
  if (personalities === null) {
    usageError('--personality wants trait values joined by -, "dealt", or a list');
  }
  if (values.specials !== undefined && values.specials !== 'on' && values.specials !== 'off') {
    usageError('--specials wants on or off');
  }
  const mutators = (values.mutators ?? '').split(',').filter((id) => id !== '');
  const refused = mutatorsProblem(bundle.mutators, mutators);
  if (refused !== null) {
    usageError(`--mutators: ${refused}; known: ${Object.keys(bundle.mutators).join(', ')}`);
  }
  const towers = parseTowers(values.special);
  if (towers === null) usageError(`--special wants ${TOWER_VARIANTS.join(', ')}, none or random`);
  const number = (flag: keyof typeof values, fallback: number, min: number): number => {
    const value = values[flag];
    return typeof value === 'string' ? wholeNumber(flag, value, min) : fallback;
  };
  return {
    matches: number('matches', 20, 1),
    // A campaign is played by one to three; versus play needs two at least.
    players: number(
      'players',
      values.campaign === undefined ? 3 : 1,
      values.campaign === undefined ? 2 : 1,
    ),
    seed: number('seed', 1, 0),
    maxTicks: number('max-ticks', 150_000, 1),
    map: values.map === true,
    campaign: campaignLevel(values.campaign),
    ...campaignUpgrades(values.upgrades),
    difficulty: campaignDifficulty(values.difficulty),
    levels,
    personalities,
    specials: values.specials === 'on',
    mutators,
    towers,
    stats: values.stats ?? null,
    levelTable: values['level-table'] ?? null,
    outcomes: values.outcomes ?? null,
    maxRounds:
      values['max-rounds'] === undefined
        ? undefined
        : values['max-rounds'] === 'none'
          ? null
          : number('max-rounds', 0, 1),
    teams: number('teams', 1, 1),
    replay: values.replay === true ? positionals : [],
    achievements: values.achievements === true,
    planLog: values['plan-log'] ?? null,
    record: values.record ?? null,
    planSet: values['plan-set']?.split(',') ?? null,
    planSteps: values['plan-steps'] === undefined ? null : Number(values['plan-steps']),
    minGuns: values['min-guns']?.split(',').map(Number) ?? null,
    failOnPurpose: values['fail-on-purpose']?.split(',').map((v) => v.trim() === '1') ?? null,
    plans: values.plans?.split(',').map((v) => v.trim() === '1') ?? [bundle.ai.planning.enabled],
    set: values.set ?? [],
    aiSet: values['ai-set'] ?? [],
    campaignSet: values['campaign-set'] ?? [],
  };
}

const FLAGS = {
  matches: { type: 'string' },
  players: { type: 'string' },
  seed: { type: 'string' },
  'max-ticks': { type: 'string' },
  'max-rounds': { type: 'string' },
  teams: { type: 'string' },
  level: { type: 'string' },
  personality: { type: 'string' },
  specials: { type: 'string' },
  mutators: { type: 'string' },
  special: { type: 'string' },
  plans: { type: 'string' },
  'plan-log': { type: 'string' },
  record: { type: 'string' },
  'plan-set': { type: 'string' },
  'plan-steps': { type: 'string' },
  'min-guns': { type: 'string' },
  'fail-on-purpose': { type: 'string' },
  set: { type: 'string', multiple: true },
  'ai-set': { type: 'string', multiple: true },
  'campaign-set': { type: 'string', multiple: true },
  stats: { type: 'string' },
  'level-table': { type: 'string' },
  outcomes: { type: 'string' },
  map: { type: 'boolean' },
  campaign: { type: 'string' },
  upgrades: { type: 'string' },
  difficulty: { type: 'string' },
  replay: { type: 'boolean' },
  achievements: { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

function describeOutcome(state: MatchState): string {
  if (state.phase !== 'game_over') return `unfinished (${state.phase}, round ${state.round})`;
  if (state.draw) return 'draw';
  if (state.winners.length === 0) return 'no winner';
  const who = state.winners.map((id) => `player ${id}`).join(' + ');
  return state.endedBy === 'round_cap' ? `${who} on points` : `${who} last standing`;
}

// ------------------------------------------------------------------------- teams

/** Each seat's team: seats go into teams in order, as a room's default table has them. */
function teamsBySeat(players: number, size: number): number[] {
  return Array.from({ length: players }, (_, seat) => (size > 1 ? Math.floor(seat / size) : seat));
}

/**
 * Each player's team, by player id, seated the way a room seats them: seats go into
 * teams in order, then each seat is dealt its island from the seed (`seatOrder`).
 */
function teamSeating(seed: number, players: number, size: number): number[] {
  const teams = teamsBySeat(players, size);
  const order = seatOrder(seed, teams, bundle.terrain);
  const byPlayer = new Array<number>(players).fill(0);
  order.forEach((player, seat) => {
    byPlayer[player] = teams[seat] as number;
  });
  return byPlayer;
}

/** How a match's teams sat, and how it ended. */
interface TeamLayout {
  /** Mean distance between a team's islands, by team, in tiles. */
  spread: number[];
  winners: number[];
  byElimination: boolean;
  rounds: number;
}

/**
 * How far apart each team's islands are. Random seating can put teammates side by side
 * one match and across the map the next; on a map with every position symmetric that
 * should not decide anything, and this is how to see whether it does.
 */
function teamLayout(state: MatchState): TeamLayout {
  const centre = state.players.map((p) => {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let i = 0; i < state.islandId.length; i++) {
      if (state.islandId[i] !== p.islandId) continue;
      sx += i % state.width;
      sy += Math.floor(i / state.width);
      n++;
    }
    return { x: sx / Math.max(1, n), y: sy / Math.max(1, n) };
  });
  const teams = [...new Set(state.players.map((p) => p.team))].sort((a, b) => a - b);
  const spread = teams.map((team) => {
    const members = state.players.filter((p) => p.team === team).map((p) => centre[p.id]!);
    let total = 0;
    let pairs = 0;
    for (let a = 0; a < members.length; a++) {
      for (let b = a + 1; b < members.length; b++) {
        total += Math.hypot(members[a]!.x - members[b]!.x, members[a]!.y - members[b]!.y);
        pairs++;
      }
    }
    return pairs === 0 ? 0 : total / pairs;
  });
  const winners = [...new Set(state.winners.map((id) => state.players[id]!.team))];
  return { spread, winners, byElimination: state.endedBy === 'elimination', rounds: state.round };
}

function summariseTeams(layouts: TeamLayout[]): void {
  console.log('\nteams:');
  const teamCount = layouts[0]?.spread.length ?? 0;
  for (let team = 0; team < teamCount; team++) {
    const won = layouts.filter((l) => l.winners.length === 1 && l.winners[0] === team).length;
    console.log(`  team ${String.fromCharCode(65 + team)} won ${won} of ${layouts.length}`);
  }
  const shared = layouts.filter((l) => l.winners.length !== 1).length;
  if (shared > 0) console.log(`  shared or drawn ${shared}`);

  const eliminated = layouts.filter((l) => l.byElimination).length;
  const rounds = layouts.reduce((sum, l) => sum + l.rounds, 0) / layouts.length;
  console.log(`  ${eliminated} ended by elimination; ${rounds.toFixed(1)} rounds on average`);

  // Where one team sat more tightly than another, did that help? Relative to the match's
  // own geometry — island size, and so every distance, changes from seed to seed — a team
  // is more compact if its spread is under 90% of the widest team's.
  const uneven = layouts.filter((l) => Math.min(...l.spread) < 0.9 * Math.max(...l.spread));
  const compactWon = uneven.filter(
    (l) => l.winners.length === 1 && l.spread[l.winners[0]!]! === Math.min(...l.spread),
  ).length;
  if (uneven.length > 0) {
    const fair = (1 / teamCount) * uneven.length;
    console.log(
      `  where teams sat unevenly (${uneven.length} matches), the most compact won ${compactWon}` +
        ` — ${fair.toFixed(1)} if it made no difference`,
    );
  }
  if (uneven.length < layouts.length) {
    console.log(`  ${layouts.length - uneven.length} matches seated every team alike`);
  }
}

// -------------------------------------------------------------------------- run

// Whole tournaments by rolls (ARCHIVE 13w): flags of their own, and no match is run.
if (process.argv[2] === '--tournament') {
  runTournaments(process.argv.slice(2), loadConfigBundle(repoRoot));
  process.exit(0);
}

const bundle = loadConfigBundle(repoRoot);
const args = parseArgs(process.argv.slice(2));
bundle.ruleset = withOverrides(bundle.ruleset, args.set);
bundle.ai = overridden(bundle.ai, AiConfigSchema, args.aiSet, '--ai-set');
bundle.campaign = overridden(
  bundle.campaign,
  CampaignConfigSchema,
  args.campaignSet,
  '--campaign-set',
);

const problems = validateConfigBundle(bundle);
if (problems.length > 0) {
  console.error(`configuration is invalid:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}

if (args.replay.length > 0 && args.achievements) {
  replayAchievements(args.replay);
  process.exit(0);
}

if (args.replay.length > 0) {
  const rows = replayAll(bundle, args.replay);
  if (args.stats !== null) {
    writeFileSync(args.stats, statsCsv(rows), 'utf8');
    console.log(`\n${rows.length} row(s) written to ${args.stats}`);
  }
  summariseStats(rows);
  // Campaign levels among them (CA12): a row each.
  const levels = levelRows(bundle.campaign, rows);
  summariseLevels(levels);
  if (args.levelTable !== null) {
    writeFileSync(args.levelTable, levelsCsv(levels), 'utf8');
    console.log(`
${levels.length} level(s) written to ${args.levelTable}`);
  }
  process.exit(0);
}

if (args.campaign !== null && !args.map) {
  // Campaign levels played by bots (docs/CAMPAIGN.md CA12): each `--level` in turn, solo or a
  // co-op team of two or three bots planning as one.
  if (args.players > 3) usageError('--campaign is played by one to three: --players 1-3');
  runCampaigns(
    { ...bundle, campaign: withUpgradeValues(bundle.campaign, args.upgradeValues) },
    {
      campaign: args.campaign,
      players: args.players,
      difficulty: args.difficulty,
      levels: args.levels,
      matches: args.matches,
      seed: args.seed,
      upgrades: args.upgrades,
      tower: args.tower,
      maxTicks: args.maxTicks,
      stats: args.stats,
      levelTable: args.levelTable,
      achievements: args.achievements,
    },
  );
  process.exit(0);
}

if (args.map && args.campaign !== null) {
  if (args.campaign === 'all') usageError('--map prints one level: --campaign 1-6');
  // A campaign level's map (docs/CAMPAIGN.md §3): `--players` 1 to 3.
  const rules = campaignRuleset(bundle.campaign, bundle.ruleset, {
    difficulty: args.difficulty,
    level: args.campaign - 1,
    players: args.players,
    seed: args.seed,
    carry: newCarry(bundle.campaign, args.difficulty, args.players),
  }).campaign as CampaignLevelRules;
  const map = generateCampaignTerrain(rules, bundle.terrain, args.seed);
  const structure = new Uint8Array(map.width * map.height);
  for (const castle of map.castles) {
    for (let oy = 0; oy < castle.h; oy++) {
      for (let ox = 0; ox < castle.w; ox++) {
        structure[(castle.y + oy) * map.width + castle.x + ox] = 2;
      }
    }
  }
  const edges = Object.entries(map.edges)
    .filter(([, open]) => open)
    .map(([side]) => side)
    .join('+');
  const lake = map.sea.reduce((n, s, i) => n + (s === 0 && map.terrain[i] === 0 ? 1 : 0), 0);
  console.log(
    `campaign level ${args.campaign} (${rules.shape}, sea ${edges}), ${args.players}p seed ` +
      `${args.seed} — ${map.width}x${map.height}, land ${map.landArea} ` +
      `(${Math.round((100 * map.landArea) / (map.width * map.height))}%), lake ${lake}, ` +
      `${map.castles.length} castles, ${map.spawnPoints.length} spawn points, ` +
      `${map.attempts} attempt(s)`,
  );
  console.log(renderAscii({ ...map, structure }));
  process.exit(0);
}

if (args.map) {
  // `--teams 2` shows the map a table of teams of two plays on: a ring at six.
  const map = generateTerrain(bundle.terrain, args.players, args.seed, args.teams);
  const structure = new Uint8Array(map.width * map.height);
  for (const castle of map.castles) {
    for (let oy = 0; oy < castle.h; oy++) {
      for (let ox = 0; ox < castle.w; ox++) {
        structure[(castle.y + oy) * map.width + castle.x + ox] = 2;
      }
    }
  }
  console.log(
    `${args.players}p seed ${args.seed} — areas ${map.islandAreas.join('/')}, ` +
      `${map.width}x${map.height}, ${map.attempts} attempt(s)`,
  );
  console.log(renderAscii({ ...map, structure }));
  process.exit(0);
}

/** The rules for a seat's bot: the config's, with its minimum of guns as the flags set it. */
function seatAi(p: number): AiConfig {
  const planning = { ...bundle.ai.planning };
  if (args.minGuns !== null) planning.minGuns = args.minGuns[p % args.minGuns.length] as number;
  if (args.failOnPurpose !== null) {
    planning.failsOnPurpose = args.failOnPurpose[p % args.failOnPurpose.length] as boolean;
  }
  return { ...bundle.ai, planning };
}

/** Whether a seat's bot plays its build phases out in advance (ARCHIVE 13zf). */
function seatPlans(p: number): boolean {
  return args.plans[p % args.plans.length] === true;
}

/** Who sits in each seat — a level and a personality — repeating the lists as needed. */
function seatSetup(p: number, seed: number): BotSetup {
  const personality = args.personalities[p % args.personalities.length] as Personality | 'dealt';
  return {
    level: args.levels[p % args.levels.length] as number,
    // Every seat a bot's, so the table is dealt as a match of bots alone is.
    personality:
      personality === 'dealt'
        ? (dealPersonalities(seed, new Array<boolean>(args.players).fill(true))[p] as Personality)
        : personality,
  };
}
/** The tower a seat brings, when the matches play them: `random` drawn as a match draws it. */
function seatTower(p: number, seed: number): TowerVariant | null {
  if (!args.specials) return null;
  const tower = args.towers[p % args.towers.length] as TowerVariant | null | 'random';
  return tower === 'random' ? drawnSpecial(seed, p, ruleset.specials) : tower;
}

/**
 * How a seat is named in the output: `L5`, with a fixed personality after it, and its tower
 * where the matches play them — so a soak of one tower against none reads by seat.
 */
function seatLabel(p: number): string {
  const personality = args.personalities[p % args.personalities.length] as Personality | 'dealt';
  const level = `L${args.levels[p % args.levels.length]}${seatPlans(p) ? '+plan' : ''}`;
  const tower = args.specials ? ` ${args.towers[p % args.towers.length] ?? 'none'}` : '';
  if (personality === 'dealt') return `${level} dealt${tower}`;
  const words = personalityWords(personality);
  return (words === personalityWords(BALANCED) ? level : `${level} ${words}`) + tower;
}
const table = Array.from({ length: args.players }, (_, p) => seatLabel(p));

console.log(
  // No grid size here: it is measured from the island, which varies a little with the
  // seed, so there is no one figure to quote. `--map` prints each map's own.
  `running ${args.matches} match(es), ${args.players} bots (${table.join(', ')})\n`,
);

const capped =
  args.maxRounds === undefined
    ? bundle.ruleset
    : { ...bundle.ruleset, scoring: { ...bundle.ruleset.scoring, maxRounds: args.maxRounds } };
// The mutators last, as a table applies them: Sudden death and Sprint over the cap.
const ruleset = applyMutators(
  { ...capped, specials: { ...capped.specials, enabled: args.specials } },
  args.mutators,
  bundle.mutators,
);

const layouts: TeamLayout[] = [];
const started = Date.now();
const outcomes = new Map<string, number>();
const wins = new Map<string, number>();
const stats: StatRow[] = [];
const matchOutcomes: MatchOutcome[] = [];
let refusedTotal = 0;
let totalTicks = 0;
let totalRounds = 0;
let unfinished = 0;
// The strategies planning bots chose, by kind, and the phases whose plan did not come true.
const chosenPlans = new Map<string, number>();
const noted = new Set<object>();
let diverged = 0;
let weighedTotal = 0;
let gaveUp = 0;
let hollowKept = 0;
let slips = 0;
let blunders = 0;
// The bots' time on each tick, all their turns together: what a room waits for.
const tickMs: number[] = [];

/** Writes a match as the server records one, every bot seat named by its level and personality. */
function recorderFor(state: MatchState, seed: number): MatchRecorder | null {
  if (args.record === null) return null;
  mkdirSync(args.record, { recursive: true });
  const id = `bots-${args.players}p-${seed}`;
  const file = join(args.record, `${id}.jsonl`);
  writeFileSync(file, '');
  return new MatchRecorder((line) => appendFileSync(file, `${JSON.stringify(line)}\n`), {
    id,
    source: 'local',
    startedAt: new Date().toISOString(),
    code: null,
    seed,
    ruleset: state.ruleset,
    terrain: bundle.terrain,
    players: state.players.map((p) => ({
      name: p.name,
      isBot: true,
      team: p.team,
      level: seatSetup(p.id, seed).level,
      personality: seatSetup(p.id, seed).personality,
      special: p.special,
    })),
  });
}

for (let i = 0; i < args.matches; i++) {
  const seed = args.seed + i;
  const state = createMatch({
    seed,
    ruleset,
    terrainConfig: bundle.terrain,
    players: teamSeating(seed, args.players, args.teams).map((team, p) => ({
      name: `${seatLabel(p)} ${p}`,
      isBot: true,
      team,
      special: seatTower(p, seed),
    })),
  });
  const rng = new Rng(seed);
  const slots = new PlanningSlots(
    bundle.ai.plansPerTick,
    args.planSteps ?? bundle.ai.planning.stepsPerTick,
  );
  const bots = state.players.map(
    (p) =>
      new Bot(p.id, seatSetup(p.id, seed), seatAi(p.id), slots, {
        plansAhead: seatPlans(p.id),
        ...(args.planSet === null ? {} : { planStrategies: args.planSet }),
      }),
  );
  let refused = 0;

  const sampler = new RoundStats(bundle, `sim-${seed}`, seed, (p) => seatSetup(p, seed));
  const recorder = recorderFor(state, seed);

  while (state.phase !== 'game_over' && state.tick < args.maxTicks) {
    const before = state.phase;
    const thinking = performance.now();
    const tick = state.tick;
    const applied: Action[] = [];
    for (const turn of takeBotTurns(state, rng, (player) => bots[player])) {
      if (turn.rejection !== null) refused++;
      else applied.push(turn.action);
    }
    tickMs.push(performance.now() - thinking);
    if (before === 'intermission' && state.pendingPhase === 'build') {
      for (const bot of bots) {
        const plan = bot.lastPlan;
        if (plan === null || noted.has(plan)) continue;
        noted.add(plan);
        weighedTotal += plan.weighed.length;
        chosenPlans.set(plan.name, (chosenPlans.get(plan.name) ?? 0) + 1);
        if (args.planLog !== null) {
          const player = bots.indexOf(bot);
          appendFileSync(
            args.planLog,
            `${JSON.stringify({ seed, round: state.round, player, level: seatSetup(player, seed).level, players: args.players, chosen: plan.name, weighed: plan.weighed })}\n`,
          );
        }
      }
    }
    step(state);
    recorder?.stepped(tick, applied, state);
    const events = drainEvents(state);
    if (args.stats !== null) sampler.observe(state, events);
  }
  stats.push(...sampler.rows);
  for (const bot of bots) {
    diverged += bot.diverged;
    gaveUp += bot.gaveUp;
    hollowKept += bot.hollowKept;
    slips += bot.slips;
    blunders += bot.blunders;
  }
  if (refused > 0) refusedTotal += refused;

  if (args.teams > 1) layouts.push(teamLayout(state));
  const outcome = describeOutcome(state);
  outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
  // A shared win counts for each player who shares it.
  for (const winner of state.phase === 'game_over' ? state.winners : []) {
    const label = seatLabel(winner);
    wins.set(label, (wins.get(label) ?? 0) + 1);
  }
  totalTicks += state.tick;
  totalRounds += state.round;
  if (state.phase !== 'game_over') unfinished++;

  const hash = hashMatchState(state);
  matchOutcomes.push(outcomeOf(`sim-${seed}`, state, (p) => seatSetup(p, seed), hash));

  console.log(
    `  seed ${String(seed).padStart(5)}  ${String(state.round).padStart(3)} rounds  ` +
      `${String(state.tick).padStart(6)} ticks  hash ${hash}  ${outcome}`,
  );
}

const elapsed = Date.now() - started;
console.log(
  `\n${args.matches} matches in ${elapsed}ms (${(elapsed / args.matches).toFixed(1)}ms each)`,
);
console.log(
  `average ${(totalRounds / args.matches).toFixed(1)} rounds, ${(totalTicks / args.matches).toFixed(0)} ticks`,
);
for (const [outcome, count] of [...outcomes].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(4)}  ${outcome}`);
}

if (layouts.length > 0) summariseTeams(layouts);

{
  const sorted = [...tickMs].sort((a, b) => a - b);
  const at = (q: number): string => (sorted[Math.floor(q * (sorted.length - 1))] ?? 0).toFixed(1);
  console.log(
    `\nbots' time a tick: p50 ${at(0.5)} ms, p99 ${at(0.99)} ms, p99.9 ${at(0.999)} ms, worst ${at(1)} ms`,
  );
}

if (chosenPlans.size > 0) {
  const phases = [...chosenPlans.values()].reduce((a, b) => a + b, 0);
  console.log(
    `\nplans chosen, ${(weighedTotal / phases).toFixed(1)} strategies weighed a phase ` +
      `(${diverged} phase(s) went otherwise than planned, ${gaveUp} round(s) given up, ` +
      `${hollowKept} hollow seal(s) kept, ${slips} slip(s), ${blunders} blunder(s)):`,
  );
  for (const [name, count] of [...chosenPlans].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(count).padStart(5)}  ${name}`);
  }
}

// Only meaningful with a mixed table; with one kind of seat it is a seat count, worth
// seeing anyway because a symmetric map is supposed to make it a flat one.
if (new Set(table).size > 1) {
  console.log('\nwins by seat:');
  for (const label of new Set(table)) {
    const seats = table.filter((t) => t === label).length;
    console.log(
      `  ${label.padEnd(12)} ${String(wins.get(label) ?? 0).padStart(3)} (${seats} seat(s))`,
    );
  }
}

if (args.stats !== null) {
  writeFileSync(args.stats, statsCsv(stats), 'utf8');
  summariseStats(stats);
  console.log(`\n${stats.length} row(s) written to ${args.stats}`);
}
if (args.outcomes !== null) writeFileSync(args.outcomes, outcomesCsv(matchOutcomes), 'utf8');

// A bot asking for something the rules refuse is a bug in the bot: everything it
// proposes is derived from the state it was just handed.
if (refusedTotal > 0) {
  console.error(`\n${refusedTotal} action(s) were refused by the rules`);
  process.exit(1);
}
if (unfinished > 0) {
  console.error(
    `\n${unfinished} match(es) did not finish within ${args.maxTicks} ticks. ` +
      `Two evenly matched defenders can hold each other off indefinitely.`,
  );
}

/** `--campaign N`: a campaign level, 1 to 6, or `all`. */
function campaignLevel(value: string | undefined): number | 'all' | null {
  if (value === undefined) return null;
  if (value === 'all') return 'all';
  const level = wholeNumber('campaign', value, 1);
  if (level > CAMPAIGN_LEVELS) usageError(`--campaign wants 1-${CAMPAIGN_LEVELS}`);
  return level;
}

type UpgradeValues = Partial<Record<UpgradeKind | 'roundCannons', number>>;

/** Towers a campaign's bot may be given by `--upgrades`, the Special tower card's (`laser2`). */
function isTowerVariant(text: string): text is TowerVariant {
  return (TOWER_VARIANTS as readonly string[]).includes(text);
}

/**
 * `--upgrades`: upgrades joined by `+`, each once; `none` or absent for none (CAMPAIGN §10). An
 * upgrade's value other than the config's, for tuning: `shotSpeed@1.5`, and Ready guns' opening
 * and every later placement's cannons as `openingCannons@1:1`. A tower names the Special tower
 * card and the tower chosen with it, `laser2`, its opening discount other than the config's as
 * `laser2@2`.
 */
function campaignUpgrades(value: string | undefined): {
  upgrades: UpgradeKind[];
  upgradeValues: UpgradeValues;
  tower: TowerVariant | null;
} {
  const upgradeValues: UpgradeValues = {};
  let tower: TowerVariant | null = null;
  if (value === undefined || value === 'none' || value === '') {
    return { upgrades: [], upgradeValues, tower };
  }
  const number = (part: string, text: string): number => {
    const n = Number(text);
    if (text === '' || !Number.isFinite(n) || n < 0) {
      usageError(`--upgrades: ${part} wants a number after @`);
    }
    return n;
  };
  const kinds = value.split('+').map((part) => {
    const [kind, amount] = part.split('@');
    if (isTowerVariant(kind ?? '')) {
      if (tower !== null) usageError('--upgrades takes one tower');
      tower = kind as TowerVariant;
      if (amount !== undefined) upgradeValues.tower = number(part, amount);
      return 'tower' as UpgradeKind;
    }
    if (kind === 'tower') usageError('--upgrades names the tower itself, such as laser2');
    if (!(UPGRADE_KINDS as readonly string[]).includes(kind ?? '')) {
      usageError(`--upgrades wants ${UPGRADE_KINDS.join(', ')}, joined by +, each @value at will`);
    }
    if (amount !== undefined) {
      const [first, round] = amount.split(':');
      upgradeValues[kind as UpgradeKind] = number(part, first ?? '');
      if (round !== undefined) {
        if (kind !== 'openingCannons') usageError(`--upgrades: only openingCannons takes a:b`);
        upgradeValues.roundCannons = number(part, round);
      }
    }
    return kind as UpgradeKind;
  });
  if (new Set(kinds).size !== kinds.length) usageError('--upgrades takes each upgrade once');
  return { upgrades: kinds, upgradeValues, tower };
}

/** The campaign config with the upgrades' values the command line set (`shotSpeed@1.5`). */
function withUpgradeValues(
  config: ConfigBundle['campaign'],
  values: UpgradeValues,
): ConfigBundle['campaign'] {
  const u = config.upgrades;
  return {
    ...config,
    upgrades: {
      ...u,
      shotSpeed: values.shotSpeed ?? u.shotSpeed,
      firstHitExtra: values.firstHit ?? u.firstHitExtra,
      openingCannons: values.openingCannons ?? u.openingCannons,
      roundCannons: values.roundCannons ?? u.roundCannons,
      // Sea mines' lifetime in battles, 0 for the level (CAMPAIGN §10.1): `seaMines@1`.
      seaMines: { ...u.seaMines, battles: values.seaMines ?? u.seaMines.battles },
      // A minor upgrade's amount a copy (CAMPAIGN §10.2): `weakHull@3` measures three copies.
      minor: {
        ...u.minor,
        weakHull: values.weakHull ?? u.minor.weakHull,
        fewerGrunts: values.fewerGrunts ?? u.minor.fewerGrunts,
        sturdyMasonry: values.sturdyMasonry ?? u.minor.sturdyMasonry,
        steadyPowder: values.steadyPowder ?? u.minor.steadyPowder,
        lookouts: values.lookouts ?? u.minor.lookouts,
        spareGun: values.spareGun ?? u.minor.spareGun,
        chisel: values.chisel ?? u.minor.chisel,
      },
      tower: { ...u.tower, discount: values.tower ?? u.tower.discount },
    },
  };
}

/** `--difficulty`: a campaign's, Normal unless named. */
function campaignDifficulty(value: string | undefined): CampaignDifficulty {
  if (value === undefined) return 'normal';
  if (!(CAMPAIGN_DIFFICULTIES as readonly string[]).includes(value)) {
    usageError(`--difficulty wants ${CAMPAIGN_DIFFICULTIES.join(', ')}`);
  }
  return value as CampaignDifficulty;
}
