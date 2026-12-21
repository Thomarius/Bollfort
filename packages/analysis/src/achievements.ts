import { pocketCount } from '@bollfort/ai';
import {
  CAMPAIGN_LEVELS,
  COUNTED_KINDS,
  SPECIAL_KINDS,
  MAJOR_UPGRADE_KINDS,
  UPGRADE_KINDS,
  type AchievementId,
  type AchievementsConfig,
  type SpecialKind,
} from '@bollfort/config';
import {
  NEIGHBOURS_8,
  Structure,
  castleHolders,
  computeEnclosure,
  inRepairReach,
  repairRadiusOf,
  upgradesOf,
  type Cannon,
  type MatchEvent,
  type MatchState,
  type Shot,
  type Strike,
} from '@bollfort/sim';

/**
 * Steam achievements, detected (docs/STEAM_ACHIEVEMENTS.md §3, §4): one seat's, from the match
 * as every page replays it — its events and its state after each step — so nothing travels on
 * the wire and nothing is taken on anyone else's word. The page feeds `observe` as the match
 * plays, as `RoundStats` is fed; the harness feeds it from recordings (`--achievements`).
 *
 * Covered here: those earned in a match or a campaign level. The stats' achievements are
 * `statAchievements`, over Steam's running totals; a tournament's three are
 * `tournamentAchievements`; Read the manual and the two trainings are the client's alone.
 *
 * A campaign level counts for the achievements of both modes (§4.2) and its own (§4.3), never for
 * versus play's alone (`VERSUS_ONLY`); versus play never for the campaign's (`CAMPAIGN_ONLY`). The
 * campaign's training counts for nothing here.
 */

/** Versus play's alone: rivals, their walls, bots' levels, lives and ground on an island. */
export const VERSUS_ONLY: ReadonlySet<AchievementId> = new Set<AchievementId>([
  'FIRST_WIN',
  'FIRST_BREACH',
  'FULL_ESTATE',
  'LAND_GRAB',
  'EMPIRE',
  'BIG_BARRAGE',
  'LIGHTS_OUT',
  'DEMOLITION_CREW',
  'SEASONED',
  'WARLORD',
  'UNTOUCHABLE',
  'SOLE_SURVIVOR',
  'IN_GOOD_COMPANY',
  'SEASON_TICKET',
  'CHAMPION',
  'INVINCIBLE',
  'COLD_SHOULDER',
  'SWEET_DREAMS',
  'TUTORIAL',
]);

/** The campaign's own (§4.3). */
export const CAMPAIGN_ONLY: ReadonlySet<AchievementId> = new Set<AchievementId>([
  'CAMPAIGN_TRAINING',
  'LEVEL_CLEARED',
  'CAMPAIGN_WON',
  'CAMPAIGN_VETERAN',
  'CAMPAIGN_LEGEND',
  'ALL_HANDS',
  'FROST_SUNK',
  'RETURN_TO_SENDER',
  'KETTLED',
  'BROADSIDE',
  'MIND_THE_MINE',
  'DAVY_JONES',
  'FULLY_RIGGED',
]);

/** The battle royale's own (§4.4): earned from its standings alone (`RoyaleAchievementWatcher`). */
export const ROYALE_ONLY: ReadonlySet<AchievementId> = new Set<AchievementId>([
  'ROYALE_CUT',
  'ROYALE_FINAL_FIVE',
  'ROYALE_WIN',
  'ROYALE_SIDE_BY_SIDE',
  'ROYALE_OUTLASTED',
]);

/** One strike's tally against a campaign's fleet: a shell, a bolt, a beam or a wave. */
interface StrikeTally {
  kind: Strike['kind'];
  /** Hits dealt ships, and grunts killed, a hit each. */
  hits: number;
  /** Ships and grunts struck, each once. */
  targets: Set<string>;
  sunk: number;
}

export interface AchievementTable {
  /** The player whose achievements these are. */
  seat: number;
  /** Each player's bot level by player id, null for a person. */
  levels: readonly (number | null)[];
  /**
   * The seat's Fortified Towers laid over enough of its wall for Rock solid, by their place on its
   * island: a battle royale's watchers of each board share one, since a player's towers move from
   * board to board with new ids but keep their place on the island (STEAM_ACHIEVEMENTS §4.4).
   */
  overWall?: Set<string>;
}

/**
 * What a match adds to Steam's stats; `towers_bought` a bitmask by `SPECIAL_KINDS` and
 * `upgrades_taken` one by `UPGRADE_KINDS`, to be OR'd.
 */
export interface StatIncrements {
  castles_sealed: number;
  walls_destroyed: number;
  towers_bought: number;
  ships_sunk: number;
  upgrades_taken: number;
  /** Players who went out of a battle royale before the player did (§4.4). */
  players_outlasted: number;
}

export function noStats(): StatIncrements {
  return {
    castles_sealed: 0,
    walls_destroyed: 0,
    towers_bought: 0,
    ships_sunk: 0,
    upgrades_taken: 0,
    players_outlasted: 0,
  };
}

/** Steam's totals after a match: the stats' achievements read them. */
export type StatTotals = StatIncrements;

export class AchievementWatcher {
  readonly stats: StatIncrements = noStats();
  private readonly earned: AchievementId[] = [];
  private drained = 0;
  private readonly held: Set<AchievementId>;
  private readonly seat: number;

  /** By island id, its player. */
  private playerOfIsland = new Map<number, number>();
  private readonly shots = new Map<number, Shot>();
  /** This barrage's walls destroyed, by shooter then victim; it closes as the build phase opens. */
  private barrage: number[][] = [];
  private lastBarrage: number[][] = [];
  private barrageWalls = 0;
  private readonly lulled = new Map<number, number>();
  private readonly waveWalls = new Map<number, number>();
  /** Walls each of the seat's Rings of Fire has burnt, by ring id (Up in flames). */
  private readonly ringWalls = new Map<number, number>();
  /** Rivals the seat's Frost Cannon froze a tile of in this barrage, and in the last one. */
  private frozeNow = new Set<number>();
  private frozeLast = new Set<number>();
  /** Castles each player holds sealed as of the last count, for a breach to be seen. */
  private sealed: number[] = [];
  private buildClockEnd = Number.POSITIVE_INFINITY;
  private sealedBefore = 0;
  /** Cells the seat laid on a teammate's island. */
  private readonly lentCells = new Set<number>();
  private bought = 0;
  /** The seat's Fortified Towers laid over enough of its wall for Rock solid, by place. */
  private readonly overWall: Set<string>;
  /** The seat's island's corner, for a tower's place on it; found at the first look. */
  private islandCorner: { x: number; y: number } | null = null;
  private spentLife = false;
  private away = false;
  /** A campaign level: null until the first step says. */
  private campaign: boolean | null = null;
  private lesson = false;
  /** Each ship's hits as last told, for what a strike added. */
  private readonly shipHits = new Map<number, number>();
  /** Transports that have put a grunt ashore (Return to sender). */
  private readonly landed = new Set<number>();
  /** The seat's strikes on the fleet in this barrage, by kind and id. */
  private strikes = new Map<string, StrikeTally>();
  /** Ships the seat sank in this barrage (Broadside). */
  private sunkInBarrage = 0;
  /** Grunts the seat walled in, by the tick of the piece (Kettled). */
  private kettle = { tick: -1, grunts: 0 };

  constructor(
    private readonly config: AchievementsConfig,
    private readonly table: AchievementTable,
    /** Achievements already held, skipped — and the dearer checks with them. */
    held: Iterable<AchievementId> = [],
  ) {
    this.seat = table.seat;
    this.held = new Set(held);
    this.overWall = table.overWall ?? new Set();
  }

  /** Special towers the seat bought in this match. */
  get towersBought(): number {
    return this.bought;
  }

  /**
   * Walls destroyed in the barrage under way, or the last one until the next opens, by shooter
   * then victim: a battle royale's Lights out, the rival going out on a board of their own.
   */
  get barrageTaken(): readonly (readonly number[])[] {
    return this.barrage;
  }

  /** Rivals the seat's Frost Cannon froze a tile of in that barrage (a battle royale's Cold shoulder). */
  get frozeInBarrage(): ReadonlySet<number> {
    return this.frozeNow;
  }

  /** Achievements earned so far in this match, in the order earned. */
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
   * After every step, with the events it produced. `present` is false while a bot plays the
   * seat for an absent person: nothing it does is credited, and a result asks for the person
   * seated at the end (§3.2).
   */
  observe(state: MatchState, events: readonly MatchEvent[], present = true): void {
    if (this.campaign === null) {
      const level = state.ruleset.campaign;
      this.campaign = level !== undefined;
      // The campaign's training is a lesson, counted for its own achievement alone (§4.3).
      this.lesson = level?.script !== undefined;
      // The upgrades the seat brings to this level, each kind once whenever taken.
      // The minor ones (CAMPAIGN §10.2) count for nothing: Fully rigged is the six major cards.
      for (const kind of upgradesOf(state.ruleset, this.seat).taken) {
        if (MAJOR_UPGRADE_KINDS.includes(kind)) {
          this.stats.upgrades_taken |= 1 << UPGRADE_KINDS.indexOf(kind);
        }
      }
    }
    if (this.lesson) return;
    if (this.playerOfIsland.size === 0) {
      for (const p of state.players) this.playerOfIsland.set(p.islandId, p.id);
      const n = state.players.length;
      this.barrage = blank(n);
      this.lastBarrage = blank(n);
      this.sealed = new Array<number>(n).fill(0);
    }
    if (!present) this.away = true;
    const me = this.seat;
    const mine = present;
    let wallsFell = false;
    const struck = new Set<number>();
    /** Rivals a missile of the seat's Drone Towers took a wall of in this step (Look, no hands). */
    const byDrone = new Set<number>();
    /** Rivals a ghost of the seat's Haunted Towers took a wall of in this step (Boo!). */
    const byGhost = new Set<number>();

    const destroyed = (shooter: number, tiles: readonly number[]): void => {
      if (tiles.length === 0) return;
      wallsFell = true;
      for (const tile of tiles) {
        const victim = this.playerOfIsland.get(state.islandId[tile] ?? 0);
        if (victim !== undefined) this.barrage[shooter]![victim]!++;
        if (shooter === me && victim !== undefined) struck.add(victim);
      }
      if (shooter !== me || !mine) return;
      this.stats.walls_destroyed += tiles.length;
      this.barrageWalls += tiles.length;
      if (this.barrageWalls >= this.config.BIG_BARRAGE.walls) this.earn('BIG_BARRAGE');
    };

    for (const e of events) {
      switch (e.kind) {
        case 'phase_changed':
          if (e.phase === 'combat') {
            this.barrage = blank(state.players.length);
            this.barrageWalls = 0;
            this.strikes = new Map();
            this.sunkInBarrage = 0;
            this.frozeNow = new Set();
            if (this.wants('FIRST_BREACH') || this.wants('HANDS_FREE') || this.wants('BOO')) {
              this.sealed = sealedCounts(state);
            }
          } else if (e.phase === 'build') {
            this.lastBarrage = this.barrage;
            this.frozeLast = this.frozeNow;
            this.buildClockEnd = e.phaseEndTick;
          }
          break;
        case 'shot_fired':
          this.shots.set(e.shot.id, e.shot);
          break;
        case 'shot_impact': {
          const shot = this.shots.get(e.shotId);
          this.shots.delete(e.shotId);
          if (shot === undefined) break;
          destroyed(shot.owner, e.destroyed);
          if (shot.owner !== me || !mine) break;
          if (shot.kind === 'drone' && e.destroyed.length > 0) {
            for (const tile of e.destroyed) {
              const victim = this.playerOfIsland.get(state.islandId[tile] ?? 0);
              if (victim !== undefined) byDrone.add(victim);
            }
          }
          if (shot.kind === 'bertha' && e.destroyed.length >= this.config.BIG_BANG.walls) {
            this.earn('BIG_BANG');
          }
          if (shot.kind === 'biggest' && e.destroyed.length >= this.config.HEAVYWEIGHT.walls) {
            this.earn('HEAVYWEIGHT');
          }
          break;
        }
        case 'lightning_struck':
          destroyed(e.owner, e.destroyed);
          if (e.owner === me && mine && e.destroyed.length >= this.config.CHAIN_REACTION.walls) {
            this.earn('CHAIN_REACTION');
          }
          break;
        case 'laser_fired':
          destroyed(e.owner, e.destroyed);
          if (e.owner === me && mine && e.destroyed.length >= this.config.STRAIGHT_THROUGH.walls) {
            this.earn('STRAIGHT_THROUGH');
          }
          break;
        case 'wave_ended':
          if (e.destroyed === null) break;
          destroyed(e.owner, [e.destroyed]);
          if (e.owner === me && mine) {
            const n = (this.waveWalls.get(e.waveId) ?? 0) + 1;
            this.waveWalls.set(e.waveId, n);
            if (n >= this.config.BASS_DROP.walls) this.earn('BASS_DROP');
          }
          break;
        case 'ring_burnt':
          if (!e.destroyed) break;
          destroyed(e.owner, [e.tile]);
          if (e.owner === me && mine) {
            const n = (this.ringWalls.get(e.ringId) ?? 0) + 1;
            this.ringWalls.set(e.ringId, n);
            if (n >= this.config.UP_IN_FLAMES.walls) this.earn('UP_IN_FLAMES');
          }
          break;
        case 'ghost_struck':
          // A ghost whose owner is on another battlefield (a battle royale's) takes walls for no
          // one here.
          if (e.ghost.owner < 0) break;
          destroyed(e.ghost.owner, e.destroyed);
          if (e.ghost.owner === me && mine) {
            for (const tile of e.destroyed) {
              const victim = this.playerOfIsland.get(state.islandId[tile] ?? 0);
              if (victim !== undefined) byGhost.add(victim);
            }
          }
          break;
        case 'gun_slept':
          if (e.owner === me && mine) {
            const n = (this.lulled.get(e.shotId) ?? 0) + 1;
            this.lulled.set(e.shotId, n);
            if (n >= this.config.SWEET_DREAMS.guns) this.earn('SWEET_DREAMS');
          }
          break;
        case 'tile_frozen': {
          const victim = this.playerOfIsland.get(state.islandId[e.tile] ?? 0);
          if (e.owner === me && mine && victim !== undefined && this.rival(state, victim)) {
            this.frozeNow.add(victim);
          }
          break;
        }
        case 'walls_repaired':
          wallsFell = true; // walls stood again: the count of sealed castles may have risen
          break;
        case 'cannon_placed':
          if (e.player === me && mine && e.cannonKind !== 'cannon') this.towerBought(state, e);
          break;
        case 'piece_placed':
          if (e.player !== me || !mine) break;
          this.lend(state, e.cells);
          if (e.tick >= this.buildClockEnd && this.sealedBefore === 0) {
            if ((state.players[me]?.enclosedCastles ?? 0) > 0) this.earn('JUST_IN_TIME');
          }
          break;
        case 'round_resolved':
          for (const result of e.results) {
            if (result.player === me && mine) this.resolved(state, result.enclosedCastles);
          }
          if (mine) this.neighbourly(state, e.results);
          break;
        case 'player_continued':
        case 'player_eliminated':
          if (e.player === me) this.spentLife = true;
          else if (mine && this.rival(state, e.player)) this.lifeLost(e.player);
          break;
        case 'grunt_landed':
          if (e.from !== null) this.landed.add(e.from);
          break;
        case 'ship_hit': {
          const before = this.shipHits.get(e.shipId) ?? 0;
          this.shipHits.set(e.shipId, e.hits);
          if (e.player === me && mine) {
            const tally = this.strike(e.by);
            tally.hits += e.hits - before;
            tally.targets.add(`ship:${e.shipId}`);
            this.struckFleet(tally);
          }
          break;
        }
        case 'ship_sunk':
          this.shipHits.delete(e.ship.id);
          if (e.player === me && mine) this.sank(e.ship.kind, e.ship.id, e.by);
          break;
        case 'grunt_killed':
          if (e.player !== me || !mine) break;
          if (e.how === 'walled') {
            if (this.kettle.tick !== e.tick) this.kettle = { tick: e.tick, grunts: 0 };
            this.kettle.grunts++;
            if (this.kettle.grunts >= this.config.KETTLED.grunts) this.earn('KETTLED');
          } else {
            const tally = this.strike(e.by);
            tally.hits++;
            tally.targets.add(`grunt:${e.gruntId}`);
            this.struckFleet(tally);
          }
          break;
        case 'game_over':
          if (present) this.finished(state);
          break;
        default:
      }
    }

    // A breach is seen by counting afresh after the walls fell: `enclosedCastles` is not
    // refreshed by shots. Once a step, and only until the achievement is held.
    // Look, no hands is the same breach, with a Drone Tower's missile among the walls that fell;
    // Boo! with a Haunted Tower's ghost.
    const breaches = this.wants('FIRST_BREACH') || this.wants('HANDS_FREE') || this.wants('BOO');
    if (wallsFell && breaches && this.sealed.length > 0) {
      const now = sealedCounts(state);
      for (const v of mine ? struck : []) {
        if (now[v]! >= this.sealed[v]!) continue;
        this.earn('FIRST_BREACH');
        if (byDrone.has(v)) this.earn('HANDS_FREE');
        if (byGhost.has(v)) this.earn('BOO');
      }
      this.sealed = now;
    }
    this.sealedBefore = state.players[me]?.enclosedCastles ?? 0;
  }

  private wants(id: AchievementId): boolean {
    if ((this.campaign === true ? VERSUS_ONLY : CAMPAIGN_ONLY).has(id)) return false;
    return !this.held.has(id) && !this.earned.includes(id);
  }

  /** The tally of one strike of the seat's on the fleet, begun at its first hit. */
  private strike(by: Strike): StrikeTally {
    const key = `${by.kind}:${by.id}`;
    let tally = this.strikes.get(key);
    if (tally === undefined) {
      tally = { kind: by.kind, hits: 0, targets: new Set(), sunk: 0 };
      this.strikes.set(key, tally);
    }
    return tally;
  }

  /** A strike of a tower's on the fleet, as it adds up: the towers' achievements, read at sea. */
  private struckFleet(tally: StrikeTally): void {
    const targets = tally.targets.size;
    const { BIG_BANG, CHAIN_REACTION, STRAIGHT_THROUGH, BASS_DROP } = this.config;
    if (tally.kind === 'bertha' && tally.hits >= BIG_BANG.hits) this.earn('BIG_BANG');
    if (tally.kind === 'lightning' && targets >= CHAIN_REACTION.targets) {
      this.earn('CHAIN_REACTION');
    }
    if (tally.kind === 'laser' && targets >= STRAIGHT_THROUGH.targets) {
      this.earn('STRAIGHT_THROUGH');
    }
    if (tally.kind === 'subwoofer' && targets >= BASS_DROP.targets) this.earn('BASS_DROP');
  }

  /** A ship the seat sank (§4.3: Thaw, Return to sender, Broadside, Mind the mine). */
  private sank(kind: string, shipId: number, by: Strike): void {
    this.stats.ships_sunk++;
    this.sunkInBarrage++;
    if (this.sunkInBarrage >= this.config.BROADSIDE.ships) this.earn('BROADSIDE');
    if (kind === 'frostship') this.earn('FROST_SUNK');
    if (kind === 'transport' && !this.landed.has(shipId)) this.earn('RETURN_TO_SENDER');
    if (by.kind === 'mine') this.earn('MIND_THE_MINE');
    if (by.kind === 'drone') this.earn('HANDS_FREE');
    const tally = this.strike(by);
    tally.sunk++;
    if (by.kind === 'biggest' && tally.sunk >= this.config.HEAVYWEIGHT.ships) {
      this.earn('HEAVYWEIGHT');
    }
    if (by.kind === 'firering' && tally.sunk >= this.config.UP_IN_FLAMES.ships) {
      this.earn('UP_IN_FLAMES');
    }
    if (by.kind === 'ghost' && tally.sunk >= this.config.BOO.ships) this.earn('BOO');
  }

  private earn(id: AchievementId): void {
    if (this.wants(id)) this.earned.push(id);
  }

  private rival(state: MatchState, player: number): boolean {
    return state.players[player]?.team !== state.players[this.seat]?.team;
  }

  /** The seat's resolution: its castles and ground (§4: 3, 7, 8, 9, 10). */
  private resolved(state: MatchState, castles: number): void {
    this.stats.castles_sealed += castles;
    const island = state.players[this.seat]?.islandId ?? 0;
    if (castles === 0) return;
    if (this.wants('POCKET') && pocketCount(state, this.seat) > 0) this.earn('POCKET');
    const own = state.castles.filter((c) => c.islandId === island).length;
    if (own > 0 && castles >= own) this.earn('FULL_ESTATE');
    if (this.wants('LAND_GRAB') || this.wants('EMPIRE')) {
      let tiles = 0;
      for (const t of state.territory) if (t === island) tiles++;
      if (tiles >= this.config.LAND_GRAB.tiles) this.earn('LAND_GRAB');
      if (tiles >= this.config.EMPIRE.tiles) this.earn('EMPIRE');
    }
  }

  /**
   * Cells laid on a teammate's island, kept for Good neighbour; in a campaign, where the team
   * shares one island, every cell the seat laid.
   */
  private lend(state: MatchState, cells: readonly number[]): void {
    const own = state.players[this.seat]?.islandId;
    for (const cell of cells) {
      if (this.campaign === true || state.islandId[cell] !== own) this.lentCells.add(cell);
    }
  }

  /**
   * A teammate's castle sealed with the seat's blocks in its wall: a block the seat laid on
   * the teammate's island, still standing, bordering the ground they hold sealed.
   */
  private neighbourly(
    state: MatchState,
    results: readonly { player: number; enclosedCastles: number }[],
  ): void {
    if (this.lentCells.size === 0 || !this.wants('GOOD_NEIGHBOUR')) return;
    for (const cell of [...this.lentCells]) {
      if (state.structure[cell] !== Structure.Wall) this.lentCells.delete(cell);
    }
    if (this.campaign === true) {
      if (this.heldByTeammate(state)) this.earn('GOOD_NEIGHBOUR');
      return;
    }
    for (const result of results) {
      if (result.player === this.seat || result.enclosedCastles === 0) continue;
      if (this.rival(state, result.player)) continue;
      const island = state.players[result.player]?.islandId;
      for (const cell of this.lentCells) {
        if (state.islandId[cell] === island && borders(state, cell, island)) {
          this.earn('GOOD_NEIGHBOUR');
          return;
        }
      }
    }
  }

  /**
   * A campaign's Good neighbour: a castle a teammate holds at this resolution (`castleHolders`,
   * CAMPAIGN §6.1) with a block the seat laid, still standing, bordering its sealed ground.
   */
  private heldByTeammate(state: MatchState): boolean {
    const enclosed: boolean[] = [];
    for (const castle of state.castles) enclosed[castle.id] = castle.enclosed;
    const holders = castleHolders(state, enclosed);
    const { width, height } = state;
    for (const [k, castle] of state.castles.entries()) {
      const holder = holders[k] ?? -1;
      if (holder < 0 || holder === this.seat || this.rival(state, holder)) continue;
      // The castle's sealed ground, 8-connected as the escape flood is.
      const start = castle.y * width + castle.x;
      if (state.territory[start] === 0) continue;
      const region = new Set([start]);
      const queue = [start];
      while (queue.length > 0) {
        const i = queue.pop() as number;
        const x = i % width;
        const y = (i - x) / width;
        for (const [ox, oy] of NEIGHBOURS_8) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (state.territory[j] === 0 || region.has(j)) continue;
          region.add(j);
          queue.push(j);
        }
      }
      for (const cell of this.lentCells) {
        const x = cell % width;
        const y = (cell - x) / width;
        for (const [ox, oy] of NEIGHBOURS_8) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && region.has(ny * width + nx)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * A rival spent a life or went out at a resolution: the seat's if it took more of their wall
   * than anyone in the barrage before (Lights out), and their island frozen by its Frost Cannon
   * for the build phase between (Cold shoulder).
   */
  private lifeLost(victim: number): void {
    const taken = this.lastBarrage.map((row) => row[victim] ?? 0);
    const mineTaken = taken[this.seat] ?? 0;
    if (mineTaken > 0 && taken.every((n, p) => p === this.seat || n < mineTaken)) {
      this.earn('LIGHTS_OUT');
    }
    if (this.frozeLast.has(victim)) this.earn('COLD_SHOULDER');
  }

  private towerBought(
    state: MatchState,
    e: { cannonId: number; cannonKind: string; wallsCovered?: number },
  ): void {
    this.earn('SPECIAL_DELIVERY');
    this.bought++;
    const bit = SPECIAL_KINDS.indexOf(e.cannonKind as SpecialKind);
    if (bit >= 0) this.stats.towers_bought |= 1 << bit;
    if (e.cannonKind === 'architect' && this.wants('ARCHITECT_ZONING')) {
      const architects = state.cannons.filter(
        (c) => c.owner === this.seat && c.kind === 'architect',
      );
      if (apartSet(state, architects, this.config.ARCHITECT_ZONING.towers)) {
        this.earn('ARCHITECT_ZONING');
      }
    }
    if (e.cannonKind === 'fortified' && this.wants('ROCK_SOLID')) {
      const { towers, walls } = this.config.ROCK_SOLID;
      const placed = state.cannons.find((c) => c.id === e.cannonId);
      if (placed !== undefined && (e.wallsCovered ?? 0) >= walls) {
        this.overWall.add(this.placeOf(state, placed));
      }
      // Those still standing: a continue wipes the island, its towers with it.
      const standing = state.cannons.filter(
        (c) =>
          c.owner === this.seat &&
          c.kind === 'fortified' &&
          this.overWall.has(this.placeOf(state, c)),
      ).length;
      if (standing >= towers) this.earn('ROCK_SOLID');
    }
  }

  /** A gun's place on the seat's island, from its corner: the same on every board it is moved to. */
  private placeOf(state: MatchState, cannon: Cannon): string {
    if (this.islandCorner === null) {
      const island = state.players[this.seat]?.islandId ?? -1;
      let x = state.width;
      let y = state.height;
      for (let i = 0; i < state.islandId.length; i++) {
        if (state.islandId[i] !== island) continue;
        x = Math.min(x, i % state.width);
        y = Math.min(y, Math.floor(i / state.width));
      }
      this.islandCorner = { x, y };
    }
    return `${cannon.x - this.islandCorner.x},${cannon.y - this.islandCorner.y}`;
  }

  /** The match's end, the person at the table (§4: 1, 2, 14–17, 19, 34, 35). */
  private finished(state: MatchState): void {
    this.earn('FIRST_MATCH');
    const me = state.players[this.seat];
    if (me === undefined) return;
    const level = state.ruleset.campaign;
    if (level !== undefined) {
      // A campaign never seats a bot (CAMPAIGN §0, §13): two players are two people, online.
      const together = state.players.length >= 2;
      if (together) this.earn('AMONG_FRIENDS');
      if (state.endedBy !== 'level_cleared') return;
      this.earn('LEVEL_CLEARED');
      if (together) this.earn('ALL_HANDS');
      if (this.bought >= this.config.TOWERING_VICTORY.towers) {
        this.earn('TOWERING_VICTORY');
      }
      // The final battle cleared is the campaign won, whoever sits at it (§4.3).
      if (level.level === CAMPAIGN_LEVELS - 1) {
        this.earn('CAMPAIGN_WON');
        if (level.difficulty === 'veteran' || level.difficulty === 'legend') {
          this.earn('CAMPAIGN_VETERAN');
        }
        if (level.difficulty === 'legend') this.earn('CAMPAIGN_LEGEND');
      }
      return;
    }
    if (!this.spentLife && !me.eliminated && !this.away) this.earn('UNTOUCHABLE');
    if (this.table.levels.filter((level) => level === null).length >= 2) {
      this.earn('AMONG_FRIENDS');
    }
    const won =
      !state.draw &&
      state.winners.length > 0 &&
      state.winners.every((w) => state.players[w]?.team === me.team);
    if (!won) return;
    this.earn('FIRST_WIN');
    const floor = this.opponentFloor(state);
    if (floor >= this.config.SEASONED.levelFloor) this.earn('SEASONED');
    if (floor >= this.config.WARLORD.levelFloor) this.earn('WARLORD');
    if (state.endedBy === 'elimination') this.earn('SOLE_SURVIVOR');
    if (state.players.some((p) => p.id !== me.id && p.team === me.team)) {
      this.earn('IN_GOOD_COMPANY');
    }
    if (this.bought >= this.config.TOWERING_VICTORY.towers) this.earn('TOWERING_VICTORY');
  }

  /** The weakest opponent bot's level; a person, or no bot at all, passes any floor (§3.3). */
  private opponentFloor(state: MatchState): number {
    let floor = Number.POSITIVE_INFINITY;
    for (const p of state.players) {
      if (!this.rival(state, p.id)) continue;
      const level = this.table.levels[p.id];
      if (level !== null && level !== undefined) floor = Math.min(floor, level);
    }
    return floor;
  }
}

/** The stats' achievements, met by Steam's totals after a match. */
export function statAchievements(config: AchievementsConfig, totals: StatTotals): AchievementId[] {
  const met: AchievementId[] = [];
  if (totals.castles_sealed >= config.SEAL_OF_APPROVAL.castles) met.push('SEAL_OF_APPROVAL');
  if (totals.walls_destroyed >= config.DEMOLITION_CREW.walls) met.push('DEMOLITION_CREW');
  if (towersBoughtCount(totals.towers_bought) >= COUNTED_KINDS.length) met.push('ALL_TOWERS');
  if (totals.ships_sunk >= config.DAVY_JONES.ships) met.push('DAVY_JONES');
  if (upgradesTakenCount(totals.upgrades_taken) >= MAJOR_UPGRADE_KINDS.length) {
    met.push('FULLY_RIGGED');
  }
  if (totals.players_outlasted >= config.ROYALE_OUTLASTED.players) met.push('ROYALE_OUTLASTED');
  return met;
}

/** The kinds set in an `upgrades_taken` mask: Steam's `upgrades_taken_count`, its progress. */
export function upgradesTakenCount(mask: number): number {
  let count = 0;
  for (const kind of MAJOR_UPGRADE_KINDS) if ((mask >> UPGRADE_KINDS.indexOf(kind)) & 1) count++;
  return count;
}

/**
 * The kinds set in a `towers_bought` mask: Steam's `towers_bought_count`, its progress. Only the
 * towers counted (`COUNTED_KINDS`): a retired one's bit (the Rapid Cannon's, 2026-11-20), set by a
 * match from before, counts for nothing, so Tower of Babel asks for the ten whatever was bought.
 */
export function towersBoughtCount(mask: number): number {
  let count = 0;
  for (const kind of COUNTED_KINDS) if ((mask >> SPECIAL_KINDS.indexOf(kind)) & 1) count++;
  return count;
}

/** A tournament the host's team played to its end. */
export interface TournamentResult {
  /** Their team won it. */
  champion: boolean;
  /** Their matches, and those they won outright. */
  matches: number;
  won: number;
}

export function tournamentAchievements(result: TournamentResult): AchievementId[] {
  const met: AchievementId[] = ['SEASON_TICKET'];
  if (result.champion) met.push('CHAMPION');
  if (result.champion && result.matches > 0 && result.won === result.matches) {
    met.push('INVINCIBLE');
  }
  return met;
}

function blank(n: number): number[][] {
  return Array.from({ length: n }, () => new Array<number>(n).fill(0));
}

function sealedCounts(state: MatchState): number[] {
  return computeEnclosure(state).enclosedCastlesByPlayer.slice();
}

function borders(state: MatchState, cell: number, island: number | undefined): boolean {
  const x = cell % state.width;
  const y = (cell - x) / state.width;
  for (const [ox, oy] of NEIGHBOURS_8) {
    const nx = x + ox;
    const ny = y + oy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
    if (state.territory[ny * state.width + nx] === island) return true;
  }
  return false;
}

/** Whether any `count` of these Architects have reaches no tile shares (Zoning laws). */
function apartSet(state: MatchState, architects: readonly Cannon[], count: number): boolean {
  if (architects.length < count) return false;
  const apart = (a: Cannon, b: Cannon): boolean => !reachesMeet(state, a, b);
  const pick = (from: number, chosen: Cannon[]): boolean => {
    if (chosen.length === count) return true;
    for (let i = from; i < architects.length; i++) {
      const next = architects[i]!;
      if (chosen.every((c) => apart(c, next)) && pick(i + 1, [...chosen, next])) return true;
    }
    return false;
  };
  return pick(0, []);
}

/** Whether a tile lies within the repair reach of both (`inRepairReach`, its cost's radius). */
export function reachesMeet(state: MatchState, a: Cannon, b: Cannon): boolean {
  const ra = repairRadiusOf(state.ruleset, a.cost);
  const rb = repairRadiusOf(state.ruleset, b.cost);
  const x0 = Math.floor(Math.max(a.x - ra, b.x - rb)) - 1;
  const x1 = Math.ceil(Math.min(a.x + a.w + ra, b.x + b.w + rb)) + 1;
  const y0 = Math.floor(Math.max(a.y - ra, b.y - rb)) - 1;
  const y1 = Math.ceil(Math.min(a.y + a.h + ra, b.y + b.h + rb)) + 1;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (inRepairReach(a, ra, x, y) && inRepairReach(b, rb, x, y)) return true;
    }
  }
  return false;
}
