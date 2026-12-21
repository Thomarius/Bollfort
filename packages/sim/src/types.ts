import type { CampaignState, FleetShot, Grunt, Ship } from './campaign/state.js';
import type { RaidState } from './raid.js';
import type { Ruleset, SpecialKind, TerrainConfig, TowerVariant } from '@bollfort/config';

export const Terrain = { Water: 0, Land: 1 } as const;
export type TerrainKind = (typeof Terrain)[keyof typeof Terrain];

/**
 * What stands on a tile. `Stone` is a Fortified Tower's footprint (docs/SPECIAL_TOWERS.md §2.11, a
 * trial): wall in every way that is not damage, so whatever asks whether a tile holds wall
 * asks `isWallLike`, and only what clears walls asks for `Wall` alone.
 */
export const Structure = { Empty: 0, Wall: 1, Castle: 2, Cannon: 3, Stone: 4 } as const;
export type StructureKind = (typeof Structure)[keyof typeof Structure];

/** Whether a tile's structure is wall for the flood, the sweep and the choice of targets. */
export function isWallLike(structure: number): boolean {
  return structure === Structure.Wall || structure === Structure.Stone;
}

/** An ordinary gun, or one of the special towers (docs/SPECIAL_TOWERS.md). */
export type CannonKind = 'cannon' | SpecialKind;

/**
 * What struck a campaign's ship or grunt, on its events (docs/STEAM_ACHIEVEMENTS.md §4): a gun's
 * shot, a bolt or a beam by its kind and the shot's id, a Subwoofer's wave by the wave's id, an
 * Architect's clearing by the tower's id; a mine, or a piece walling grunts in, with id -1; a Haunted
 * Tower's ghost by the id of the shot that left it. Only the achievements read it, to count one
 * strike's targets; events are neither hashed nor sent.
 */
export interface Strike {
  kind: CannonKind | 'mine' | 'piece' | 'ghost' | 'cull';
  id: number;
}

export const PHASES = [
  'lobby',
  'castle_select',
  /** Between phases: shots land, then the next phase is announced. */
  'intermission',
  'combat',
  'build',
  'cannon_place',
  'game_over',
] as const;
export type Phase = (typeof PHASES)[number];

export interface PlayerState {
  /** 0-based. The island a player owns is `id + 1`, matching the islandId layer. */
  id: number;
  islandId: number;
  name: string;
  isBot: boolean;
  eliminated: boolean;
  eliminatedRound: number | null;
  /** Castle chosen during castle_select; the auto-built ring surrounds it. */
  startingCastleId: number | null;
  /** Castles sealed at the last resolution — drives the cannon reward. */
  enclosedCastles: number;
  /** Cannons still to be placed this cannon_place phase. */
  cannonsToPlace: number;
  /** Position in this round's queue. */
  pieceIndex: number;
  /**
   * The team this player is on. Every match is a team match: free-for-all is teams of
   * one, so a rule written for teams is the free-for-all rule too.
   */
  team: number;
  /**
   * The round this player's piece schedule is at, which is not always the match's.
   *
   * A continue rewinds it to zero, so the next round deals the small pieces a player
   * starting again needs to close a ring. For anyone who has never continued it tracks
   * `round` exactly.
   */
  pieceRound: number;
  /** Whether this player has placed their one piece of the build phase's overtime. */
  overtimeSpent: boolean;
  /** Points banked at resolutions. Only a sealed round adds to it. */
  score: number;
  /**
   * Opponents' wall tiles this player destroyed since the last resolution — not yet
   * points, because failing to seal forfeits them.
   */
  wallsDestroyed: number;
  /** The special tower this player brings to the match, at its cost, or null; fixed at its start. */
  special: TowerVariant | null;
  /** Towers bought in this cannon phase, against `specials.perRound`; zeroed as combat begins. */
  specialsBought: number;
  /**
   * Whether this player's coming or current cannon phase is an opening placement — the
   * match's first, or the one after a continue — in which no tower may be bought. Set as
   * a castle is owed, cleared as the cannon phase ends, since the castle chosen during it
   * no longer tells the two apart.
   */
  openingPlacement: boolean;
  /**
   * The tile of this player's last shot fired by a click, which aims their Drone Towers
   * (docs/SPECIAL_TOWERS.md §2.10): kept from phase to phase and through a continue. Noted only
   * for a player who brings the tower, so no other match's state, or its hash, is changed.
   */
  droneAnchor?: number;
}

/**
 * What a team holds in common: its lives. Score is not here — each member keeps their
 * own, and the team's is their sum (`teamScore`).
 */
export interface TeamState {
  id: number;
  /**
   * Lives left in the pool: the sum of every member's continues at the start. A member
   * who fails to seal spends one; failing with none left puts that member out, or the whole
   * team under `elimination.teamOutTogether`.
   */
  continuesRemaining: number;
  /** The pool as it started, so a continue can count how many the team has spent. */
  continuesAtStart: number;
}

export interface Castle {
  id: number;
  islandId: number;
  /** Top-left corner. */
  x: number;
  y: number;
  w: number;
  h: number;
  enclosed: boolean;
}

export interface Cannon {
  id: number;
  /** Owning player id. */
  owner: number;
  kind: CannonKind;
  /** Cannon placements it cost: 1 for an ordinary cannon, a tower's 2 or 3 (its variant). */
  cost: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** False when the cannon sits outside an enclosed region: it survives but cannot fire. */
  active: boolean;
  /**
   * Its shots in flight, oldest first. A gun is ready while it has a barrel free
   * (`isLoaded`): one for every gun but a Rapid Cannon, which has one per cannon it cost.
   */
  shotIds: number[];
  /**
   * Asleep, put to sleep by a Lullaby Tower, until this tick: it fires nothing before. Absent
   * while awake, and every gun's taken away as the combat phase ends.
   */
  asleepUntil?: number;
  /** Lullabies it has taken towards its sleep, short of its threshold; absent at none. */
  lulled?: number;
  /**
   * Its barrels where its variant sets them (a Fortified Tower's `barrels`, a trial lever); absent
   * otherwise, `barrelsOf` then going by kind. Read from the ruleset as it is placed, so not hashed.
   */
  barrels?: number;
}

/**
 * One lane of a wave: a ray in doubled coordinates, where every tile's centre is an even integer
 * (`walkRay`) — from (ax, ay) through (ax + dx, ay + dy) and on to the map's edge.
 */
export interface WaveLane {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  /** Whether it has cleared its wall or left the map; a wave is gone once all its lanes are. */
  done: boolean;
}

/**
 * A Subwoofer's wave in flight (docs/SPECIAL_TOWERS.md §2.9): its lanes travel from the tower
 * `waveTilesPerSecond` from `launchTick`, each clearing the first wall it may that it reaches.
 */
export interface Wave {
  /** The shot that sent it: the tower's reload, which lands nothing. */
  id: number;
  cannonId: number;
  owner: number;
  cost: number;
  lanes: WaveLane[];
  launchTick: number;
  /**
   * The opponents' Fortified Towers a lane of this wave has met (§2.11), by gun id: each takes one
   * lane, and the wave's other lanes pass through it. Absent until one has, so a match without
   * them hashes and carries as it always did.
   */
  absorbed?: number[];
}

/**
 * A Ring of Fire's ring burning (docs/SPECIAL_TOWERS.md §2.12): lit round the tile clicked at
 * (`x`, `y`), where it comes nearest the tower (`start`, a place in `ringOffsets`' order), its fire
 * running round both ways `fireTilesPerSecond` from `launchTick`.
 */
export interface FireRing {
  /** The shot that lit it: the tower's reload, which lands nothing. */
  id: number;
  cannonId: number;
  owner: number;
  cost: number;
  x: number;
  y: number;
  start: number;
  /**
   * The walls drawn to burn that the fire has not reached yet, as places in the ring's order,
   * the soonest reached first.
   */
  doomed: number[];
  launchTick: number;
  /**
   * A campaign's (CAMPAIGN §10): the hits it may still deal, a ship struck once for every tile of
   * the ring its fire finds it on; there `doomed` is every place of the ring. Absent in versus play.
   */
  hitsLeft?: number;
}

/**
 * A Haunted Tower's ghost (docs/SPECIAL_TOWERS.md §2.13): a wall its shot cleared, struck again in
 * the next combat at the moment into the battle the shot landed, the tiles beside it with it.
 */
export interface Ghost {
  tile: number;
  /**
   * The tower's owner on this board, credited with the walls it clears; -1 where they are on
   * another of a battle royale's boards, and then no one is.
   */
  owner: number;
  cost: number;
  /** The round of the battle it was made in or last struck in: it strikes in the next. */
  round: number;
  /** Its strikes made, an index into its variant's `strikes`. */
  struck: number;
  /** When it strikes, in ticks into the battle (`battleMoment`). */
  delay: number;
  /**
   * A battle royale's: the owner's player in the game, whatever board they are on, so a ghost
   * carried onto a board finds them there (`buildBoard`). Absent in any other match.
   */
  ownerGame?: number;
  /**
   * A campaign's (CAMPAIGN §10): the shot that left it, naming its strike; there `delay` counts
   * down the ticks of combat until it is due. Absent in versus play.
   */
  shotId?: number;
}

/**
 * A tile frozen by a Frost Cannon: nothing may be built on it until `thawTick` of the build
 * phase after the shot landed. Until that phase opens, `thawTick` is `FREEZE_PENDING`; from then
 * on the tick it thaws, or `FROZEN_TO_END` for a freeze that lasts the whole phase.
 */
export interface Freeze {
  tile: number;
  /** The share of the build phase it lasts, from the variant that froze it. */
  share: number;
  /** Whether a whole phase's freeze lasts through the overtime, from the same variant. */
  throughOvertime: boolean;
  thawTick: number;
  /**
   * A campaign's frost ship's ice (docs/CAMPAIGN.md §7): the build phases it has left, counted down
   * as each battle opens, where a Frost Cannon's lasts the one build phase. Absent for those.
   */
  buildsLeft?: number;
}

export interface Shot {
  id: number;
  cannonId: number;
  owner: number;
  /** The kind of gun that fired it and that gun's cost, which decide its crater. */
  kind: CannonKind;
  cost: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  launchTick: number;
  impactTick: number;
  /**
   * A campaign Drone Tower's missile after a ship (CAMPAIGN §10): the ship's id, struck wherever it
   * has sailed when the missile lands, if it is still afloat. Absent for every other shot.
   */
  homing?: number;
}

export type Action =
  | { kind: 'select_castle'; player: number; castleId: number }
  | { kind: 'fire'; player: number; x: number; y: number }
  | { kind: 'place_piece'; player: number; x: number; y: number; rotation: number }
  /** `special` places the player's tower instead of an ordinary cannon. */
  | { kind: 'place_cannon'; player: number; x: number; y: number; special?: true | undefined }
  /** The cannons left this phase given up (`cannons.skipAfterMisses`, an experiment). */
  | { kind: 'skip_cannons'; player: number }
  /**
   * A battle royale's coordinator ending a held board's hold (docs/BATTLE_ROYALE.md §9.3): the
   * intermission then ends at `phaseEndTick`, its banner before it. Never a player's: a room
   * refuses it from a page, and `player` is whatever the room stamps.
   */
  | { kind: 'royale_release'; player: number; phaseEndTick: number };

export type ActionKind = Action['kind'];

/** A timestamped action, as recorded in an input log and replayed in tests. */
export interface LoggedAction {
  tick: number;
  action: Action;
}

export type MatchEvent =
  | {
      kind: 'phase_changed';
      tick: number;
      phase: Phase;
      round: number;
      phaseEndTick: number;
      pendingPhase: Phase | null;
    }
  | { kind: 'castle_selected'; tick: number; player: number; castleId: number }
  | { kind: 'shot_fired'; tick: number; shot: Shot }
  | { kind: 'shot_impact'; tick: number; shotId: number; x: number; y: number; destroyed: number[] }
  | {
      /** A Lightning Tower's strike, on the tick it fired: every tile struck in order. */
      kind: 'lightning_struck';
      tick: number;
      shotId: number;
      owner: number;
      fromX: number;
      fromY: number;
      path: { x: number; y: number }[];
      destroyed: number[];
    }
  | {
      /** A Laser Tower's beam, on the tick it fired: from the tower to where it ends. */
      kind: 'laser_fired';
      tick: number;
      shotId: number;
      owner: number;
      fromX: number;
      fromY: number;
      endX: number;
      endY: number;
      destroyed: number[];
    }
  | {
      kind: 'piece_placed';
      tick: number;
      player: number;
      pieceId: number;
      rotation: number;
      cells: number[];
    }
  | {
      /** The cannons left given up (`skip_cannons`): for the statistics, never on the board. */
      kind: 'cannons_skipped';
      tick: number;
      player: number;
      count: number;
    }
  | {
      kind: 'cannon_placed';
      tick: number;
      player: number;
      cannonId: number;
      x: number;
      y: number;
      cannonKind: CannonKind;
      cannonCost: number;
      /**
       * A Fortified Tower's: how many of its owner's wall blocks it was laid over, which the
       * board no longer shows once it stands (the achievement Rock solid).
       */
      wallsCovered?: number;
    }
  | { kind: 'round_resolved'; tick: number; round: number; results: RoundResult[] }
  | {
      /** A player failed to seal anything and spent a life rather than being knocked out. */
      kind: 'player_continued';
      tick: number;
      player: number;
      round: number;
      continuesRemaining: number;
    }
  | { kind: 'walls_swept'; tick: number; tiles: number[] }
  /** Crazy tiles' wild piece fitting nowhere, passed over (docs/MUTATORS.md §5.2). */
  | { kind: 'piece_skipped'; tick: number; player: number; pieceId: number }
  /** Ice age's ice, laid as a build phase opens (docs/MUTATORS.md §5.1). */
  | { kind: 'ice_formed'; tick: number; tiles: number[] }
  /** An Earthquake's tiles, as a build phase opens (docs/MUTATORS.md §4.2). */
  | { kind: 'walls_quaked'; tick: number; tiles: number[] }
  /** An Architect's repair as a barrage ends: the walls it rebuilt for its owner. */
  | {
      /** An Architect's repair: the walls rebuilt, and how many of the player's Architects did it. */
      kind: 'walls_repaired';
      tick: number;
      player: number;
      tiles: number[];
      towers: number;
      /** Frozen tiles the Architects thawed, every one of them in reach. */
      thawed: number[];
    }
  | {
      /** A Lullaby Tower's shot has lulled a gun: its lullabies now, of the threshold it sleeps at. */
      kind: 'gun_lulled';
      tick: number;
      shotId: number;
      owner: number;
      cannonId: number;
      lulled: number;
      threshold: number;
    }
  | {
      /** A Lullaby Tower's shot has put a gun to sleep, until a tick, for this long. */
      kind: 'gun_slept';
      tick: number;
      shotId: number;
      owner: number;
      cannonId: number;
      until: number;
      ms: number;
    }
  | {
      /** A Subwoofer has sent a wave. */
      kind: 'wave_sent';
      tick: number;
      wave: Wave;
    }
  | {
      /** A wave's lane has ended: on the wall it cleared (`destroyed`), or past the map's edge. */
      kind: 'wave_ended';
      tick: number;
      waveId: number;
      owner: number;
      lane: number;
      /** Where its front stopped: the wall's tile, or the point where it left the map. */
      x: number;
      y: number;
      destroyed: number | null;
    }
  | {
      /** A Ring of Fire has been lit, the walls it will burn drawn. */
      kind: 'ring_lit';
      tick: number;
      ring: FireRing;
    }
  | {
      /** A ring's fire has reached a wall drawn for it: burnt, or gone or a Fortified Tower's. */
      kind: 'ring_burnt';
      tick: number;
      ringId: number;
      owner: number;
      tile: number;
      destroyed: boolean;
    }
  | {
      /** A Haunted Tower's shot has cleared a wall: a ghost on its tile, for the next battle. */
      kind: 'ghost_haunted';
      tick: number;
      ghost: Ghost;
    }
  | {
      /** A ghost has struck: the tiles it struck, its own first, and the walls that fell. */
      kind: 'ghost_struck';
      tick: number;
      ghost: Ghost;
      tiles: number[];
      destroyed: number[];
    }
  | {
      /** A Frost Cannon's shot has landed: the tile it froze for the next build phase. */
      kind: 'tile_frozen';
      tick: number;
      shotId: number;
      owner: number;
      tile: number;
    }
  | { kind: 'player_eliminated'; tick: number; player: number; round: number }
  | {
      /** A campaign's ship has come in at the map's edge (docs/CAMPAIGN.md §5.2). */
      kind: 'ship_arrived';
      tick: number;
      ship: Ship;
    }
  | {
      /** A ship that stood at the coast has gone, to come again from the edge (§5.3). */
      kind: 'ship_recycled';
      tick: number;
      shipId: number;
    }
  | {
      /** A ship has fired at the walls (§5.4). */
      kind: 'fleet_fired';
      tick: number;
      shot: FleetShot;
    }
  | {
      /** A ship's shot has landed: the wall it cleared, if any. */
      kind: 'fleet_landed';
      tick: number;
      shotId: number;
      shipId: number;
      x: number;
      y: number;
      destroyed: number | null;
      /** Lost on the wall by Sturdy masonry (CAMPAIGN §10.2). */
      warded?: true;
    }
  | {
      /** A player's shot has hit a ship: its hits now, and whether that sank it (§5.6). */
      kind: 'ship_hit';
      tick: number;
      shipId: number;
      player: number;
      hits: number;
      sunk: boolean;
      by: Strike;
    }
  | {
      /** A grunt has come ashore, or been brought beside another (§6.2). */
      kind: 'grunt_landed';
      tick: number;
      grunt: Grunt;
      /** The transport that put it ashore, or null for one brought beside another. */
      from: number | null;
    }
  | {
      /** A grunt is gone, shot where it stood or walled in; the player's points for it. */
      kind: 'grunt_killed';
      tick: number;
      gruntId: number;
      x: number;
      y: number;
      player: number;
      points: number;
      /** `culled` by the Sharpshooter (CAMPAIGN §10.2), nobody's: its player -1. */
      how: 'shot' | 'walled' | 'culled';
      by: Strike;
    }
  | {
      /** A player's shell has come to lie in the sea as a mine (Sea mines, CAMPAIGN §10.1). */
      kind: 'mine_laid';
      tick: number;
      x: number;
      y: number;
      player: number;
    }
  | {
      /** A ship has come within a mine's reach and taken its hit; the hit's own event follows. */
      kind: 'mine_struck';
      tick: number;
      shipId: number;
      x: number;
      y: number;
      player: number;
    }
  | {
      /** A grunt has smashed the wall it faced (§6.4). */
      kind: 'wall_smashed';
      tick: number;
      gruntId: number;
      tile: number;
    }
  | {
      /**
       * A grunt has taken a castle nobody held (§6.5): gone from the map, its ground plain land,
       * a main castle among them lost to its player for the rest of the level.
       */
      kind: 'castle_taken';
      tick: number;
      gruntId: number;
      castle: Castle;
    }
  | {
      /** A ship has sunk, where it was on the tick, in 1/256 of a tile; its sinker's points. */
      kind: 'ship_sunk';
      tick: number;
      ship: Ship;
      x: number;
      y: number;
      player: number;
      points: number;
      by: Strike;
    }
  | {
      kind: 'game_over';
      tick: number;
      winners: number[];
      draw: boolean;
      endedBy: MatchEnd;
    };

/**
 * How a match ended: by one player outlasting the rest, or by reaching the round cap
 * with several still in, when the highest score among them wins. A campaign level ends
 * cleared, every player still in it the winners, or lost (docs/CAMPAIGN.md §8.3, §9).
 */
export type MatchEnd = 'elimination' | 'round_cap' | 'level_cleared' | 'level_lost' | 'all_out';

export interface RoundResult {
  player: number;
  enclosedCastles: number;
  cannonsAwarded: number;
  eliminated: boolean;
  /** Banked this resolution, so nobody downstream has to recompute the formula. */
  territoryPoints: number;
  /** For the guns firing at the resolution, the ones just earned not yet among them. */
  gunPoints: number;
  damagePoints: number;
}

export interface MatchState {
  seed: number;
  ruleset: Ruleset;
  terrainConfig: TerrainConfig;

  width: number;
  height: number;

  tick: number;
  round: number;
  phase: Phase;
  phaseEndTick: number;
  /** During an intermission, the phase that begins once it ends. */
  pendingPhase: Phase | null;
  /**
   * The build phase's overtime: its clock has run out, and each player may still place
   * the piece they hold. `phaseEndTick` is then the end of the overtime.
   */
  overtime: boolean;

  players: PlayerState[];
  /** Indexed by team id. */
  teams: TeamState[];
  /**
   * Each team's name, by team id, where the table names them — a tournament's teams — or
   * null for the letters. Shown, never played: no rule reads it and the hash leaves it out.
   */
  teamNames: string[] | null;

  /** Static after generation. */
  terrain: Uint8Array;
  islandId: Uint8Array;
  /** Dynamic. */
  structure: Uint8Array;
  owner: Uint8Array;
  /** Recomputed each resolution: owning player + 1 for enclosed regions, else 0. */
  territory: Uint8Array;

  castles: Castle[];
  cannons: Cannon[];
  shots: Shot[];
  /**
   * Wall tiles shots have cleared since the last barrage ended, in the order they fell,
   * for the Architects' repair; emptied once it has run. Every island's, whoever owns an
   * Architect, so the repair needs no record kept in advance.
   */
  lostWalls: number[];
  /**
   * Tiles a Frost Cannon has hit since the last build phase, frozen against building in the
   * next (docs/SPECIAL_TOWERS.md §2.7); emptied as that phase ends. Empty in a classic match,
   * and then not hashed, so its fingerprint is as it always was.
   */
  frozen: Freeze[];
  /**
   * The Subwoofers' waves still travelling (docs/SPECIAL_TOWERS.md §2.9); the intermission
   * waits for them as for shots. Empty in a match without them, and then not hashed.
   */
  waves: Wave[];
  /**
   * The Rings of Fire still burning (docs/SPECIAL_TOWERS.md §2.12); the intermission waits for
   * them as for shots. Empty in a match without them, and then not hashed.
   */
  fireRings: FireRing[];
  /**
   * The Haunted Towers' ghosts waiting to strike (docs/SPECIAL_TOWERS.md §2.13), each on its
   * tile's island. Empty in a match without them, and then not hashed.
   */
  ghosts: Ghost[];
  /** A campaign level's fleet and counters (docs/CAMPAIGN.md); null in versus play. */
  campaign: CampaignState | null;
  /** The Grunts mutator's landings and grunts (docs/MUTATORS.md §6); null without it. */
  raid: RaidState | null;
  /**
   * The round whose hazards — Earthquake, Ice age, the Grunts' transports (docs/MUTATORS.md §4.2,
   * §5.1, §6.1) — have been dealt, in the intermission before its build phase once the last shot
   * is down; 0 before any. Hashed only under a hazard, so every other match hashes as it did.
   */
  hazardsRound: number;
  /**
   * A battle royale's own board held after its resolution (`ruleset.royaleHold`,
   * docs/BATTLE_ROYALE.md §9.3): its intermission does not end, nor its banner begin, until the
   * coordinator's `royale_release`. Hashed only while true, so every other match hashes as it did.
   */
  royaleHeld: boolean;

  nextCannonId: number;
  nextShotId: number;

  /**
   * Empty until the match ends, and empty after a draw. More than one is a shared win
   * on points at the cap, which is not a draw: those players did win.
   */
  winners: number[];
  draw: boolean;
  endedBy: MatchEnd | null;

  /** Drained by the server each tick and broadcast; never part of the state hash. */
  events: MatchEvent[];
}
