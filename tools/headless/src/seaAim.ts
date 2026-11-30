/**
 * How well people and bots shoot at a campaign's fleet and grunts: every ordinary cannon shell,
 * aimed at the sea or at the land, and whether it hit a ship or killed a grunt where it landed.
 * Towers' strikes are left out: a beam or a bolt strikes several ships at once, and the tower
 * played differs. For fitting the bots' aim at the fleet to recorded play (CAMPAIGN CA12).
 *
 *   npx tsx tools/headless/src/seaAim.ts recordings/<id>.jsonl ...
 *   npx tsx tools/headless/src/seaAim.ts recordings/... --bots 4,6,8 --matches 4
 *
 * With `--bots`, each recorded level is played again by a bot of each level listed — the same
 * campaign level, difficulty, upgrades and tower, from the recording's header — on its seed and
 * the next `--matches` - 1 seeds after it, so a bot meets the map and fleet the person met.
 * `--set path=json` changes the bots' config, as the harness's does.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { BALANCED, type BotSetup, type ConfigBundle } from '@bollfort/config';
import { loadConfigBundle } from '@bollfort/config/node';
import { Bot, PlanningSlots, takeBotTurns } from '@bollfort/ai';
import {
  matchOptionsOf,
  parseRecording,
  replayRecording,
  type RecordingHeader,
} from '@bollfort/protocol';
import {
  Rng,
  SHIP_SIZE,
  Terrain,
  shipPosition,
  createMatch,
  drainEvents,
  step,
  type MatchEvent,
  type MatchState,
} from '@bollfort/sim';

import { repoRoot } from './cli.js';

interface Acc {
  levels: number;
  battles: number;
  /** Shells aimed at water, and those whose landing hit a ship. */
  sea: number;
  seaHits: number;
  /** Shells aimed at land, and those that killed a grunt where they landed. */
  land: number;
  landKills: number;
  /** Every shot at sea, towers' too, and every ship hit: the level table's own measure. */
  allSea: number;
  allHits: number;
  /** Active guns at each battle's start, summed, for shells per gun. */
  gunBattles: number;
  /**
   * Shells at sea that hit nothing, by where they fell from the nearest ship's middle as it
   * landed: within 1.5 tiles, 1.5–3, farther, or no ship afloat; and of those within 3 tiles of
   * a ship under way, how many fell behind it (led too little) or ahead (too much), along its
   * course, and their mean distance along and across it.
   */
  missNear: number;
  missMid: number;
  missFar: number;
  missNone: number;
  behind: number;
  ahead: number;
  alongSum: number;
  acrossSum: number;
}

const newAcc = (): Acc => ({
  levels: 0,
  battles: 0,
  sea: 0,
  seaHits: 0,
  land: 0,
  landKills: 0,
  allSea: 0,
  allHits: 0,
  gunBattles: 0,
  missNear: 0,
  missMid: 0,
  missFar: 0,
  missNone: 0,
  behind: 0,
  ahead: 0,
  alongSum: 0,
  acrossSum: 0,
});

/** Accumulators by row key: `who  L3`, and `who  all`. */
const groups = new Map<string, Acc>();
const accsOf = (who: string, level: number): Acc[] =>
  [`${who.padEnd(10)} L${level}`, `${who.padEnd(10)} all`].map((key) => {
    let acc = groups.get(key);
    if (acc === undefined) groups.set(key, (acc = newAcc()));
    return acc;
  });

/** Watches one level: each step's events after it is stepped. */
function watcher(
  who: string,
  level: number,
): (state: MatchState, events: readonly MatchEvent[]) => void {
  const accs = accsOf(who, level);
  for (const a of accs) a.levels++;
  const add = (f: (a: Acc) => void): void => accs.forEach(f);
  /** Shells in the air, by id: whether aimed at the sea. */
  const shells = new Map<number, boolean>();
  return (state, events) => {
    // A shell's ship hits and grunt kills follow its own impact among the step's events.
    let landing: boolean | null = null;
    let hit = false;
    let miss: ((a: Acc) => void) | null = null;
    const settle = (): void => {
      if (landing === null) return;
      if (hit) add((a) => (landing ? a.seaHits++ : a.landKills++));
      else if (landing && miss !== null) add(miss);
      landing = null;
      hit = false;
      miss = null;
    };
    for (const event of events) {
      switch (event.kind) {
        case 'shot_fired': {
          settle();
          const shot = event.shot;
          const atSea = state.terrain[shot.toY * state.width + shot.toX] === Terrain.Water;
          if (atSea) add((a) => a.allSea++);
          if (shot.kind !== 'cannon' || shot.homing !== undefined) break;
          shells.set(shot.id, atSea);
          add((a) => (atSea ? a.sea++ : a.land++));
          break;
        }
        case 'shot_impact': {
          settle();
          const atSea = shells.get(event.shotId);
          if (atSea !== undefined) {
            shells.delete(event.shotId);
            landing = atSea;
            if (atSea) miss = missOf(state, event.x, event.y);
          }
          break;
        }
        case 'ship_hit':
          add((a) => a.allHits++);
          if (landing === true) hit = true;
          break;
        case 'grunt_killed':
          if (landing === false && event.how === 'shot') hit = true;
          break;
        case 'ship_sunk':
          break;
        case 'phase_changed':
          settle();
          if (event.phase === 'combat') {
            const guns = state.cannons.filter((c) => c.active && c.kind === 'cannon').length;
            add((a) => {
              a.battles++;
              a.gunBattles += guns;
            });
          }
          break;
        default:
          settle();
      }
    }
    settle();
  };
}

/** Where a shell landing on (x, y) now fell from the nearest ship, as `Acc` counts it. */
function missOf(state: MatchState, x: number, y: number): (a: Acc) => void {
  let best: { d: number; along: number; across: number; moving: boolean } | null = null;
  for (const ship of state.campaign?.ships ?? []) {
    const at = shipPosition(ship, state.tick);
    const mx = (at.x + SHIP_SIZE * 128) / 256;
    const my = (at.y + SHIP_SIZE * 128) / 256;
    const ox = x + 0.5 - mx;
    const oy = y + 0.5 - my;
    const d = Math.max(Math.abs(ox), Math.abs(oy));
    if (best !== null && d >= best.d) continue;
    const run = ship.run;
    const len = run === null ? 0 : Math.hypot(run.dx, run.dy);
    const along = len === 0 || run === null ? 0 : (ox * run.dx + oy * run.dy) / len;
    const across = len === 0 || run === null ? 0 : Math.abs(ox * run.dy - oy * run.dx) / len;
    best = { d, along, across, moving: len > 0 };
  }
  return (a) => {
    if (best === null) a.missNone++;
    else if (best.d <= 1.5) a.missNear++;
    else if (best.d <= 3) a.missMid++;
    else a.missFar++;
    if (best !== null && best.d <= 3 && best.moving) {
      if (best.along < 0) a.behind++;
      else a.ahead++;
      a.alongSum += best.along;
      a.acrossSum += best.across;
    }
  };
}

function recordingFiles(paths: readonly string[]): string[] {
  const files: string[] = [];
  for (const path of paths) {
    if (statSync(path).isDirectory()) {
      for (const f of readdirSync(path).sort()) if (f.endsWith('.jsonl')) files.push(join(path, f));
    } else files.push(path);
  }
  return files;
}

/** The campaign level a header's ruleset plays, from 1. */
function levelOf(header: RecordingHeader): number {
  return (header.ruleset.campaign?.level ?? -1) + 1;
}

function replayPerson(file: string): RecordingHeader | null {
  const lines = parseRecording(readFileSync(file, 'utf8'));
  const header = lines[0];
  if (header?.kind !== 'header' || header.ruleset.campaign === undefined) return null;
  const who = header.players.every((p) => !p.isBot) ? 'person' : 'mixed';
  const replay = replayRecording(lines, watcher(who, levelOf(header)));
  const exact = replay.mismatches.length === 0 && replay.refused === 0;
  console.log(`${header.id}  L${levelOf(header)}  ${exact ? 'exact' : 'DIVERGED'}`);
  return header;
}

/** The recorded level played again by bots of one level, every seat a bot, as a sweep plays it. */
function playBots(
  bundle: ConfigBundle,
  header: RecordingHeader,
  botLevel: number,
  seed: number,
): void {
  const options = matchOptionsOf(header);
  const state = createMatch({
    ...options,
    seed,
    players: options.players.map((p) => ({ ...p, isBot: true })),
  });
  drainEvents(state);
  const bot: BotSetup = { level: botLevel, personality: BALANCED };
  const rng = new Rng(seed ^ 0x5eaa);
  const slots = new PlanningSlots(bundle.ai.plansPerTick, bundle.ai.planning.stepsPerTick);
  const bots = state.players.map((p) => new Bot(p.id, bot, bundle.ai, slots));
  const observe = watcher(`bot L${botLevel}`, levelOf(header));
  const maxTicks = 30 * 60 * 60;
  while (state.phase !== 'game_over' && state.tick < maxTicks) {
    takeBotTurns(state, rng, (player) => bots[player]);
    step(state);
    observe(state, drainEvents(state));
  }
}

const pct = (n: number, d: number): string =>
  d === 0 ? '   -' : `${((100 * n) / d).toFixed(0)}%`.padStart(4);

function report(): void {
  console.log(
    '\ngroup            levels battles | sea shells  hit | land shells kill | shells/gun/battle | all at sea  hits',
  );
  const keys = [...groups.keys()].sort();
  for (const key of keys) {
    const a = groups.get(key) as Acc;
    console.log(
      `${key.padEnd(16)} ${String(a.levels).padStart(6)} ${String(a.battles).padStart(7)} | ` +
        `${String(a.sea).padStart(10)} ${pct(a.seaHits, a.sea)} | ` +
        `${String(a.land).padStart(11)} ${pct(a.landKills, a.land)} | ` +
        `${(a.gunBattles === 0 ? '-' : ((a.sea + a.land) / a.gunBattles).toFixed(2)).padStart(17)} | ` +
        `${String(a.allSea).padStart(10)} ${pct(a.allHits, a.allSea)}`,
    );
  }
  console.log(
    '\nshells at sea that hit nothing, by distance from the nearest ship:\n' +
      'group            misses  <=1.5 1.5-3   >3 none | near a ship under way: behind ahead  along across',
  );
  for (const key of keys) {
    const a = groups.get(key) as Acc;
    const misses = a.missNear + a.missMid + a.missFar + a.missNone;
    const moving = a.behind + a.ahead;
    const mean = (n: number): string => (moving === 0 ? '-' : (n / moving).toFixed(2));
    console.log(
      `${key.padEnd(16)} ${String(misses).padStart(6)}  ${pct(a.missNear, misses)}  ` +
        `${pct(a.missMid, misses)} ${pct(a.missFar, misses)} ${pct(a.missNone, misses)} | ` +
        `${' '.repeat(22)}${pct(a.behind, moving)}  ${pct(a.ahead, moving)} ` +
        `${mean(a.alongSum).padStart(6)} ${mean(a.acrossSum).padStart(6)}`,
    );
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    bots: { type: 'string' },
    matches: { type: 'string', default: '1' },
    set: { type: 'string', multiple: true },
  },
});

const files = recordingFiles(positionals);
const headers = files.map(replayPerson).filter((h): h is RecordingHeader => h !== null);
if (values.bots !== undefined) {
  const bundle = loadConfigBundle(repoRoot);
  // `--set ai.aim.accuracyAtLevel1=0.4`: a path from the bundle's root, its value as JSON.
  for (const override of values.set ?? []) {
    const eq = override.indexOf('=');
    const path = override.slice(0, eq).split('.');
    let at = bundle as unknown as Record<string, unknown>;
    for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>;
    const last = path.at(-1) as string;
    if (!(last in at)) throw new Error(`--set ${override}: no such key`);
    at[last] = JSON.parse(override.slice(eq + 1));
  }
  const levels = values.bots.split(',').map(Number);
  const matches = Number(values.matches);
  for (const header of headers) {
    for (const level of levels) {
      for (let m = 0; m < matches; m++) playBots(bundle, header, level, header.seed + m);
    }
    console.log(`  bots played ${header.id}`);
  }
}
report();
