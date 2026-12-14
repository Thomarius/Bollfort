import { campaignRuleset, newCarry } from '@bollfort/campaign';
import {
  COUNTED_KINDS,
  SPECIAL_KINDS,
  UPGRADE_KINDS,
  defaultAchievements,
  defaultConfigBundle,
  defaultRuleset,
  type AchievementsConfig,
  type CampaignDifficulty,
  type SpecialKind,
  type UpgradeKind,
} from '@bollfort/config';
import {
  Structure,
  applyEnclosure,
  stateFromAscii,
  type MatchEvent,
  type MatchState,
  type Phase,
  type Ship,
  type Shot,
  type Strike,
} from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import {
  AchievementWatcher,
  CAMPAIGN_ONLY,
  VERSUS_ONLY,
  statAchievements,
  towersBoughtCount,
  tournamentAchievements,
  upgradesTakenCount,
} from './achievements.js';

/** Two islands, each a castle in a sealed ring: player 0's on the left, player 1's on the right. */
const RINGS = `
  .................
  .#####...#####...
  .#,,,#...#,,,#...
  .#,@,#...#,@,#...
  .#,,,#...#,,,#...
  .#####...#####...
  .................
`;
const RING_ISLANDS = `
  .................
  .........22222...
  .........22222...
  .........22222...
  .........22222...
  .........22222...
  .................
`;

/** Three islands in a row, for what needs only whose tile is whose. */
const THREE = '1111.2222.3333';

function rings(): MatchState {
  const state = stateFromAscii(RINGS, defaultRuleset, RING_ISLANDS);
  applyEnclosure(state);
  return state;
}

const at = (state: MatchState, x: number, y: number): number => y * state.width + x;

function phase(name: Phase, phaseEndTick = 1000): MatchEvent {
  return {
    kind: 'phase_changed',
    tick: 0,
    phase: name,
    round: 1,
    phaseEndTick,
    pendingPhase: null,
  };
}

let nextShot = 1;
function shot(owner: number, kind: Shot['kind'] = 'cannon', cannonId = 0): Shot {
  return {
    id: nextShot++,
    cannonId,
    owner,
    kind,
    cost: 3,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    launchTick: 0,
    impactTick: 10,
  };
}

/** A shot fired and landed, clearing these tiles from the board as it does. */
function hit(
  watcher: AchievementWatcher,
  state: MatchState,
  fired: Shot,
  destroyed: number[],
): void {
  watcher.observe(state, [{ kind: 'shot_fired', tick: 0, shot: fired }]);
  for (const tile of destroyed) state.structure[tile] = Structure.Empty;
  watcher.observe(state, [
    { kind: 'shot_impact', tick: 10, shotId: fired.id, x: 0, y: 0, destroyed },
  ]);
}

function resolved(player: number, enclosedCastles: number): MatchEvent {
  return {
    kind: 'round_resolved',
    tick: 0,
    round: 1,
    results: [
      {
        player,
        enclosedCastles,
        cannonsAwarded: 0,
        eliminated: false,
        territoryPoints: 0,
        gunPoints: 0,
        damagePoints: 0,
      },
    ],
  };
}

function gameOver(
  state: MatchState,
  winners: number[],
  endedBy: 'round_cap' | 'elimination' = 'round_cap',
): MatchEvent {
  state.winners = winners;
  state.draw = false;
  state.endedBy = endedBy;
  return { kind: 'game_over', tick: 0, winners, draw: false, endedBy };
}

const config = (changes: Partial<AchievementsConfig>): AchievementsConfig => ({
  ...defaultAchievements,
  ...changes,
});

describe('a castle broken open', () => {
  it('is the seat’s when its own shot opens a rival’s sealed castle', () => {
    const state = rings();
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0), [at(state, 11, 1)]);
    expect(watcher.drain()).toEqual(['FIRST_BREACH']);
  });

  it('is not earned by a shot at a castle already open', () => {
    const state = rings();
    state.structure[at(state, 11, 5)] = Structure.Empty;
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0), [at(state, 11, 1)]);
    expect(watcher.unlocked).toEqual([]);
  });
  it('is Look, no hands as well when a Drone Tower’s missile does it, and only then', () => {
    const byDrone = rings();
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    watcher.observe(byDrone, [phase('combat')]);
    hit(watcher, byDrone, shot(0, 'drone'), [at(byDrone, 11, 1)]);
    expect(watcher.drain()).toEqual(['FIRST_BREACH', 'HANDS_FREE']);

    // A click's shot breaching is Knock knock alone.
    const byClick = rings();
    const clicked = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    clicked.observe(byClick, [phase('combat')]);
    hit(clicked, byClick, shot(0), [at(byClick, 11, 1)]);
    expect(clicked.drain()).toEqual(['FIRST_BREACH']);

    // A missile into a castle already open opens nothing.
    const open = rings();
    open.structure[at(open, 11, 5)] = Structure.Empty;
    const late = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    late.observe(open, [phase('combat')]);
    hit(late, open, shot(0, 'drone'), [at(open, 11, 1)]);
    expect(late.unlocked).toEqual([]);
  });

  it('is Boo! as well when a Haunted Tower’s ghost does it', () => {
    const state = rings();
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    watcher.observe(state, [phase('combat')]);
    const tile = at(state, 11, 1);
    state.structure[tile] = Structure.Empty;
    const ghost = { tile, owner: 0, cost: 2, round: 1, delay: 1, struck: 0 };
    watcher.observe(state, [
      { kind: 'ghost_struck', tick: 10, ghost, tiles: [tile], destroyed: [tile] },
    ]);
    expect(watcher.drain()).toEqual(['FIRST_BREACH', 'BOO']);
    // Its walls count as the seat's, as a shot's.
    expect(watcher.stats.walls_destroyed).toBe(1);
  });
});

describe('the seat’s resolution', () => {
  it('counts its ground, its castles, and a pocket', () => {
    const state = stateFromAscii(
      `
        ...........
        .#########.
        .#,,,#,,,#.
        .#,@,#,,,#.
        .#,,,#,,,#.
        .#########.
        ...........
      `,
      defaultRuleset,
    );
    applyEnclosure(state);
    const watcher = new AchievementWatcher(
      config({ LAND_GRAB: { tiles: 18 }, EMPIRE: { tiles: 19 } }),
      {
        seat: 0,
        levels: [null],
      },
    );
    watcher.observe(state, [resolved(0, 1)]);
    expect(watcher.unlocked).toEqual(['POCKET', 'FULL_ESTATE', 'LAND_GRAB']);
    expect(watcher.stats.castles_sealed).toBe(1);
  });

  it('holds the whole estate only with every castle of its island sealed', () => {
    const state = stateFromAscii(
      `
        ..............
        .#####...,,,,.
        .#,,,#...,,@,.
        .#,@,#...,,,,.
        .#,,,#........
        .#####........
        ..............
      `,
      defaultRuleset,
    );
    applyEnclosure(state);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    watcher.observe(state, [resolved(0, 1)]);
    expect(watcher.unlocked).not.toContain('FULL_ESTATE');
  });
});

describe('the overtime', () => {
  it('saves the round when its piece seals the seat’s first castle after the clock', () => {
    const state = rings();
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    state.players[0]!.enclosedCastles = 0;
    watcher.observe(state, [phase('build', 100)]);
    state.players[0]!.enclosedCastles = 1;
    watcher.observe(state, [
      { kind: 'piece_placed', tick: 101, player: 0, pieceId: 0, rotation: 0, cells: [] },
    ]);
    expect(watcher.unlocked).toEqual(['JUST_IN_TIME']);
  });

  it('does not count a piece laid while the clock ran', () => {
    const state = rings();
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5] });
    state.players[0]!.enclosedCastles = 0;
    watcher.observe(state, [phase('build', 100)]);
    state.players[0]!.enclosedCastles = 1;
    watcher.observe(state, [
      { kind: 'piece_placed', tick: 99, player: 0, pieceId: 0, rotation: 0, cells: [] },
    ]);
    expect(watcher.unlocked).toEqual([]);
  });
});

describe('a rival’s life', () => {
  const continued = (player: number): MatchEvent => ({
    kind: 'player_continued',
    tick: 0,
    player,
    round: 1,
    continuesRemaining: 1,
  });

  it('goes out by the seat’s hand when it took more of their wall than anyone', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0), [5, 6]);
    hit(watcher, state, shot(2), [7]);
    watcher.observe(state, [phase('build')]);
    watcher.observe(state, [continued(1)]);
    expect(watcher.unlocked).toEqual(['LIGHTS_OUT']);
    expect(watcher.stats.walls_destroyed).toBe(2);
  });

  it('is not the seat’s when another took as much', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0), [5]);
    hit(watcher, state, shot(2), [6]);
    watcher.observe(state, [phase('build')]);
    watcher.observe(state, [continued(1)]);
    expect(watcher.unlocked).toEqual([]);
  });

  it('is lost with a tile the seat froze in the barrage before the build phase', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    const frozen: MatchEvent = { kind: 'tile_frozen', tick: 0, shotId: 0, owner: 0, tile: 6 };
    watcher.observe(state, [phase('combat'), frozen, phase('build')]);
    watcher.observe(state, [continued(2)]);
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, [continued(1)]);
    expect(watcher.unlocked).toEqual(['COLD_SHOULDER']);
  });

  it('is not the frost’s from a barrage before that', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    const frozen: MatchEvent = { kind: 'tile_frozen', tick: 0, shotId: 0, owner: 0, tile: 6 };
    watcher.observe(state, [
      phase('combat'),
      frozen,
      phase('build'),
      phase('combat'),
      phase('build'),
    ]);
    watcher.observe(state, [continued(1)]);
    expect(watcher.unlocked).toEqual([]);
  });
});

describe('a barrage', () => {
  it('counts every wall the seat’s shots clear until the build phase, late landings too', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(config({ BIG_BARRAGE: { walls: 3 } }), {
      seat: 0,
      levels: [null, 5, 5],
    });
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0), [5, 6]);
    watcher.observe(state, [phase('intermission')]);
    expect(watcher.unlocked).toEqual([]);
    hit(watcher, state, shot(0), [10]);
    expect(watcher.unlocked).toEqual(['BIG_BARRAGE']);
  });

  it('starts afresh with every combat phase', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(config({ BIG_BARRAGE: { walls: 3 } }), {
      seat: 0,
      levels: [null, 5, 5],
    });
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0), [5, 6]);
    watcher.observe(state, [phase('build'), phase('combat')]);
    hit(watcher, state, shot(0), [10]);
    expect(watcher.unlocked).toEqual([]);
  });
});

describe('the special towers', () => {
  const seat = { seat: 0, levels: [null, 5, 5] };

  it('count one shot’s walls for the Berthas, a strike’s and a beam’s', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(
      config({ BIG_BANG: { walls: 2, hits: 4 }, HEAVYWEIGHT: { walls: 3, ships: 2 } }),
      seat,
    );
    watcher.observe(state, [phase('combat')]);
    hit(watcher, state, shot(0, 'bertha'), [5]);
    hit(watcher, state, shot(0, 'biggest'), [10, 11]);
    expect(watcher.unlocked).toEqual([]);
    hit(watcher, state, shot(0, 'bertha'), [6, 7]);
    hit(watcher, state, shot(0, 'biggest'), [12, 13, 8]);
    watcher.observe(state, [
      {
        kind: 'lightning_struck',
        tick: 0,
        shotId: 0,
        owner: 0,
        fromX: 0,
        fromY: 0,
        path: [],
        destroyed: [5, 6, 7],
      },
      {
        kind: 'laser_fired',
        tick: 0,
        shotId: 0,
        owner: 0,
        fromX: 0,
        fromY: 0,
        endX: 0,
        endY: 0,
        destroyed: [10, 11],
      },
    ]);
    expect(watcher.unlocked).toEqual(['BIG_BANG', 'HEAVYWEIGHT', 'CHAIN_REACTION']);
  });

  it('count a wave’s lanes and a lullaby’s sleepers by the one shot', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, seat);
    const lane = (waveId: number, destroyed: number | null): MatchEvent => ({
      kind: 'wave_ended',
      tick: 0,
      waveId,
      owner: 0,
      lane: 0,
      x: 0,
      y: 0,
      destroyed,
    });
    const slept = (shotId: number): MatchEvent => ({
      kind: 'gun_slept',
      tick: 0,
      shotId,
      owner: 0,
      cannonId: 0,
      until: 0,
      ms: 3000,
    });
    watcher.observe(state, [lane(1, 5), lane(1, null), lane(2, 6), lane(1, 7)]);
    watcher.observe(state, [slept(1), slept(1), slept(2)]);
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, [lane(1, 8), slept(1)]);
    expect(watcher.unlocked).toEqual(['BASS_DROP', 'SWEET_DREAMS']);
  });

  it('count a Ring of Fire’s walls burnt by the one ring', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, seat);
    const burnt = (ringId: number, tile: number, destroyed = true): MatchEvent => ({
      kind: 'ring_burnt',
      tick: 0,
      ringId,
      owner: 0,
      tile,
      destroyed,
    });
    // A Fortified Tower's stone, hit for nothing, burns no wall.
    watcher.observe(state, [burnt(1, 5), burnt(1, 6), burnt(2, 7), burnt(1, 8, false)]);
    watcher.observe(state, [burnt(1, 9)]);
    expect(watcher.unlocked).toEqual([]);
    expect(watcher.stats.walls_destroyed).toBe(4);
    watcher.observe(state, [burnt(1, 10)]);
    expect(watcher.unlocked).toEqual(['UP_IN_FLAMES']);
  });

  it('mark each kind bought, once, and a win with three bought', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, seat);
    const bought = (cannonKind: Shot['kind']): MatchEvent => ({
      kind: 'cannon_placed',
      tick: 0,
      player: 0,
      cannonId: 0,
      x: 0,
      y: 0,
      cannonKind,
      cannonCost: 2,
    });
    watcher.observe(state, [bought('cannon'), bought('laser'), bought('laser'), bought('frost')]);
    watcher.observe(state, [gameOver(state, [0])]);
    expect(watcher.unlocked).toContain('SPECIAL_DELIVERY');
    expect(watcher.unlocked).toContain('TOWERING_VICTORY');
    expect(towersBoughtCount(watcher.stats.towers_bought)).toBe(2);
  });

  it('zone three Architects whose reaches share no tile', () => {
    const architects = (gap: string): MatchState =>
      stateFromAscii(`AA${gap}AA${gap}AA\nAA${gap}AA${gap}AA`);
    const placed: MatchEvent = {
      kind: 'cannon_placed',
      tick: 0,
      player: 0,
      cannonId: 2,
      x: 0,
      y: 0,
      cannonKind: 'architect',
      cannonCost: 3,
    };
    const near = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    near.observe(architects(',,'), [placed]);
    expect(near.unlocked).not.toContain('ARCHITECT_ZONING');
    const apart = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    apart.observe(architects(',,,,,,'), [placed]);
    expect(apart.unlocked).toContain('ARCHITECT_ZONING');
  });

  it('are Rock solid with three Fortified Towers standing, each laid over two walls', () => {
    // Three Fortified Towers of the seat's, guns 0, 1 and 2.
    const towers = (): MatchState => stateFromAscii('kk.kk.kk\nkk.kk.kk');
    const placed = (cannonId: number, wallsCovered: number): MatchEvent => ({
      kind: 'cannon_placed',
      tick: 0,
      player: 0,
      cannonId,
      x: 0,
      y: 0,
      cannonKind: 'fortified',
      cannonCost: 2,
      wallsCovered,
    });
    const solid = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    solid.observe(towers(), [placed(0, 2), placed(1, 4)]);
    expect(solid.unlocked).not.toContain('ROCK_SOLID');
    solid.observe(towers(), [placed(2, 3)]);
    expect(solid.unlocked).toContain('ROCK_SOLID');
    // One laid over a single wall block does not count.
    const thin = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    thin.observe(towers(), [placed(0, 2), placed(1, 1), placed(2, 2)]);
    expect(thin.unlocked).not.toContain('ROCK_SOLID');
    // Nor one no longer standing, its island wiped by a continue.
    const wiped = towers();
    const gone = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    gone.observe(wiped, [placed(0, 2), placed(1, 2)]);
    wiped.cannons = wiped.cannons.filter((c) => c.id !== 0);
    gone.observe(wiped, [placed(2, 2)]);
    expect(gone.unlocked).not.toContain('ROCK_SOLID');
  });
});

describe('a teammate', () => {
  it('sealed with the seat’s block in their wall is Good neighbour', () => {
    const state = rings();
    state.players[1]!.team = 0;
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, null] });
    const laid = (cell: number): MatchEvent => ({
      kind: 'piece_placed',
      tick: 0,
      player: 0,
      pieceId: 0,
      rotation: 0,
      cells: [cell],
    });
    watcher.observe(state, [laid(at(state, 9, 1)), resolved(1, 1)]);
    expect(watcher.unlocked).toEqual(['GOOD_NEIGHBOUR']);
  });

  it('is not helped by a block that borders none of their sealed ground', () => {
    const state = rings();
    state.players[1]!.team = 0;
    state.structure[at(state, 14, 6)] = Structure.Wall;
    state.islandId[at(state, 14, 6)] = 2;
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, null] });
    watcher.observe(state, [
      {
        kind: 'piece_placed',
        tick: 0,
        player: 0,
        pieceId: 0,
        rotation: 0,
        cells: [at(state, 14, 6)],
      },
      resolved(1, 1),
    ]);
    expect(watcher.unlocked).toEqual([]);
  });
});

describe('the match’s end', () => {
  it('is a win at the levels the opponents were', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 8] });
    watcher.observe(state, [gameOver(state, [0], 'elimination')]);
    expect(watcher.unlocked).toEqual([
      'FIRST_MATCH',
      'UNTOUCHABLE',
      'FIRST_WIN',
      'SEASONED',
      'SOLE_SURVIVOR',
    ]);
  });

  it('passes every floor against people, and is among friends with one at the table', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, {
      seat: 0,
      levels: [null, null, 9],
    });
    watcher.observe(state, [gameOver(state, [0])]);
    expect(watcher.unlocked).toContain('WARLORD');
    expect(watcher.unlocked).toContain('AMONG_FRIENDS');
  });

  it('is a team’s win for every member, and no win when shared with another team', () => {
    const state = stateFromAscii(THREE);
    state.players[1]!.team = 0;
    const team = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    team.observe(state, [gameOver(state, [1])]);
    expect(team.unlocked).toContain('IN_GOOD_COMPANY');
    const shared = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    shared.observe(state, [gameOver(state, [0, 2])]);
    expect(shared.unlocked).not.toContain('FIRST_WIN');
  });

  it('is not untouchable after a life spent, nor after a bot played the seat', () => {
    const state = stateFromAscii(THREE);
    const spent = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    spent.observe(state, [
      { kind: 'player_continued', tick: 0, player: 0, round: 1, continuesRemaining: 1 },
    ]);
    spent.observe(state, [gameOver(state, [1])]);
    expect(spent.unlocked).toEqual(['FIRST_MATCH']);
    const away = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    away.observe(state, [], false);
    away.observe(state, [gameOver(state, [1])]);
    expect(away.unlocked).toEqual(['FIRST_MATCH']);
  });

  it('counts nothing for a person not seated at the end, nor what was held', () => {
    const state = stateFromAscii(THREE);
    const gone = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    gone.observe(state, [gameOver(state, [0])], false);
    expect(gone.unlocked).toEqual([]);
    const held = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] }, [
      'FIRST_MATCH',
      'FIRST_WIN',
    ]);
    held.observe(state, [gameOver(state, [0])]);
    expect(held.drain()).toEqual(['UNTOUCHABLE', 'SEASONED']);
    expect(held.drain()).toEqual([]);
  });

  it('credits nothing a bot did in the seat’s place', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(config({ BIG_BARRAGE: { walls: 1 } }), {
      seat: 0,
      levels: [null, 5, 5],
    });
    watcher.observe(state, [phase('combat')]);
    const fired = shot(0);
    watcher.observe(state, [{ kind: 'shot_fired', tick: 0, shot: fired }], false);
    watcher.observe(
      state,
      [{ kind: 'shot_impact', tick: 10, shotId: fired.id, x: 0, y: 0, destroyed: [5] }],
      false,
    );
    expect(watcher.unlocked).toEqual([]);
    expect(watcher.stats.walls_destroyed).toBe(0);
  });
});

describe('across matches', () => {
  it('asks Tower of Babel for the twelve towers played, never the retired Rapid Cannon', () => {
    const bit = (kind: SpecialKind): number => 1 << SPECIAL_KINDS.indexOf(kind);
    const ten = COUNTED_KINDS.reduce((mask, kind) => mask | bit(kind), 0);
    expect(COUNTED_KINDS).toHaveLength(12);
    expect(COUNTED_KINDS).toContain('fortified');
    expect(COUNTED_KINDS).toContain('firering');
    expect(COUNTED_KINDS).toContain('haunted');
    expect(COUNTED_KINDS).not.toContain('rapid');
    const totals = {
      castles_sealed: 0,
      walls_destroyed: 0,
      ships_sunk: 0,
      upgrades_taken: 0,
      players_outlasted: 0,
    };
    expect(statAchievements(defaultAchievements, { ...totals, towers_bought: ten })).toEqual([
      'ALL_TOWERS',
    ]);
    // Eleven played and the Rapid Cannon, bought before it was retired, are not the twelve.
    const nine = (ten & ~bit('fortified')) | bit('rapid');
    expect(towersBoughtCount(nine)).toBe(11);
    expect(statAchievements(defaultAchievements, { ...totals, towers_bought: nine })).toEqual([]);
  });

  it('reads the stats’ achievements from Steam’s totals', () => {
    const all = (1 << SPECIAL_KINDS.length) - 1;
    expect(
      statAchievements(defaultAchievements, {
        castles_sealed: 199,
        walls_destroyed: 2500,
        towers_bought: all,
        ships_sunk: 0,
        upgrades_taken: 0,
        players_outlasted: 150,
      }),
    ).toEqual(['DEMOLITION_CREW', 'ALL_TOWERS', 'ROYALE_OUTLASTED']);
    expect(
      statAchievements(defaultAchievements, {
        castles_sealed: 200,
        walls_destroyed: 0,
        // One played tower short.
        towers_bought: all & ~(1 << SPECIAL_KINDS.indexOf('drone')),
        ships_sunk: 0,
        upgrades_taken: 0,
        players_outlasted: 149,
      }),
    ).toEqual(['SEAL_OF_APPROVAL']);
  });

  it('reads a tournament’s three from its result', () => {
    expect(tournamentAchievements({ champion: false, matches: 6, won: 3 })).toEqual([
      'SEASON_TICKET',
    ]);
    expect(tournamentAchievements({ champion: true, matches: 6, won: 5 })).toEqual([
      'SEASON_TICKET',
      'CHAMPION',
    ]);
    expect(tournamentAchievements({ champion: true, matches: 6, won: 6 })).toEqual([
      'SEASON_TICKET',
      'CHAMPION',
      'INVINCIBLE',
    ]);
  });
});

/**
 * A campaign level for these players on the three-island board: only its ruleset's section is
 * read (its level, difficulty, script and each player's upgrades), never its map.
 */
function campaignLevel(
  players: number,
  options: { level?: number; difficulty?: CampaignDifficulty; upgrades?: UpgradeKind[] } = {},
): MatchState {
  const config = defaultConfigBundle.campaign;
  const difficulty = options.difficulty ?? 'normal';
  const carry = newCarry(config, difficulty, players);
  carry.upgrades[0] = options.upgrades ?? [];
  const state = stateFromAscii(players === 1 ? '1111' : players === 2 ? '1111.2222' : THREE);
  state.ruleset = campaignRuleset(config, defaultRuleset, {
    difficulty,
    level: options.level ?? 1,
    players,
    seed: 1,
    carry,
  });
  for (const p of state.players) p.team = 0;
  return state;
}

const vessel = (id: number, kind: Ship['kind'] = 'raider'): Ship => ({ id, kind }) as Ship;

/** A player's strike on a ship: its hits now, sunk or not. */
function shipHit(player: number, ship: Ship, hits: number, by: Strike, sunk = false): MatchEvent[] {
  const events: MatchEvent[] = [
    { kind: 'ship_hit', tick: 0, shipId: ship.id, player, hits, sunk, by },
  ];
  if (sunk) {
    events.push({ kind: 'ship_sunk', tick: 0, ship, x: 0, y: 0, player, points: 0, by });
  }
  return events;
}

function gruntKilled(player: number, gruntId: number, by: Strike, tick = 0): MatchEvent {
  return {
    kind: 'grunt_killed',
    tick,
    gruntId,
    x: 0,
    y: 0,
    player,
    points: 0,
    how: by.kind === 'piece' ? 'walled' : 'shot',
    by,
  };
}

function levelOver(state: MatchState, endedBy: 'level_cleared' | 'level_lost'): MatchEvent {
  state.winners = endedBy === 'level_cleared' ? state.players.map((p) => p.id) : [];
  state.draw = false;
  state.endedBy = endedBy;
  return { kind: 'game_over', tick: 0, winners: state.winners, draw: false, endedBy };
}

const CANNON: Strike = { kind: 'cannon', id: 1 };

describe('a campaign level', () => {
  const solo = { seat: 0, levels: [null] };

  it('keeps each mode’s own apart, and every achievement in one list or none', () => {
    for (const id of VERSUS_ONLY) expect(CAMPAIGN_ONLY.has(id), id).toBe(false);
    expect(CAMPAIGN_ONLY.size).toBe(13);
  });

  it('counts a level cleared, and none of versus play’s results', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(defaultAchievements, solo);
    watcher.observe(state, [phase('combat')]);
    watcher.observe(state, [levelOver(state, 'level_cleared')]);
    expect(watcher.unlocked).toEqual(['FIRST_MATCH', 'LEVEL_CLEARED']);
  });

  it('counts a level lost as finished, nothing more', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(defaultAchievements, solo);
    watcher.observe(state, [levelOver(state, 'level_lost')]);
    expect(watcher.unlocked).toEqual(['FIRST_MATCH']);
  });

  it('counts the final battle cleared as the campaign won, by its difficulty', () => {
    const won = (difficulty: CampaignDifficulty): readonly string[] => {
      const state = campaignLevel(1, { level: 5, difficulty });
      const watcher = new AchievementWatcher(defaultAchievements, solo);
      watcher.observe(state, [levelOver(state, 'level_cleared')]);
      return watcher.unlocked.filter((id) => id.startsWith('CAMPAIGN_'));
    };
    expect(won('easy')).toEqual(['CAMPAIGN_WON']);
    expect(won('normal')).toEqual(['CAMPAIGN_WON']);
    expect(won('veteran')).toEqual(['CAMPAIGN_WON', 'CAMPAIGN_VETERAN']);
    expect(won('legend')).toEqual(['CAMPAIGN_WON', 'CAMPAIGN_VETERAN', 'CAMPAIGN_LEGEND']);
  });

  it('gives All hands on deck to every person at a co-op level cleared', () => {
    const state = campaignLevel(2);
    for (const seat of [0, 1]) {
      const watcher = new AchievementWatcher(defaultAchievements, { seat, levels: [null, null] });
      watcher.observe(state, [levelOver(state, 'level_cleared')]);
      expect(watcher.unlocked).toContain('ALL_HANDS');
      expect(watcher.unlocked).toContain('AMONG_FRIENDS');
    }
  });

  it('counts the upgrades the seat brings, for Fully rigged', () => {
    const state = campaignLevel(1, { upgrades: ['seaMines', 'shotSpeed'] });
    const watcher = new AchievementWatcher(defaultAchievements, solo);
    watcher.observe(state, []);
    const bit = (kind: UpgradeKind): number => 1 << UPGRADE_KINDS.indexOf(kind);
    expect(watcher.stats.upgrades_taken).toBe(bit('seaMines') | bit('shotSpeed'));
    expect(upgradesTakenCount(watcher.stats.upgrades_taken)).toBe(2);
  });

  it('counts the ships the seat sank, and what kind they were', () => {
    const state = campaignLevel(2);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, null] });
    watcher.observe(state, [phase('combat')]);
    // A teammate's sinking is theirs.
    watcher.observe(state, shipHit(1, vessel(1, 'frostship'), 5, CANNON, true));
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, shipHit(0, vessel(2, 'frostship'), 5, CANNON, true));
    expect(watcher.unlocked).toEqual(['FROST_SUNK']);
    // A transport that put a grunt ashore is no return to sender; one that did not is.
    watcher.observe(state, [
      { kind: 'grunt_landed', tick: 0, grunt: { id: 1 } as never, from: 3 },
      // A grunt brought beside another names no ship.
      { kind: 'grunt_landed', tick: 0, grunt: { id: 2 } as never, from: null },
    ]);
    watcher.observe(state, shipHit(0, vessel(3, 'transport'), 3, CANNON, true));
    expect(watcher.unlocked).not.toContain('RETURN_TO_SENDER');
    watcher.observe(state, shipHit(0, vessel(4, 'transport'), 3, CANNON, true));
    expect(watcher.unlocked).toContain('RETURN_TO_SENDER');
    watcher.observe(state, shipHit(0, vessel(5), 2, { kind: 'mine', id: -1 }, true));
    expect(watcher.unlocked).toContain('MIND_THE_MINE');
    watcher.observe(state, shipHit(0, vessel(6), 2, { kind: 'drone', id: 9 }, true));
    expect(watcher.unlocked).toContain('HANDS_FREE');
    expect(watcher.stats.ships_sunk).toBe(5);
  });

  it('asks Up in flames and Boo! for two ships sunk by one ring, one ghost', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null] });
    watcher.observe(state, [phase('combat')]);
    // Two rings, two ghosts, a ship each: nothing.
    watcher.observe(state, shipHit(0, vessel(1), 2, { kind: 'firering', id: 1 }, true));
    watcher.observe(state, shipHit(0, vessel(2), 2, { kind: 'firering', id: 2 }, true));
    watcher.observe(state, shipHit(0, vessel(3), 2, { kind: 'ghost', id: 3 }, true));
    watcher.observe(state, shipHit(0, vessel(4), 2, { kind: 'ghost', id: 4 }, true));
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, shipHit(0, vessel(5), 2, { kind: 'firering', id: 1 }, true));
    watcher.observe(state, shipHit(0, vessel(6), 2, { kind: 'ghost', id: 4 }, true));
    expect(watcher.unlocked).toEqual(['UP_IN_FLAMES', 'BOO']);
  });

  it('asks Broadside for its ships in one combat phase', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(config({ BROADSIDE: { ships: 3 } }), solo);
    watcher.observe(state, [phase('combat')]);
    watcher.observe(state, shipHit(0, vessel(1), 2, CANNON, true));
    watcher.observe(state, shipHit(0, vessel(2), 2, CANNON, true));
    watcher.observe(state, [phase('build'), phase('combat')]);
    watcher.observe(state, shipHit(0, vessel(3), 2, CANNON, true));
    watcher.observe(state, shipHit(0, vessel(4), 2, CANNON, true));
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, shipHit(0, vessel(5), 2, CANNON, true));
    expect(watcher.unlocked).toEqual(['BROADSIDE']);
  });

  it('asks Kettled for its grunts walled in by one piece', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(config({ KETTLED: { grunts: 3 } }), solo);
    const piece: Strike = { kind: 'piece', id: -1 };
    watcher.observe(state, [gruntKilled(0, 1, piece, 5), gruntKilled(0, 2, piece, 5)]);
    watcher.observe(state, [gruntKilled(0, 3, piece, 9), gruntKilled(0, 4, piece, 9)]);
    // Shot, they are not walled in.
    watcher.observe(state, [gruntKilled(0, 5, CANNON, 9)]);
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, [gruntKilled(0, 6, piece, 9)]);
    expect(watcher.unlocked).toEqual(['KETTLED']);
  });

  it('reads the towers’ achievements at sea, one strike at a time', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(defaultAchievements, solo);
    watcher.observe(state, [phase('combat')]);
    // Two bolts of two targets each are not one of three.
    const bolt = (id: number): Strike => ({ kind: 'lightning', id });
    watcher.observe(state, [...shipHit(0, vessel(1), 1, bolt(1)), gruntKilled(0, 1, bolt(1))]);
    watcher.observe(state, [...shipHit(0, vessel(2), 1, bolt(2)), gruntKilled(0, 2, bolt(2))]);
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, [
      ...shipHit(0, vessel(3), 1, bolt(3)),
      ...shipHit(0, vessel(4), 1, bolt(3)),
      gruntKilled(0, 3, bolt(3)),
    ]);
    expect(watcher.unlocked).toEqual(['CHAIN_REACTION']);
    // A beam and a wave the same, each its own.
    const beam: Strike = { kind: 'laser', id: 4 };
    watcher.observe(state, [
      ...shipHit(0, vessel(5), 1, beam),
      ...shipHit(0, vessel(6), 1, beam),
      gruntKilled(0, 4, beam),
    ]);
    const wave: Strike = { kind: 'subwoofer', id: 1 };
    watcher.observe(state, [
      ...shipHit(0, vessel(7), 1, wave),
      ...shipHit(0, vessel(8), 1, wave),
      ...shipHit(0, vessel(9), 1, wave),
    ]);
    expect(watcher.unlocked).toEqual(['CHAIN_REACTION', 'STRAIGHT_THROUGH', 'BASS_DROP']);
  });

  it('counts the hits a Bertha deals, ships hit before included, and the ships the biggest sinks', () => {
    const state = campaignLevel(1);
    const watcher = new AchievementWatcher(defaultAchievements, solo);
    watcher.observe(state, [phase('combat')]);
    // A ship already hit once, then struck twice more by one shell: two hits, not three.
    watcher.observe(state, shipHit(0, vessel(1, 'frostship'), 1, CANNON));
    const shell: Strike = { kind: 'bertha', id: 7 };
    watcher.observe(state, shipHit(0, vessel(1, 'frostship'), 3, shell));
    watcher.observe(state, [gruntKilled(0, 1, shell)]);
    expect(watcher.unlocked).toEqual([]);
    watcher.observe(state, shipHit(0, vessel(2), 1, shell));
    expect(watcher.unlocked).toEqual(['BIG_BANG']);
    const biggest: Strike = { kind: 'biggest', id: 8 };
    watcher.observe(state, shipHit(0, vessel(3), 2, biggest, true));
    expect(watcher.unlocked).not.toContain('HEAVYWEIGHT');
    watcher.observe(state, shipHit(0, vessel(4), 2, biggest, true));
    expect(watcher.unlocked).toContain('HEAVYWEIGHT');
  });

  it('counts the campaign’s training for nothing here', () => {
    const state = campaignLevel(1);
    const level = state.ruleset.campaign!;
    state.ruleset = { ...state.ruleset, campaign: { ...level, script: {} as never } };
    const watcher = new AchievementWatcher(defaultAchievements, solo);
    watcher.observe(state, shipHit(0, vessel(1, 'frostship'), 5, CANNON, true));
    watcher.observe(state, [levelOver(state, 'level_cleared')]);
    expect(watcher.unlocked).toEqual([]);
    expect(watcher.stats.ships_sunk).toBe(0);
  });
});

describe('versus play', () => {
  it('earns none of the campaign’s', () => {
    const state = stateFromAscii(THREE);
    const watcher = new AchievementWatcher(defaultAchievements, { seat: 0, levels: [null, 5, 5] });
    watcher.observe(state, [phase('combat')]);
    watcher.observe(state, shipHit(0, vessel(1, 'frostship'), 5, CANNON, true));
    watcher.observe(state, [gameOver(state, [0])]);
    expect(watcher.unlocked.filter((id) => CAMPAIGN_ONLY.has(id))).toEqual([]);
    expect(watcher.unlocked).toContain('FIRST_WIN');
  });
});
