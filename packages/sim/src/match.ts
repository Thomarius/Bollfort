import {
  offeredVariants,
  type Ruleset,
  type TerrainConfig,
  type TowerVariant,
} from '@bollfort/config';

import { applyEnclosure, applyIslandEnclosure } from './enclosure.js';
import { heldPoints, holdingsOf, type Holding } from './scoring.js';
import { sweepOrphanedWalls } from './sweep.js';
import { quake } from './quake.js';
import { formIce } from './iceAge.js';
import { clearIslandGrunts, closeRaid, hashRaid, newRaid, openRaid } from './raid.js';
import { Hasher } from './hash.js';
import {
  canPlaceAnyCannon,
  legalCannonPlacements,
  placeCannon,
  passUnplaceable,
  placePiece,
  type Rejection,
} from './placement.js';
import { streamFor } from './rng.js';
import { fire, resolveImpacts } from './shots.js';
import { startFreezes, thawExpired } from './frost.js';
import { wakeAll } from './lullaby.js';
import { advanceWaves, inFlight } from './subwoofer.js';
import { advanceFireRings } from './fireRing.js';
import { dropIslandGhosts, strikeGhosts } from './ghosts.js';
import { launchDrones } from './drone.js';
import { repairWalls } from './specials.js';
import { denseTeams, tableTeamSize, teamScore } from './teams.js';
import { generateTerrain, type GeneratedTerrain } from './terrain.js';
import {
  fleetBeaten,
  fleetGone,
  levelEndAtResolution,
  roundLimitReached,
} from './campaign/level.js';
import { generateCampaignTerrain } from './campaign/terrain.js';
import { castleTaken, fallbackCastle } from './campaign/coop.js';
import { advanceFleet, flushArrivals, formWave, openBattle, openBuild } from './campaign/fleet.js';
import { hashCampaign, minorCounters, upgradesOf } from './campaign/state.js';
import { landFleetShots } from './campaign/gunnery.js';
import { advanceGrunts, clearRing, clearWalledIn, openGruntsBattle } from './campaign/grunts.js';
import { ageIce, lasting } from './campaign/ice.js';
import {
  PHASES,
  Structure,
  type Action,
  type Castle,
  type LoggedAction,
  type MatchEnd,
  type MatchState,
  type Phase,
  type PlayerState,
  type RoundResult,
  type TeamState,
} from './types.js';

/** A player's loadout as the match plays it: none unless towers are on and it is offered. */
function offered(ruleset: Ruleset, special: TowerVariant | null): TowerVariant | null {
  if (!ruleset.specials.enabled || special === null) return null;
  return offeredVariants(ruleset.specials).includes(special) ? special : null;
}

export interface MatchPlayerOptions {
  name: string;
  isBot: boolean;
  /** Any label; players sharing one are a team. Omitted, every player is on their own. */
  team?: number;
  /**
   * The special tower this player brings, at its cost, when the ruleset plays them and
   * offers that variant; omitted, none.
   */
  special?: TowerVariant | null;
}

export interface MatchOptions {
  seed: number;
  ruleset: Ruleset;
  terrainConfig: TerrainConfig;
  players: readonly MatchPlayerOptions[];
  /** Each team's name, in team label order; omitted, teams go by their letters. */
  teamNames?: readonly string[];
  /**
   * The map, made already: a battle royale's board (docs/BATTLE_ROYALE.md §2), its islands laid
   * by their players' mirrorings. Omitted, the match makes its own from the seed.
   */
  terrain?: GeneratedTerrain;
}

export function ticksFor(ms: number, tickRateHz: number): number {
  return Math.ceil((ms * tickRateHz) / 1000);
}

export function createMatch(options: MatchOptions): MatchState {
  const { seed, ruleset, terrainConfig } = options;
  const playerCount = options.players.length;
  if (playerCount < ruleset.players.min || playerCount > ruleset.players.max) {
    throw new RangeError(
      `match needs ${ruleset.players.min}-${ruleset.players.max} players, got ${playerCount}`,
    );
  }

  const labels = options.players.map((p) => p.team);
  // A campaign level's map is its own: one stretch of land, the sea along its edges (CAMPAIGN §3).
  const generated =
    options.terrain ??
    (ruleset.campaign === undefined
      ? generateTerrain(terrainConfig, playerCount, seed, tableTeamSize(labels))
      : generateCampaignTerrain(ruleset.campaign, terrainConfig, seed));
  const size = generated.width * generated.height;

  // Team labels to dense ids in label order, so the table's Team A is team 0.
  const teamOfSeat = denseTeams(labels);
  const teamCount = teamOfSeat.reduce((most, t) => Math.max(most, t + 1), 0);
  const { campaign } = ruleset;
  const teams: TeamState[] = Array.from({ length: teamCount }, (_, id) => {
    // A campaign's team has none within a level: failing ends the level, and a continue plays
    // it again from its start (CAMPAIGN §9).
    const pool =
      campaign !== undefined
        ? 0
        : teamOfSeat.filter((t) => t === id).length * ruleset.elimination.continues;
    return { id, continuesRemaining: pool, continuesAtStart: pool };
  });

  const players: PlayerState[] = options.players.map((p, id) => ({
    id,
    // A campaign's players are one team on one island, the map's (CAMPAIGN §6.1).
    islandId: campaign === undefined ? id + 1 : 1,
    name: p.name,
    isBot: p.isBot,
    eliminated: false,
    eliminatedRound: null,
    startingCastleId: null,
    enclosedCastles: 0,
    cannonsToPlace: 0,
    pieceIndex: 0,
    team: teamOfSeat[id] as number,
    // A campaign level deals from a later round of the size schedule (CAMPAIGN §7.4); the
    // count goes up as the first battle begins, so one less here.
    pieceRound: campaign === undefined ? 0 : campaign.pieceStartRound - 1,
    overtimeSpent: false,
    // A campaign's score runs across its levels (CAMPAIGN §11).
    score: campaign?.carry.scores[id] ?? 0,
    wallsDestroyed: 0,
    // A campaign player's tower is their Special tower card's (CAMPAIGN §10).
    special: offered(ruleset, campaign?.upgrades[id]?.tower ?? p.special ?? null),
    specialsBought: 0,
    openingPlacement: true,
  }));

  const structure = new Uint8Array(size);
  const owner = new Uint8Array(size);
  const castles: Castle[] = generated.castles.map((c, id) => ({ ...c, id, enclosed: false }));
  for (const castle of castles) {
    for (let oy = 0; oy < castle.h; oy++) {
      for (let ox = 0; ox < castle.w; ox++) {
        const i = (castle.y + oy) * generated.width + castle.x + ox;
        structure[i] = Structure.Castle;
        owner[i] = castle.islandId;
      }
    }
  }

  const state: MatchState = {
    seed,
    ruleset,
    terrainConfig,
    width: generated.width,
    height: generated.height,
    tick: 0,
    round: 0,
    phase: 'intermission',
    phaseEndTick: intermissionTicks(ruleset),
    pendingPhase: 'castle_select',
    overtime: false,
    players,
    teams,
    teamNames: options.teamNames === undefined ? null : [...options.teamNames],
    terrain: generated.terrain,
    islandId: generated.islandId,
    structure,
    owner,
    territory: new Uint8Array(size),
    castles,
    cannons: [],
    shots: [],
    lostWalls: [],
    frozen: [],
    waves: [],
    fireRings: [],
    ghosts: [],
    campaign: null,
    raid: null,
    hazardsRound: 0,
    royaleHeld: false,
    nextCannonId: 0,
    nextShotId: 0,
    winners: [],
    draw: false,
    endedBy: null,
    events: [],
  };

  if (ruleset.campaign !== undefined && 'spawnPoints' in generated) {
    const sea = generated.sea;
    state.campaign = {
      pool: [...ruleset.campaign.fleet.pool],
      wave: [0, 0, 0],
      ships: [],
      nextShipId: 0,
      spawnCursor: 0,
      nextArrivalTick: 0,
      // The first wave grows by the opening guns, as every later one by the round's — but not by
      // an upgrade's (CAMPAIGN §10): an upgrade never brings more enemies (the user's,
      // 2026-11-28; counted, +2 to +4 cannons each gained about 10 points, the extra ships eating
      // the rest, soaks/upgrades-1).
      cannonsGiven: ruleset.cannons.startingCount * playerCount,
      shots: [],
      nextShotId: 0,
      nextFireTick: 0,
      fireCursor: -1,
      aimed: [],
      struck: [],
      grunts: [],
      nextGruntId: 0,
      gruntsLeft: 0,
      // It starts two rounds longer than it runs after (CAMPAIGN §8.2).
      frostshipCountdown:
        ruleset.campaign.fleet.frostshipEvery === null
          ? null
          : ruleset.campaign.fleet.frostshipEvery + 2,
      sunk: [0, 0, 0],
      gruntsKilled: 0,
      castlesTaken: 0,
      wonInBattle: false,
      mines: [],
      sea,
      spawnPoints: generated.spawnPoints,
      // A level played by a script (the campaign's training) counts its scripted shots.
      ...(ruleset.campaign.script === undefined ? {} : { scriptFired: 0 }),
      ...minorCounters(ruleset),
    };
  }
  // The Grunts mutator's raid (docs/MUTATORS.md §6), in versus play only.
  state.raid = newRaid(state);

  state.events.push({
    kind: 'phase_changed',
    tick: 0,
    phase: state.phase,
    round: 0,
    phaseEndTick: state.phaseEndTick,
    pendingPhase: state.pendingPhase,
  });
  return state;
}

function intermissionTicks(ruleset: Ruleset): number {
  return (
    ticksFor(ruleset.phases.endOfPhasePauseMs, ruleset.tickRateHz) +
    ticksFor(ruleset.phases.transitionBannerMs, ruleset.tickRateHz)
  );
}

function enterPhase(state: MatchState, phase: Phase, durationMs: number): void {
  state.phase = phase;
  state.pendingPhase = null;
  state.phaseEndTick = state.tick + ticksFor(durationMs, state.ruleset.tickRateHz);
  state.events.push({
    kind: 'phase_changed',
    tick: state.tick,
    phase,
    round: state.round,
    phaseEndTick: state.phaseEndTick,
    pendingPhase: null,
  });
}

/**
 * Steps out of a phase and into the gap before the next one.
 *
 * Nothing is playable here. Shots still in the air land and play out, then a pause,
 * then the announcement crosses the screen — and only once it has left does the next
 * phase begin. Without this the build phase would start under a banner the player is
 * still reading, with cannonballs from the last volley still landing on it.
 */
function enterIntermission(state: MatchState, next: Phase): void {
  state.phase = 'intermission';
  state.pendingPhase = next;
  state.phaseEndTick = state.tick + intermissionTicks(state.ruleset);
  state.events.push({
    kind: 'phase_changed',
    tick: state.tick,
    phase: 'intermission',
    round: state.round,
    phaseEndTick: state.phaseEndTick,
    pendingPhase: next,
  });
}

/**
 * Whether this player still has a castle to choose.
 *
 * True at the start of a match, and true again after a continue — the same question in
 * both cases, so it is the same predicate. A player in this state has no territory at
 * all, which is why the cannon phase has to treat them as unfinished rather than as
 * having nowhere left to build.
 */
export function owesCastleChoice(player: PlayerState): boolean {
  return !player.eliminated && player.startingCastleId === null;
}

function alivePlayers(state: MatchState): PlayerState[] {
  return state.players.filter((p) => !p.eliminated);
}

/**
 * The tiles the auto-built ring round a castle would wall, as the board stands: the
 * border of the ring's square, on the map and still empty. Exported so the client's
 * preview of a choice asks the very rule that builds the ring (PLAN 11.15).
 */
export function startingRingTiles(
  state: Pick<MatchState, 'width' | 'height' | 'structure' | 'terrainConfig'>,
  castle: Pick<Castle, 'x' | 'y' | 'w' | 'h'>,
): number[] {
  const ring = state.terrainConfig.startingWall.ringRadiusTiles;
  const x0 = castle.x - ring;
  const y0 = castle.y - ring;
  const x1 = castle.x + castle.w - 1 + ring;
  const y1 = castle.y + castle.h - 1 + ring;
  const tiles: number[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const onBorder = x === x0 || x === x1 || y === y0 || y === y1;
      if (!onBorder) continue;
      if (x < 0 || y < 0 || x >= state.width || y >= state.height) continue;
      const i = y * state.width + x;
      if (state.structure[i] === Structure.Empty) tiles.push(i);
    }
  }
  return tiles;
}

/** Lays the auto-built wall ring around a player's chosen castle. */
function buildStartingRing(state: MatchState, castle: Castle): void {
  // In a campaign the ring's square is cleared first — grunts, ice and every wall in it — so a
  // castle chosen again after a life is lost starts as clean as the first did (the user's,
  // 2026-11-25: the map full of grunts and ice left no way back).
  const ring = state.terrainConfig.startingWall.ringRadiusTiles;
  clearRing(
    state,
    castle.x - ring,
    castle.y - ring,
    castle.x + castle.w - 1 + ring,
    castle.y + castle.h - 1 + ring,
  );
  for (const i of startingRingTiles(state, castle)) {
    state.structure[i] = Structure.Wall;
    state.owner[i] = castle.islandId;
  }
}

function finishCastleSelect(state: MatchState): void {
  // The first wave in whole, however soon the castles were chosen (CAMPAIGN §5.2).
  flushArrivals(state);
  for (const player of state.players) {
    if (player.startingCastleId !== null) continue;
    // Timed out: take the lowest-numbered castle on this player's island, so an
    // absent or disconnected player still starts a valid game — in a campaign the free
    // castle nearest the land's middle (CAMPAIGN §6.1).
    const fallback =
      state.campaign === null
        ? state.castles.find((c) => c.islandId === player.islandId)
        : fallbackCastle(state, player);
    if (!fallback) continue;
    player.startingCastleId = fallback.id;
    buildStartingRing(state, fallback);
    // Told as a choice is, so the client lays its ring as it does a chosen castle's. Events are
    // not hashed: the match is unchanged.
    state.events.push({
      kind: 'castle_selected',
      tick: state.tick,
      player: player.id,
      castleId: fallback.id,
    });
  }

  applyEnclosure(state);

  // The opening cannons are placed by the player, exactly like every later batch.
  // Round 0 here; the first combat phase starts round 1 via startNextCombat.
  state.round = 0;
  // A campaign player's upgrade opens every level with more (CAMPAIGN §10).
  for (const player of state.players) {
    player.cannonsToPlace =
      state.ruleset.cannons.startingCount + upgradesOf(state.ruleset, player.id).openingCannons;
  }
  enterIntermission(state, 'cannon_place');
}

/** Clears an eliminated player's cannons and leaves their walls as neutral rubble. */
/**
 * Clears everything a player built, for a continue: cannons, shots in the air, and the
 * wall itself.
 *
 * Stronger than `stripEliminated`, which leaves an eliminated player's wall standing as
 * unowned rubble — reasonable for someone who is out, wrong for someone about to build
 * again, who would otherwise have to plan around the wreck of their last attempt.
 */
function wipeIsland(state: MatchState, playerId: number): void {
  const player = state.players[playerId] as PlayerState;
  stripEliminated(state, playerId);
  // Its freezes too: the island starts afresh (the user's, 2026-10-21).
  state.frozen = state.frozen.filter((f) => state.islandId[f.tile] !== player.islandId);
  for (let i = 0; i < state.structure.length; i++) {
    if (state.islandId[i] !== player.islandId) continue;
    if (state.structure[i] === Structure.Wall) {
      state.structure[i] = Structure.Empty;
      state.owner[i] = 0;
    }
  }
}

/** A player's guns and their shots in the air, gone; their island's walls untouched. */
function removeGuns(state: MatchState, playerId: number): void {
  state.cannons = state.cannons.filter((cannon) => {
    if (cannon.owner !== playerId) return true;
    for (let oy = 0; oy < cannon.h; oy++) {
      for (let ox = 0; ox < cannon.w; ox++) {
        const i = (cannon.y + oy) * state.width + cannon.x + ox;
        state.structure[i] = Structure.Empty;
        state.owner[i] = 0;
      }
    }
    return false;
  });
  state.shots = state.shots.filter((shot) => shot.owner !== playerId);
}

function stripEliminated(state: MatchState, playerId: number): void {
  const islandId = (state.players[playerId] as PlayerState).islandId;
  removeGuns(state, playerId);
  state.waves = state.waves.filter((wave) => wave.owner !== playerId);
  state.fireRings = state.fireRings.filter((ring) => ring.owner !== playerId);
  // Ghosts on the island, which a continue wipes and an elimination leaves as rubble; those its
  // player's tower laid elsewhere strike all the same (the user's).
  dropIslandGhosts(state, islandId);
  // The Grunts mutator's grunts on the island go with it, out or wiped for a continue.
  clearIslandGrunts(state, islandId);
  for (let i = 0; i < state.owner.length; i++) {
    if (state.owner[i] === islandId && state.structure[i] === Structure.Wall) state.owner[i] = 0;
  }
}

/**
 * Whether the match ends at this resolution, and if so who won.
 *
 * Outlasting every other team wins however the scores stand. At the cap the best team
 * score among those still in wins, and a tie is shared — a team that is out never wins
 * on points while another is still in, which is what keeps attacking worth it for a side
 * behind. When every team is out at once, under `allOutOnPoints` the best team score of
 * all wins, whenever each went out (PLAN §1.7). The winners are every member of the
 * winning teams.
 */
function checkGameOver(state: MatchState): boolean {
  // A battle royale's board: its coordinator decides who is out and who wins (BATTLE_ROYALE §3).
  if (state.ruleset.royale !== undefined) return false;
  if (state.ruleset.campaign !== undefined) {
    // One team against the fleet: it ends only when the team is out (CAMPAIGN §9).
    const end = levelEndAtResolution(state);
    if (end === null) return false;
    endMatch(state, [], false, end);
    return true;
  }
  const aliveTeams = [...new Set(alivePlayers(state).map((p) => p.team))];
  const { maxRounds } = state.ruleset.scoring;
  const capped = maxRounds !== null && state.round >= maxRounds;
  if (aliveTeams.length > 1 && !capped) return false;
  const membersOf = (teams: readonly number[]): number[] =>
    state.players.filter((p) => teams.includes(p.team)).map((p) => p.id);
  const onPoints = (teams: readonly number[]): number[] => {
    const top = Math.max(...teams.map((t) => teamScore(state, t)));
    return membersOf(teams.filter((t) => teamScore(state, t) === top));
  };
  if (aliveTeams.length > 1) {
    endMatch(state, onPoints(aliveTeams), false, 'round_cap');
  } else if (aliveTeams.length === 0 && state.ruleset.elimination.allOutOnPoints) {
    endMatch(state, onPoints([...new Set(state.players.map((p) => p.team))]), false, 'all_out');
  } else {
    endMatch(
      state,
      membersOf(aliveTeams),
      aliveTeams.length === 0 && state.ruleset.elimination.simultaneousIsDraw,
      'elimination',
    );
  }
  return true;
}

/**
 * A campaign level won: everyone still in has cleared it. Whether it was won in a battle — the
 * battle or the pause after it — is kept, so the screen stays in the battle's look rather than
 * jumping to the build look as the match ends.
 */
function winLevel(state: MatchState): void {
  if (state.campaign !== null) {
    state.campaign.wonInBattle =
      state.phase === 'combat' ||
      (state.phase === 'intermission' &&
        (state.pendingPhase === 'build' || state.pendingPhase === 'game_over'));
  }
  endMatch(
    state,
    alivePlayers(state).map((p) => p.id),
    false,
    'level_cleared',
  );
}

function endMatch(state: MatchState, winners: number[], draw: boolean, endedBy: MatchEnd): void {
  state.pendingPhase = null;
  state.winners = winners;
  state.draw = draw;
  state.endedBy = endedBy;
  state.phase = 'game_over';
  state.phaseEndTick = state.tick;
  state.events.push({
    kind: 'game_over',
    tick: state.tick,
    winners: [...winners],
    draw,
    endedBy,
  });
}

/**
 * Cannons earned for `sealed` castles, `mainSealed` saying whether the player's main
 * castle — the one they chose — is among them. Under `firstRewardForMainCastle` only
 * the main castle earns the first castle's reward, so a player holding others with the
 * main one breached earns one a castle; otherwise the first sealed castle earns it,
 * whichever it is. Before any cap on the total.
 */
export function cannonReward(
  cannons: Ruleset['cannons'],
  sealed: number,
  mainSealed: boolean,
): number {
  if (sealed <= 0) return 0;
  const { firstCastleReward, perAdditionalCastleReward, firstRewardForMainCastle } = cannons;
  if (firstRewardForMainCastle && !mainSealed) return sealed * perAdditionalCastleReward;
  return firstCastleReward + (sealed - 1) * perAdditionalCastleReward;
}

/** Whether a player's main castle — the one they chose — is sealed as the board stands. */
function mainCastleSealed(state: MatchState, player: PlayerState): boolean {
  const id = player.startingCastleId;
  return id !== null && state.castles.some((c) => c.id === id && c.enclosed);
}

/**
 * End of a build phase: seal the map, hand out cannons, eliminate whoever failed.
 * This is the only point at which a player can lose.
 */
function resolveRound(state: MatchState): void {
  applyEnclosure(state);

  const { maxTotal } = state.ruleset.cannons;
  const results: RoundResult[] = [];
  const eliminatedNow: number[] = [];
  const continued: number[] = [];

  const { extraCannonsPerContinue, maxExtraCannons, resetPieceScheduleOnContinue } =
    state.ruleset.elimination;
  // A campaign's team fails together, and only when it holds no sealed castle at all: a member
  // holding none plays on with the rest (CAMPAIGN §6.1, §9).
  const teamHoldsNone =
    state.campaign !== null && !state.players.some((p) => !p.eliminated && p.enclosedCastles > 0);
  const failing = state.players.filter((p) =>
    state.campaign !== null
      ? !p.eliminated && teamHoldsNone
      : !p.eliminated && p.enclosedCastles === 0 && state.ruleset.elimination.onZeroEnclosedCastles,
  );

  // Lives first, from each team's pool. A member failing with the pool empty goes out alone,
  // and the rest of the team plays on and may still win (the user's, 2026-12-03); where fewer
  // lives are left than members failing, who gets one is drawn, never the lower seat. Under
  // `teamOutTogether`, as before: lives in seat order, and a member failing with the pool
  // empty puts the whole team out, sealed members too. A campaign's team fails together by
  // its own rule (`teamHoldsNone`), every member at once, so either reads alike there.
  const together = state.ruleset.elimination.teamOutTogether;
  const order = together
    ? failing
    : streamFor(state.seed, 'lives')
        .fork(`round${state.round}`)
        .shuffle([...failing]);
  const doomed = new Set<number>();
  const outAlone = new Set<number>();
  const continuing = new Set<number>();
  for (const player of order) {
    const team = state.teams[player.team] as TeamState;
    if (doomed.has(team.id)) continue;
    if (team.continuesRemaining > 0) {
      team.continuesRemaining--;
      continuing.add(player.id);
    } else if (together) {
      doomed.add(team.id);
    } else {
      outAlone.add(player.id);
    }
  }

  let bonusCannons = 0;
  for (const player of state.players) {
    if (player.eliminated) continue;
    const team = state.teams[player.team] as TeamState;

    if (doomed.has(team.id) || outAlone.has(player.id)) {
      player.eliminated = true;
      player.eliminatedRound = state.round;
      player.cannonsToPlace = 0;
      eliminatedNow.push(player.id);
      results.push({
        player: player.id,
        enclosedCastles: player.enclosedCastles,
        cannonsAwarded: 0,
        eliminated: true,
        territoryPoints: 0,
        gunPoints: 0,
        damagePoints: 0,
      });
      continue;
    }

    if (continuing.has(player.id)) {
      // A life from the pool. Everything the player built goes, they choose a castle
      // again in the coming cannon phase, and the ring is raised around it — so this is
      // a fresh start on the same ground rather than a reprieve on a ruin.
      const spent = team.continuesAtStart - team.continuesRemaining;
      wipeIsland(state, player.id);
      player.startingCastleId = null;
      player.enclosedCastles = 0;
      player.openingPlacement = true;
      // More guns the more lives the team has spent, and the opening count rather than a
      // round reward: they have no territory to be rewarded for. Capped, because a team
      // of four spends lives four times as fast.
      player.cannonsToPlace =
        state.ruleset.cannons.startingCount +
        Math.min(maxExtraCannons, extraCannonsPerContinue * spent);
      // Rewound so the next round deals round one's pieces. `pieceRound` is
      // incremented with the match round, so zero here means one there.
      if (resetPieceScheduleOnContinue) player.pieceRound = 0;

      continued.push(player.id);
      results.push({
        player: player.id,
        enclosedCastles: 0,
        cannonsAwarded: player.cannonsToPlace,
        eliminated: false,
        territoryPoints: 0,
        gunPoints: 0,
        damagePoints: 0,
      });
      continue;
    }

    const enclosed = player.enclosedCastles;
    let award = cannonReward(state.ruleset.cannons, enclosed, mainCastleSealed(state, player));
    if (maxTotal !== null) {
      const owned = state.cannons.filter((c) => c.owner === player.id).length;
      award = Math.max(0, Math.min(award, maxTotal - owned));
    }
    // A campaign player's Ready guns, at every placement (CAMPAIGN §10).
    const bonus = upgradesOf(state.ruleset, player.id).roundCannons;
    award += bonus;
    bonusCannons += bonus;
    player.cannonsToPlace = award;
    results.push({
      player: player.id,
      enclosedCastles: enclosed,
      cannonsAwarded: award,
      eliminated: false,
      territoryPoints: 0,
      gunPoints: 0,
      damagePoints: 0,
    });
  }

  state.events.push({ kind: 'round_resolved', tick: state.tick, round: state.round, results });
  // The next wave grows by the guns just given (CAMPAIGN §5.2), an upgrade's never (§10).
  if (state.campaign !== null) {
    state.campaign.cannonsGiven = results.reduce((n, r) => n + r.cannonsAwarded, 0) - bonusCannons;
  }
  for (const id of continued) {
    state.events.push({
      kind: 'player_continued',
      tick: state.tick,
      player: id,
      round: state.round,
      continuesRemaining: (state.teams[(state.players[id] as PlayerState).team] as TeamState)
        .continuesRemaining,
    });
  }
  for (const id of eliminatedNow) {
    stripEliminated(state, id);
    state.events.push({
      kind: 'player_eliminated',
      tick: state.tick,
      player: id,
      round: state.round,
    });
  }

  // Territory changes once eliminated players are stripped from the board.
  applyEnclosure(state);

  // Then clear the wall that is doing no work. A loop that encloses anything is
  // safe from this by construction, so it can only take what was already useless.
  if (state.ruleset.enclosure.sweepOrphanedWalls) {
    const swept = sweepOrphanedWalls(state);
    if (swept.length > 0) {
      state.events.push({ kind: 'walls_swept', tick: state.tick, tiles: swept });
      applyEnclosure(state);
    }
  }

  // Scored last, so the territory counted is the territory that will face the next
  // barrage. The results were already announced, but events are read only once the
  // step returns, so filling them in here is still in time.
  scoreRound(state, results);

  if (checkGameOver(state)) return;

  const anyToPlace = state.players.some((p) => !p.eliminated && p.cannonsToPlace > 0);
  enterIntermission(state, anyToPlace ? 'cannon_place' : 'combat');
  // A battle royale's own board waits here for every other to resolve, and for the standings
  // after (docs/BATTLE_ROYALE.md §9.3); a battlefield never resolves a build phase.
  if (state.ruleset.royaleHold === true) state.royaleHeld = true;

  // A life lost or a player knocked out gets the board to itself for a moment. One
  // pause however many it was: the banners sit over their own islands and cannot
  // overlap, so they are all readable at once.
  if (continued.length > 0 || eliminatedNow.length > 0) {
    state.phaseEndTick += ticksFor(state.ruleset.phases.continueBannerMs, state.ruleset.tickRateHz);
  }
}

/**
 * Banks the round's points: opponents' wall destroyed, and what the player holds — the
 * ground and the guns firing, by `heldPoints`, the formula the bots value walls by too.
 * Totals across every region a player holds, so two separate loops are worth what one
 * loop around both would be.
 *
 * A player who ends the round without a sealed castle forfeits all of it, damage
 * included, unless `scoreDamageOnFailedRound` says otherwise.
 */
function scoreRound(state: MatchState, results: RoundResult[]): void {
  const { scoring } = state.ruleset;
  const holdings = holdingsOf(state);
  // Golden round (docs/MUTATORS.md §4.1): the last round's points, all of them, multiplied.
  const factor = state.round === scoring.maxRounds ? scoring.lastRoundFactor : 1;
  for (const result of results) {
    const player = state.players[result.player] as PlayerState;
    if (player.eliminated) continue;
    const sealed = player.enclosedCastles > 0;
    const held = heldPoints(scoring, holdings[player.id] as Holding);
    result.territoryPoints = held.territoryPoints * factor;
    result.gunPoints = held.gunPoints * factor;
    result.damagePoints =
      sealed || scoring.scoreDamageOnFailedRound
        ? scoring.wallPoints * player.wallsDestroyed * factor
        : 0;
    player.score += result.territoryPoints + result.gunPoints + result.damagePoints;
  }
  for (const player of state.players) player.wallsDestroyed = 0;
}

/** Whether the rules bring any hazard dealt before a build phase (`dealHazards`). */
export function hasHazards(ruleset: Ruleset): boolean {
  const { quake, ice, grunts } = ruleset.hazards;
  return quake !== null || ice !== null || grunts !== null;
}

/**
 * Whether the intermission before a build phase still owes its hazards: a bot waits for them
 * before planning, as it waits for the last shot, so it plans on the board it will build on.
 */
export function hazardsPending(state: MatchState): boolean {
  return (
    state.phase === 'intermission' &&
    state.pendingPhase === 'build' &&
    hasHazards(state.ruleset) &&
    state.hazardsRound !== state.round
  );
}

/**
 * The board's own hazards for the coming build phase (docs/MUTATORS.md §4.2, §5.1, §6.1): dealt
 * once, in the intermission before it as soon as the barrage's last shot is down, so the players
 * watch them happen through the pause and the banner rather than under their first piece (the
 * testers', 2026-12-03). Each draws from the seed by round, so the draws are those they made as
 * the phase opened; the enclosure is solved as the phase opens, so a quake's breaches count as
 * the barrage's do.
 */
function dealHazards(state: MatchState): void {
  if (!hazardsPending(state)) return;
  state.hazardsRound = state.round;
  quake(state);
  // Ice age's ice, laid before the freezes are started with the rest as the phase opens.
  formIce(state);
  // The Grunts mutator's transports, in a round with a landing.
  openRaid(state);
}

/** Begins the phase an intermission was holding. */
function beginPendingPhase(state: MatchState): void {
  const next = state.pendingPhase ?? 'combat';
  if (next === 'combat') {
    state.round++;
    for (const player of state.players) {
      player.cannonsToPlace = 0;
      player.pieceRound++;
      player.specialsBought = 0;
      // Whoever owed a castle has one by now, chosen or given: their next cannon phase
      // is an ordinary one.
      player.openingPlacement = false;
    }
    enterPhase(state, 'combat', state.ruleset.phases.combatMs);
    // Lasting ice ages a build phase as each battle opens, a campaign's or Ice age's; with none,
    // nothing is done.
    ageIce(state);
    if (state.campaign !== null) openBattle(state);
    // The Grunts mutator's grunts each strike once in the battle (docs/MUTATORS.md §6.2).
    if (state.raid !== null) openGruntsBattle(state);
    return;
  }
  if (next === 'build') {
    // Each build phase deals a fresh queue, so the round's size band applies from
    // its first piece.
    for (const player of state.players) {
      player.pieceIndex = 0;
      player.overtimeSpent = false;
    }
    // The barrage is over: the territory it breached is lost now, not at the first piece
    // anyone lays. Until then a player's board read as before the barrage or after it
    // depending on whether someone else had placed first that tick, and a bot playing its
    // phase out in advance could not know which (ARCHIVE 13zf, step 1).
    applyEnclosure(state);
  }
  const durations: Partial<Record<Phase, number>> = {
    castle_select: state.ruleset.phases.castleSelectMs,
    build: state.ruleset.phases.buildMs,
    cannon_place: state.ruleset.phases.cannonPlaceMs,
  };
  enterPhase(state, next, durations[next] ?? 0);
  // The Frost Cannons' freezes run from the build phase's first tick.
  if (next === 'build') startFreezes(state);
  // Crazy tiles: a wild piece dealt first that fits nowhere is passed over at once.
  if (next === 'build') passUnplaceable(state);
  // The fleet's first wave comes as the castles are chosen, and another with every build phase.
  if (state.campaign !== null && next === 'castle_select') formWave(state);
  if (state.campaign !== null && next === 'build') openBuild(state);
}

/**
 * Chooses for anyone who did not choose, as the cannon phase closes.
 *
 * Only a person can end up here: a bot always acts, and a disconnected seat is played
 * by one. Without it, running the clock down would leave a player with no ring at all,
 * so they would fail the next resolution and spend another life for having hesitated.
 *
 * Deterministic, from the match seed and the round — `Math.random` is banned in `sim`,
 * and a replay has to reproduce these choices exactly like any other.
 */
function autoFinishCannonPhase(state: MatchState): void {
  for (const player of state.players) {
    if (player.eliminated) continue;
    const rng = streamFor(state.seed, `fallback:${state.round}:${player.id}`);

    if (owesCastleChoice(player)) {
      const mine = state.castles.filter((c) => c.islandId === player.islandId);
      // An island with no castles cannot happen through generation, but drawing from
      // an empty range throws rather than returning nothing, so it is checked.
      if (mine.length === 0) continue;
      // A campaign's: the free castle nearest the land's middle, as at the start (§6.1).
      const pick =
        state.campaign === null
          ? (mine[rng.nextInt(mine.length)] as Castle)
          : fallbackCastle(state, player);
      if (pick === null) continue;
      player.startingCastleId = pick.id;
      buildStartingRing(state, pick);
      applyEnclosure(state);
      state.events.push({
        kind: 'castle_selected',
        tick: state.tick,
        player: player.id,
        castleId: pick.id,
      });
    }

    // Then the guns, wherever they will go. A gun somewhere beats a gun nowhere.
    while (player.cannonsToPlace > 0) {
      const spots = legalCannonPlacements(state, player.id);
      // Nowhere left to put one, which is a legitimate end to the phase rather than a
      // problem — and the reason this is checked before drawing, not after.
      if (spots.length === 0) break;
      const spot = spots[rng.nextInt(spots.length)] as { x: number; y: number };
      if ('rejection' in placeCannon(state, player.id, spot.x, spot.y)) break;
    }
  }
}

function advancePhase(state: MatchState): void {
  switch (state.phase) {
    case 'castle_select': {
      const everyoneChose = state.players.every((p) => p.startingCastleId !== null);
      if (everyoneChose || state.tick >= state.phaseEndTick) finishCastleSelect(state);
      return;
    }
    case 'combat': {
      if (state.tick >= state.phaseEndTick) {
        // Every gun a Lullaby Tower put to sleep wakes with the barrage's end: nothing carries over.
        wakeAll(state);
        // A campaign's fleet beaten as the clock runs out: the level ends once the last shot is
        // down, the intermission leading to nothing else (CAMPAIGN §8.3).
        enterIntermission(state, fleetBeaten(state) ? 'game_over' : 'build');
      }
      return;
    }
    case 'build': {
      thawExpired(state);
      const overtimeTicks = ticksFor(state.ruleset.build.overtimeMs, state.ruleset.tickRateHz);
      if (!state.overtime && state.tick >= state.phaseEndTick && overtimeTicks > 0) {
        // The clock has run out; everyone may still place the piece they are holding.
        state.overtime = true;
        state.phaseEndTick = state.tick + overtimeTicks;
        return;
      }
      const allSpent =
        state.overtime && state.players.every((p) => p.eliminated || p.overtimeSpent);
      if (state.tick >= state.phaseEndTick || allSpent) {
        state.overtime = false;
        // Every freeze ends with the phase, a whole phase's too: the cannon phase is never frozen.
        // Lasting ice — a campaign's (CAMPAIGN §7), Ice age's (docs/MUTATORS.md §5.1) — lasts its
        // build phases, aged as each battle opens.
        state.frozen = state.frozen.filter(lasting);
        // The Grunts mutator's transports leave with the phase (docs/MUTATORS.md §6.1).
        closeRaid(state);
        // The build phase's wave in whole, however soon its overtime ended (CAMPAIGN §5.2).
        flushArrivals(state);
        resolveRound(state);
      }
      return;
    }
    case 'cannon_place': {
      // A player with cannons left but nowhere to put them is done too — otherwise
      // everyone waits out a timer that cannot change anything.
      const done = state.players.every(
        (p) =>
          !owesCastleChoice(p) &&
          (p.eliminated || p.cannonsToPlace === 0 || !canPlaceAnyCannon(state, p.id)),
      );
      if (done || state.tick >= state.phaseEndTick) {
        // Anyone who let the clock run out gets a castle and guns chosen for them,
        // rather than starting the next round with nothing and burning another life
        // for it. Only a person can reach this — a bot always acts.
        if (state.tick >= state.phaseEndTick) autoFinishCannonPhase(state);
        enterIntermission(state, 'combat');
      }
      return;
    }

    case 'intermission': {
      // Hold while anything is still in the air, so the last volley lands and plays
      // out before the announcement starts rather than under it.
      if (inFlight(state)) {
        state.phaseEndTick = state.tick + intermissionTicks(state.ruleset);
        return;
      }
      // A battle royale's own board held for the standings, its end kept a whole intermission
      // ahead so that no banner begins, until its coordinator releases it (BATTLE_ROYALE §9.3).
      if (state.royaleHeld) {
        state.phaseEndTick = state.tick + intermissionTicks(state.ruleset);
        return;
      }
      // The barrage is over and its last shot down: the Architects rebuild what it took,
      // before the banner, so the player sees it and a bot plans its build phase on the
      // board it will build on (docs/SPECIAL_TOWERS.md §2.3).
      if (state.pendingPhase === 'build') repairWalls(state);
      // Then the board's own hazards, after the repair so no Architect thaws the new ice.
      if (state.pendingPhase === 'build') dealHazards(state);
      // A campaign's fleet beaten: won the moment the battle's last shot is down.
      const won = state.pendingPhase === 'game_over';
      if (!won && state.tick < state.phaseEndTick) return;
      // A battle royale's player on their own island — a duo on theirs (§8.2), a board of one
      // team, as a battlefield never is — waits here for the battle: their coordinator moves them
      // onto a battlefield, which begins it (docs/BATTLE_ROYALE.md §3).
      if (state.ruleset.royale !== undefined && state.pendingPhase === 'combat') {
        if (state.players.every((p) => p.team === state.players[0]?.team)) return;
      }
      // Or the level's round limit reached, as the intermission ends: everyone still in has
      // survived it (CAMPAIGN §8.3).
      if (won || (state.pendingPhase === 'build' && roundLimitReached(state))) {
        winLevel(state);
        return;
      }
      beginPendingPhase(state);
      return;
    }
    case 'lobby':
    case 'game_over':
      return;
  }
}

/** Advances the simulation by exactly one tick. */
export function step(state: MatchState): void {
  if (state.phase === 'game_over') return;
  state.tick++;
  resolveImpacts(state);
  // A campaign's fleet's shots, apart from the players' (docs/CAMPAIGN.md §5.4).
  if (state.campaign !== null) landFleetShots(state);
  // The Subwoofers' waves travel on, landing in the intermission too, which waits for them.
  advanceWaves(state);
  // The Rings of Fire burn on likewise.
  advanceFireRings(state);
  // The Haunted Towers' ghosts of the last battle strike at their moments, before the phase may
  // end, so the last moment's strike on the battle's last tick.
  strikeGhosts(state);
  // The Drone Towers launch on their own — after the barrels this tick freed, and before the
  // phase may end, as a click on this tick would have been.
  launchDrones(state);
  // A campaign's fleet: arrivals, runs ending, its guns (docs/CAMPAIGN.md §5); its grunts (§6).
  advanceFleet(state);
  advanceGrunts(state);
  advancePhase(state);
  // Nothing left on the board — no ship afloat, no grunt ashore — and nothing that matters to come,
  // the last shot down: the level is won there and then, in whatever phase (the user's, 2026-11-25).
  // (`advancePhase` may have ended the match: the phase read afresh.)
  if (
    state.campaign !== null &&
    (state.phase as Phase) !== 'game_over' &&
    fleetGone(state) &&
    !inFlight(state)
  ) {
    winLevel(state);
  }
}

/** Advances to an absolute tick. */
export function stepTo(state: MatchState, tick: number): void {
  while (state.tick < tick && state.phase !== 'game_over') step(state);
}

export function applyAction(state: MatchState, action: Action): Rejection | null {
  switch (action.kind) {
    case 'select_castle': {
      // Also the cannon phase, where a player who has just spent a continue picks
      // again before placing their guns.
      if (state.phase !== 'castle_select' && state.phase !== 'cannon_place') {
        return 'wrong_phase';
      }
      const player = state.players[action.player];
      if (!player) return 'unknown_player';
      if (player.eliminated) return 'eliminated';
      if (!owesCastleChoice(player)) return 'already_selected';
      const castle = state.castles.find((c) => c.id === action.castleId);
      if (!castle) return 'unknown_castle';
      if (castle.islandId !== player.islandId) return 'wrong_island';
      // In a campaign two players never hold one castle: first come (CAMPAIGN §6.1).
      if (state.campaign !== null && castleTaken(state, castle.id, player.id))
        return 'castle_taken';
      player.startingCastleId = castle.id;
      // Raise the ring straight away rather than when the last player has chosen:
      // waiting left the player staring at an empty island for up to 15 seconds.
      buildStartingRing(state, castle);
      applyEnclosure(state);
      state.events.push({
        kind: 'castle_selected',
        tick: state.tick,
        player: action.player,
        castleId: castle.id,
      });
      // Everyone has chosen — no reason to sit through the rest of the timer.
      advancePhase(state);
      return null;
    }
    case 'fire': {
      const result = fire(state, action.player, action.x, action.y);
      return 'rejection' in result ? result.rejection : null;
    }
    case 'place_piece': {
      const result = placePiece(state, action.player, action.rotation, action.x, action.y);
      if ('rejection' in result) return result.rejection;
      // Re-solve so a loop lights up as territory the instant the block closing it
      // goes down. Combat deliberately does not do this: territory shown during a
      // barrage is the territory you earned, not what is left of it. The island built on
      // alone, the rest of the board as fresh as the last placement left it (ARCHIVE 17n).
      applyIslandEnclosure(state, state.islandId[result.cells[0] as number] as number);
      // A campaign's grunts walled in are done for, to the builder's credit (the user's,
      // 2026-11-25): building round them is play, not only shooting at them.
      if (state.campaign !== null || state.raid !== null) clearWalledIn(state, action.player);
      // Crazy tiles: a wild piece this placement left no room for is passed over.
      passUnplaceable(state);
      // Overtime ending early, once everyone has used it, is noticed by the next step
      // rather than here: a resolution can end the match, and one run from inside an
      // action would end it before the tick it belongs to had been stepped.
      return null;
    }
    case 'place_cannon': {
      const result = placeCannon(state, action.player, action.x, action.y, action.special === true);
      if ('rejection' in result) return result.rejection;
      advancePhase(state); // may end the phase early once everyone has placed
      return null;
    }
    case 'skip_cannons': {
      if (state.ruleset.cannons.skipAfterMisses === null) return 'skip_off';
      if (state.phase !== 'cannon_place') return 'wrong_phase';
      const player = state.players[action.player];
      if (player === undefined) return 'unknown_player';
      if (player.eliminated) return 'eliminated';
      // A castle still to choose comes first: its guns are not yet earned.
      if (owesCastleChoice(player)) return 'wrong_phase';
      if (player.cannonsToPlace === 0) return 'no_cannons_left';
      state.events.push({
        kind: 'cannons_skipped',
        tick: state.tick,
        player: player.id,
        count: player.cannonsToPlace,
      });
      player.cannonsToPlace = 0;
      advancePhase(state); // may end the phase, as the last placement would
      return null;
    }
    case 'royale_release': {
      // Anywhere but a held board it means nothing (BATTLE_ROYALE §9.3).
      if (!state.royaleHeld) return 'not_held';
      if (action.phaseEndTick <= state.tick) return 'wrong_phase';
      state.royaleHeld = false;
      state.phaseEndTick = action.phaseEndTick;
      return null;
    }
  }
}

/** Removes and returns the pending events; the server broadcasts these each tick. */
export function drainEvents(state: MatchState) {
  const events = state.events;
  state.events = [];
  return events;
}

/**
 * Replays a recorded input log, resumably.
 *
 * Resumable matters: the determinism suite compares hashes at checkpoints along the
 * way, not just at the end. A divergence that appears at tick 900 and cancels itself
 * out by tick 2500 is still a desync, and only intermediate comparison catches it.
 */
export class LogReplayer {
  private cursor = 0;

  constructor(
    private readonly state: MatchState,
    private readonly log: readonly LoggedAction[],
  ) {}

  advanceTo(tick: number): void {
    while (this.state.tick < tick && this.state.phase !== 'game_over') {
      while (
        this.cursor < this.log.length &&
        (this.log[this.cursor] as LoggedAction).tick <= this.state.tick
      ) {
        applyAction(this.state, (this.log[this.cursor] as LoggedAction).action);
        this.cursor++;
      }
      step(this.state);
    }
  }
}

export function runLog(state: MatchState, log: readonly LoggedAction[], untilTick: number): void {
  new LogReplayer(state, log).advanceTo(untilTick);
}

/**
 * Which fingerprint `hashMatchState` takes. Version 1 left out each player's piece
 * schedule and a few counters, version 2 the special towers; recordings made with them
 * name them in their format, and are checked against them still (`replayRecording`).
 * Version 3 hashed the towers at one cost each and was never released: version 4 hashes
 * them at two (each gun's cost, and a Rapid Cannon's several shots in flight).
 */
export const HASH_VERSION = 4;

/**
 * A fingerprint of everything that affects play. Two simulations fed the same seed,
 * ruleset and inputs must agree on this at every tick — that property is what makes
 * the client safe to run the same code as the server.
 *
 * Deliberately excludes `events`, which are a transport concern.
 */
/** Kinds by a fixed number for the fingerprint, so renaming one never changes a hash. */
const CANNON_KIND_CODES: readonly string[] = [
  'cannon',
  'bertha',
  'architect',
  'rapid',
  'lightning',
  'biggest',
  'laser',
  'frost',
  'lullaby',
  'subwoofer',
  'drone',
  'fortified',
  'firering',
  'haunted',
];
/** How a match ended, by a fixed number: versus play's first, as they always were. */
const MATCH_END_CODES: readonly MatchEnd[] = [
  'elimination',
  'round_cap',
  'level_cleared',
  'level_lost',
  'all_out',
];
/** The same for loadouts; a variant added goes at the end. */
const VARIANT_CODES: readonly TowerVariant[] = [
  'bertha2',
  'bertha3',
  'architect2',
  'architect3',
  'rapid2',
  'rapid3',
  'lightning2',
  'lightning3',
  'biggest2',
  'biggest3',
  'laser2',
  'laser3',
  'frost2',
  'frost3',
  'lullaby2',
  'lullaby3',
  'subwoofer2',
  'subwoofer3',
  'drone2',
  'drone3',
  'fortified2',
  'fortified3',
  'firering2',
  'firering3',
  'haunted2',
  'haunted3',
];

export function hashMatchState(state: MatchState, version = HASH_VERSION): string {
  const h = new Hasher();
  h.u32(state.seed);
  h.i32(state.tick);
  h.i32(state.round);
  h.u32(PHASES.indexOf(state.phase));
  h.u32(state.pendingPhase === null ? 0xffff : PHASES.indexOf(state.pendingPhase));
  h.i32(state.phaseEndTick);
  h.bool(state.overtime);
  h.i32(state.width);
  h.i32(state.height);

  for (const p of state.players) {
    h.i32(p.id);
    h.i32(p.islandId);
    h.bool(p.eliminated);
    h.nullable(p.eliminatedRound);
    h.nullable(p.startingCastleId);
    h.i32(p.enclosedCastles);
    h.i32(p.cannonsToPlace);
    h.i32(p.pieceIndex);
    h.i32(p.team);
    h.bool(p.overtimeSpent);
    h.i32(p.score);
    h.i32(p.wallsDestroyed);
  }

  for (const team of state.teams) h.i32(team.id).i32(team.continuesRemaining);

  h.bytes(state.terrain);
  h.bytes(state.islandId);
  h.bytes(state.structure);
  h.bytes(state.owner);
  h.bytes(state.territory);

  for (const c of state.castles) {
    h.i32(c.id).i32(c.islandId).i32(c.x).i32(c.y).bool(c.enclosed);
  }
  for (const c of state.cannons) {
    h.i32(c.id)
      .i32(c.owner)
      .i32(c.x)
      .i32(c.y)
      .bool(c.active)
      .nullable(c.shotIds[0] ?? null);
  }
  for (const s of state.shots) {
    h.i32(s.id)
      .i32(s.cannonId)
      .i32(s.owner)
      .i32(s.toX)
      .i32(s.toY)
      .i32(s.launchTick)
      .i32(s.impactTick);
    // A campaign Drone Tower's missile only: every other shot hashes as it always did.
    if (s.homing !== undefined) h.i32(s.homing);
  }

  h.u32(state.winners.length);
  for (const id of state.winners) h.i32(id);
  h.bool(state.draw);
  // A campaign level's endings by codes after versus play's, which keep theirs.
  h.u32(state.endedBy === null ? 0 : MATCH_END_CODES.indexOf(state.endedBy) + 1);
  if (version < 2) return h.hex;

  // Version 2: what version 1 left out, after all of it, so version 1 is exactly as it
  // was. Above all each player's piece schedule, which a continue rewinds: wrong after
  // one, it showed only once a piece placed differed.
  for (const p of state.players) h.i32(p.pieceRound);
  for (const team of state.teams) h.i32(team.continuesAtStart);
  h.i32(state.nextCannonId).i32(state.nextShotId);
  for (const c of state.castles) h.i32(c.w).i32(c.h);
  for (const c of state.cannons) h.i32(c.w).i32(c.h);
  for (const s of state.shots) h.i32(s.fromX).i32(s.fromY);
  if (version < 4) return h.hex;

  // Version 4: the special towers — each player's loadout and purchases, every gun's and
  // shot's kind and cost, every shot a gun has in flight, the walls awaiting the
  // Architects' repair.
  const kindCode = (kind: string): number => CANNON_KIND_CODES.indexOf(kind);
  for (const p of state.players) {
    h.u32(p.special === null ? 0xffff : VARIANT_CODES.indexOf(p.special));
    h.i32(p.specialsBought).bool(p.openingPlacement);
  }
  for (const c of state.cannons) {
    h.u32(kindCode(c.kind)).i32(c.cost).u32(c.shotIds.length);
    for (const id of c.shotIds) h.i32(id);
  }
  for (const s of state.shots) h.u32(kindCode(s.kind)).i32(s.cost);
  h.u32(state.lostWalls.length);
  for (const i of state.lostWalls) h.i32(i);
  // The Frost Cannons' freezes, only where there are any: a match without them hashes as it
  // always did, so recordings from before them replay to the same fingerprints.
  if (state.frozen.length > 0) {
    h.u32(state.frozen.length);
    for (const f of state.frozen) {
      h.i32(f.tile)
        .i32(f.thawTick)
        .i32(Math.round(f.share * 1e6))
        .bool(f.throughOvertime);
      // A campaign's ice only, so a Frost Cannon's freezes hash as they always did.
      if (f.buildsLeft !== undefined) h.i32(f.buildsLeft);
    }
  }
  // The guns asleep or lulled, only while any is: a match without them hashes as it always did.
  const lulled = state.cannons.filter((c) => c.asleepUntil !== undefined || c.lulled !== undefined);
  if (lulled.length > 0) {
    h.u32(lulled.length);
    for (const c of lulled)
      h.i32(c.id)
        .i32(c.asleepUntil ?? -1)
        .i32(c.lulled ?? 0);
  }
  // The Subwoofers' waves, only while there are any: a match without them hashes as it always did.
  if (state.waves.length > 0) {
    h.u32(state.waves.length);
    for (const w of state.waves) {
      h.i32(w.id).i32(w.cannonId).i32(w.owner).i32(w.cost).i32(w.launchTick);
      h.u32(w.lanes.length);
      for (const l of w.lanes) h.i32(l.ax).i32(l.ay).i32(l.dx).i32(l.dy).bool(l.done);
      // Only once a Fortified Tower has taken a lane, so every older match hashes as it did.
      if (w.absorbed !== undefined) {
        h.u32(w.absorbed.length);
        for (const id of w.absorbed) h.i32(id);
      }
    }
  }
  // The Rings of Fire burning, only while there are any: a match without them hashes as it did.
  if (state.fireRings.length > 0) {
    h.u32(state.fireRings.length);
    for (const r of state.fireRings) {
      h.i32(r.id).i32(r.cannonId).i32(r.owner).i32(r.cost).i32(r.launchTick);
      h.i32(r.x).i32(r.y).i32(r.start);
      h.u32(r.doomed.length);
      for (const k of r.doomed) h.i32(k);
      // A campaign's only, so versus play's rings hash as they did.
      if (r.hitsLeft !== undefined) h.i32(r.hitsLeft);
    }
  }
  // The Haunted Towers' ghosts, only while there are any: a match without them hashes as it did.
  if (state.ghosts.length > 0) {
    h.u32(state.ghosts.length);
    for (const g of state.ghosts) {
      h.i32(g.tile).i32(g.owner).i32(g.cost).i32(g.round).i32(g.delay).i32(g.struck);
      h.i32(g.ownerGame ?? -1);
      // A campaign's only, so versus play's ghosts hash as they did.
      if (g.shotId !== undefined) h.i32(g.shotId);
    }
  }
  // The Drone Towers' anchors, only once a player has one: a match without them hashes as it
  // always did.
  if (state.players.some((p) => p.droneAnchor !== undefined)) {
    for (const p of state.players) h.nullable(p.droneAnchor);
  }
  // A campaign's fleet, only in a campaign: versus play hashes as it always did.
  if (state.campaign !== null) hashCampaign(h, state.campaign);
  // The Grunts mutator's raid, only under it: every other match hashes as it always did.
  if (state.raid !== null) hashRaid(h, state.raid);
  // Whether this round's hazards are dealt, only under one, likewise.
  if (hasHazards(state.ruleset)) h.i32(state.hazardsRound);
  // A battle royale's board held for the standings, only while it is: everything else hashes as
  // it always did (BATTLE_ROYALE §9.3).
  if (state.royaleHeld) h.u32(0x48454c44);
  return h.hex;
}
