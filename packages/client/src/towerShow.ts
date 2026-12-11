import { defaultRuleset, variantCost, variantKind, type TowerVariant } from '@bollfort/config';
import {
  advanceWaves,
  advanceFireRings,
  applyEnclosure,
  strikeGhosts,
  drainEvents,
  fire,
  inFlight,
  launchDrones,
  placeCannon,
  repairWalls,
  resolveImpacts,
  stateFromAscii,
  withSpecials,
  type MatchEvent,
  type MatchState,
} from '@bollfort/sim';

/**
 * What a special tower does, played by the rules themselves for the tower menu's preview
 * (the user's, 2026-10-16): two small islands, the chooser's on the left with their tower —
 * or an ordinary cannon, for none — and a rival's on the right, and a loop of shots fired
 * with the sim's own `fire`, landed by `resolveImpacts` and, for the Architect, rebuilt by
 * `repairWalls`. So every number is the chosen variant's own: Bertha's cross and her flight,
 * the Architect's reach, the Drone Tower's volley, the Laser's walls pierced, the Subwoofer's waves
 * and its cooldown between them. No Pixi here; `towerPreview.ts` draws it.
 */

/** `XX` is the chooser's gun, as `stateFromAscii` writes it: `*`, or a tower's letter. */
const BOARD = `
  ............................
  .,,,,,,,,,,,....,,,,,,,,,,,.
  .,#########,....,#########,.
  .,#,,,,,,,#,....,#,,,,,,,#,.
  .,#,@@,,XX#,....,#**,**@@#,.
  .,#,@@,,XX#,....,#**,**@@#,.
  .,#,,,,,,,#,....,#,,,,,,,#,.
  .,#########,....,#########,.
  .,,,,,,,,,,,....,,,,,,,,,,,.
  ............................
`;
/** Where the rival's island begins: everything from this column on is theirs. */
const RIVAL_FROM = 16;

/** The rival's west wall, facing the chooser's gun across the channel. */
const FACING = [
  { x: 17, y: 4 },
  { x: 17, y: 3 },
  { x: 17, y: 5 },
] as const;
/**
 * The Laser Tower's aim: the rival's top wall, from the gun at (8.5, 4.5), so the beam runs
 * along it — through the west wall's top, then that wall a block after another, as many as the
 * variant pierces (two, and at cost 3 a third half the time).
 */
const ALONG_TOP = { x: 22, y: 2 } as const;
/**
 * The Subwoofer's aim: the board's east edge, level with its gun, so its lanes cross the rival's
 * west wall and then its east wall each in a row of its own. From a 2x2 gun's centre no aim is
 * quite level; aimed at the wall itself, its upper lane crept a row up by the far wall.
 */
const FAR_EAST = { x: 27, y: 4 } as const;
/**
 * The Ring of Fire's aim: inside the rival's ring by its north-west corner, on a gun the ring
 * spares, so the ring crosses the west wall and the top wall — six blocks, more than it burns —
 * and it is seen to be aimed beside the wall, not at it.
 */
const BESIDE_CORNER = { x: 19, y: 4 } as const;
/**
 * The rival's barrage on the chooser's Architect, at (8, 4): the east wall beside it, which
 * both costs rebuild; the top wall above it, which only cost 3's wider reach takes in; and a
 * corner far from it, which neither does — so the reach is seen where it ends.
 */
const ON_ARCHITECT = [
  { x: 10, y: 4 },
  { x: 10, y: 6 },
  { x: 9, y: 2 },
  { x: 4, y: 7 },
] as const;

const GLYPH: Record<TowerVariant, string> = {
  bertha2: 'b',
  bertha3: 'B',
  architect2: 'a',
  architect3: 'A',
  rapid2: 'r',
  rapid3: 'R',
  lightning2: 'l',
  lightning3: 'L',
  biggest2: 'g',
  biggest3: 'G',
  laser2: 'x',
  laser3: 'X',
  frost2: 'f',
  frost3: 'F',
  lullaby2: 'z',
  lullaby3: 'Z',
  subwoofer2: 'w',
  subwoofer3: 'W',
  drone2: 'd',
  drone3: 'D',
  fortified2: 'k',
  fortified3: 'K',
  firering2: 'o',
  firering3: 'O',
  haunted2: 'h',
  haunted3: 'H',
};

/** Before the first shot of a loop, after its last lands, and before the repair. */
const AIM_MS = 700;
const AFTER_MS = 1400;
const REPAIR_MS = 600;
/** The Haunted Tower's: the ghost over the gap, then over the wall rebuilt, before it strikes. */
const HAUNT_MS = 1100;
/**
 * A Fortified Tower's placing, as the loop opens: the ring whole, then the tower's square held over
 * its wall from `GHOST_MS`, and set down on it at `PLACE_MS` — the only tower placed on walls, which
 * the show is to make plain (the users' feedback, 2026-11-21).
 */
const GHOST_MS = 500;
const PLACE_MS = 1700;

/** The board for a variant: both rings sealed, every gun active, towers played. */
export function showState(variant: TowerVariant | null): MatchState {
  let art = BOARD.replaceAll('X', variant === null ? '*' : GLYPH[variant]);
  // No click fires a Drone Tower: a cannon of the chooser's beside it, between it and the castle,
  // fires the shot that aims it.
  if (variant !== null && variantKind(variant) === 'drone') art = art.replaceAll('@@,,', '@@**');
  // A Fortified Tower is placed as the loop opens (`fortifiedSpot`): the ring whole until then.
  if (variant !== null && variantKind(variant) === 'fortified') art = BOARD.replaceAll('XX', ',,');
  const islands = art
    .split('\n')
    .map((row) =>
      [...row]
        .map((c, x) => {
          const at = x - (row.length - row.trimStart().length);
          return at >= RIVAL_FROM && c !== '.' && c !== ' ' ? '2' : c === ' ' ? ' ' : '.';
        })
        .join(''),
    )
    .join('\n');
  const state = stateFromAscii(art, withSpecials(defaultRuleset), islands);
  state.phase = 'combat';
  state.phaseEndTick = Number.MAX_SAFE_INTEGER;
  for (const player of state.players) {
    const castle = state.castles.find((c) => c.islandId === player.islandId);
    player.startingCastleId = castle?.id ?? null;
  }
  const chooser = state.players[0];
  if (chooser !== undefined) chooser.special = variant;
  applyEnclosure(state);
  return state;
}

/** The barrels of the chooser's Fortified Tower, by the default rules. */
function state0Barrels(variant: TowerVariant): number {
  const config = defaultRuleset.specials.fortified?.[variantCost(variant) === 3 ? '3' : '2'];
  return config?.barrels ?? 1;
}

/**
 * Where the chooser's Fortified Tower is set into its ring, its top left: over the east wall
 * (column 10), its east side the wall — a 2x2 over the wall's middle, a 3x3 reaching a column
 * further in, from a row higher.
 */
export function fortifiedSpot(variant: TowerVariant): { x: number; y: number; size: number } {
  const size = variantCost(variant) === 3 ? 3 : 2;
  return { x: 11 - size, y: size === 3 ? 3 : 4, size };
}

/**
 * The rival's barrage on the chooser's Fortified Tower: two shots at its tiles, which stand, while
 * it fires back.
 */
const ON_FORTIFIED = [
  { x: 10, y: 4 },
  { x: 10, y: 5 },
] as const;

interface Planned {
  player: number;
  x: number;
  y: number;
  /** Not fired before this many milliseconds into the loop. */
  at: number;
}

/** One frame's news for the drawing: the sim's events, and whether the board was reset. */
export interface ShowFrame {
  events: MatchEvent[];
  reset: boolean;
}

export class TowerShow {
  readonly state: MatchState;
  private readonly structure: MatchState['structure'];
  private readonly owner: MatchState['owner'];
  private ticks = 0;
  /** Milliseconds into the current loop. */
  private ms = 0;
  private plan: Planned[] = [];
  /** The Architect's repair still to come, at this time; null once done or for no repair. */
  private repairAt: number | null = null;
  /** When the loop's last shot landed (and its repair ran); null while it is going on. */
  private doneAt: number | null = null;
  /**
   * A Drone Tower's missiles still to launch this loop, one a barrel: it fires by itself round the
   * anchor the cannon beside it sets with its shot, and is stopped after one volley.
   */
  private dronesLeft = 0;
  /** When this loop's Fortified Tower is set down; null once it stands, or for any other tower. */
  private placeAt: number | null = null;
  /**
   * The Haunted Tower's next battle: when the walls its shot cleared stand again, rebuilt as in a
   * build phase under its ghost, and the battle begins in which the ghost strikes them; null before
   * its shot has landed and once that battle has begun.
   */
  private rebuildAt: number | null = null;
  private haunting = false;

  constructor(readonly variant: TowerVariant | null) {
    this.state = showState(variant);
    this.structure = this.state.structure.slice();
    this.owner = this.state.owner.slice();
    this.begin();
  }

  /** Plays on by `deltaMs` of real time, at the rules' tick rate. */
  advance(deltaMs: number): ShowFrame {
    const state = this.state;
    let reset = false;
    this.ms += deltaMs;
    this.ticks += (deltaMs * state.ruleset.tickRateHz) / 1000;
    while (state.tick < Math.floor(this.ticks)) {
      state.tick++;
      resolveImpacts(state);
      advanceWaves(state);
      advanceFireRings(state);
      strikeGhosts(state);
      if (this.dronesLeft > 0) {
        const before = state.nextShotId;
        launchDrones(state);
        this.dronesLeft -= state.nextShotId - before;
      }
    }
    if (this.placeAt !== null && this.ms >= this.placeAt) this.place();
    // A gun fires once it is loaded: a plan waits on its barrel, as a click would.
    while (this.plan.length > 0 && this.ms >= (this.plan[0] as Planned).at) {
      const next = this.plan[0] as Planned;
      if ('rejection' in fire(state, next.player, next.x, next.y)) break;
      this.plan.shift();
    }
    const quiet =
      this.placeAt === null &&
      this.plan.length === 0 &&
      this.dronesLeft <= 0 &&
      !inFlight(state) &&
      state.ghosts.length === 0;
    // A ghost over the gap its shot made: the wall rebuilt under it, then the battle after, in
    // which it strikes again.
    if (state.ghosts.length > 0 && !this.haunting && this.plan.length === 0 && !inFlight(state)) {
      this.rebuildAt ??= this.ms + HAUNT_MS;
      if (this.ms >= this.rebuildAt) this.nextBattle();
    }
    if (quiet && this.repairAt === null && this.doneAt === null) {
      if (this.isArchitect()) this.repairAt = this.ms + REPAIR_MS;
      else this.doneAt = this.ms;
    }
    if (this.repairAt !== null && this.ms >= this.repairAt) {
      repairWalls(state);
      this.repairAt = null;
      this.doneAt = this.ms;
    }
    if (this.doneAt !== null && this.ms >= this.doneAt + AFTER_MS) {
      this.restore();
      this.begin();
      reset = true;
    }
    return { events: drainEvents(state), reset };
  }

  /**
   * The Fortified Tower held over the wall before it is set down, its top left and size; null at
   * any other moment, and for any other tower.
   */
  get placing(): { x: number; y: number; size: number } | null {
    const variant = this.variant;
    if (this.placeAt === null || this.ms < GHOST_MS || variant === null) return null;
    return fortifiedSpot(variant);
  }

  /**
   * The Fortified Tower set down over the wall by the rules' own `placeCannon`, in a cannon phase
   * of its own, which then gives way to combat.
   */
  private place(): void {
    const state = this.state;
    const variant = this.variant as TowerVariant;
    const spot = fortifiedSpot(variant);
    const chooser = state.players[0]!;
    chooser.openingPlacement = false;
    chooser.specialsBought = 0;
    chooser.cannonsToPlace = variantCost(variant);
    const placed = placeCannon(state, 0, spot.x, spot.y, true);
    if ('rejection' in placed) throw new Error(`Fortified Tower refused: ${placed.rejection}`);
    chooser.cannonsToPlace = 0;
    state.phase = 'combat';
    this.placeAt = null;
  }

  /**
   * The walls back as they were, as their owner rebuilds them in the build phase, and the next
   * battle begun, its clock set so that the ghost's moment comes `HAUNT_MS` on.
   */
  private nextBattle(): void {
    const state = this.state;
    state.structure.set(this.structure);
    state.owner.set(this.owner);
    const ghost = state.ghosts[0];
    const length = Math.ceil((state.ruleset.phases.combatMs * state.ruleset.tickRateHz) / 1000);
    const wait = Math.ceil((HAUNT_MS * state.ruleset.tickRateHz) / 1000);
    state.round++;
    state.phaseEndTick = state.tick + length - (ghost?.delay ?? 0) + wait;
    this.haunting = true;
    this.rebuildAt = null;
  }

  /** How far into its tick the show is, 0 to 1, for the waves to glide between ticks. */
  get tickFraction(): number {
    return this.ticks - Math.floor(this.ticks);
  }

  private isArchitect(): boolean {
    return this.variant !== null && variantKind(this.variant) === 'architect';
  }

  /** The loop's shots: the chooser's at the rival's wall, or the rival's at the Architect. */
  private begin(): void {
    this.ms = 0;
    this.doneAt = null;
    this.repairAt = null;
    this.placeAt = null;
    this.rebuildAt = null;
    this.haunting = false;
    const variant = this.variant;
    if (variant !== null && variantKind(variant) === 'architect') {
      this.plan = ON_ARCHITECT.map((t) => ({ player: 1, ...t, at: AIM_MS }));
    } else if (variant !== null && variantKind(variant) === 'drone') {
      // The cannon beside it fires at the rival's wall, which aims it; then it launches a volley
      // into the area round that shot by itself, its area outlined there for the loop.
      this.plan = [{ player: 0, ...FACING[0], at: AIM_MS }];
      this.dronesLeft = variantCost(variant);
    } else if (variant !== null && variantKind(variant) === 'fortified') {
      // Its guns fire at the rival's wall — the 3x3's two together — and the rival's shots at it
      // land and clear nothing.
      // First it is held over the wall in a cannon phase, as a person places it, then set down
      // there (`place`).
      const guns = state0Barrels(variant);
      this.state.phase = 'cannon_place';
      this.placeAt = PLACE_MS;
      this.plan = [
        ...FACING.slice(0, guns).map((t) => ({ player: 0, ...t, at: PLACE_MS + AIM_MS })),
        ...ON_FORTIFIED.map((t) => ({ player: 1, ...t, at: PLACE_MS + AIM_MS + 200 })),
      ];
    } else if (variant !== null && variantKind(variant) === 'laser') {
      this.plan = [{ player: 0, ...ALONG_TOP, at: AIM_MS }];
    } else if (variant !== null && variantKind(variant) === 'firering') {
      this.plan = [{ player: 0, ...BESIDE_CORNER, at: AIM_MS }];
    } else if (variant !== null && variantKind(variant) === 'subwoofer') {
      // Two waves at the rival's wall facing it, the second once reloaded: the first opens a gap
      // as wide as the wave, the second goes through it to the wall behind.
      this.plan = [0, 1].map(() => ({ player: 0, ...FAR_EAST, at: AIM_MS }));
    } else {
      this.plan = [{ player: 0, ...FACING[0], at: AIM_MS }];
    }
  }

  /** The walls back as they were, every gun loaded, for the next loop. */
  private restore(): void {
    const state = this.state;
    state.structure.set(this.structure);
    state.owner.set(this.owner);
    // The Fortified Tower lifted, to be set down again; the ground under it sealed as before.
    if (state.cannons.some((c) => c.kind === 'fortified')) {
      state.cannons = state.cannons.filter((c) => c.kind !== 'fortified');
      applyEnclosure(state);
    }
    state.shots = [];
    state.waves = [];
    state.fireRings = [];
    state.ghosts = [];
    state.phaseEndTick = Number.MAX_SAFE_INTEGER;
    state.lostWalls = [];
    state.frozen = [];
    // The Drone Tower's aim with them: the next loop's shot sets it again.
    for (const player of state.players) delete player.droneAnchor;
    for (const cannon of state.cannons) {
      cannon.shotIds = [];
      delete cannon.asleepUntil;
      delete cannon.lulled;
    }
  }
}
