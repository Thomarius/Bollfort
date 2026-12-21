import { describe, expect, it } from 'vitest';
import type { CampaignLevelRules, Ruleset, TowerVariant } from '@bollfort/config';
import { campaignSpecials, variantCost, variantKind } from '@bollfort/config';

import { droneFleetTargets, launchDrones } from '../drone.js';
import { advanceFireRings } from '../fireRing.js';
import { strikeGhosts } from '../ghosts.js';
import { step } from '../match.js';
import { fire, resolveImpacts } from '../shots.js';
import { repairWalls, specialRefusal, towerPrice } from '../specials.js';
import { advanceWaves } from '../subwoofer.js';
import { campaignLevelRuleset, stateFromAscii } from '../testing.js';
import { Structure, type MatchState, type MatchEvent } from '../types.js';
import { fireFleet, landFleetShots, openFire } from './gunnery.js';
import type { CampaignState, Grunt, Ship } from './state.js';

/**
 * The special towers against a campaign's fleet (docs/CAMPAIGN.md §10, CA17): each tower's shot
 * at the ships and grunts, where versus play's finds walls.
 */

function rules(
  tower: TowerVariant | null = null,
  levers: Record<string, Record<string, number>> = {},
): Ruleset {
  const ruleset = campaignLevelRuleset();
  const campaign = ruleset.campaign as CampaignLevelRules;
  return {
    ...ruleset,
    specials: { ...campaignSpecials(ruleset.specials, levers), enabled: true },
    campaign: {
      ...campaign,
      upgrades: [
        {
          ...(campaign.upgrades[0] as CampaignLevelRules['upgrades'][number]),
          tower,
          towerDiscount: 1,
          seaMines: null,
          seaMinesMax: 30,
          icebreaker: false,
          weakHulls: 0,
          gruntCull: 0,
          masonry: 0,
          lookouts: 0,
          chisel: 0,
        },
      ],
    },
  };
}

function fleet(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

// A ring round a castle, the player's gun inside it, and the sea to the west with two ships:
// ship 0 at (0, 1), ship 1 at (2, 4), each 2 × 2 and needing two hits.
const BOARD = `
  ..........,,,,,,,,,
  SS........,######,,
  SS........,#,,,,#,,
  ..........,#,@@,#,,
  ..SS......,#,@@,#,,
  ..SS......,#**,,#,,
  ..........,#**,,#,,
  ..........,######,,
  ..........,,,,,,,,,
`;

/** The board with its gun made this tower, the player bringing it, in a battle. */
function withTower(
  variant: TowerVariant,
  levers: Record<string, Record<string, number>> = {},
): MatchState {
  const state = stateFromAscii(BOARD, rules(variant, levers));
  const gun = state.cannons[0];
  if (gun === undefined) throw new Error('no gun');
  gun.kind = variantKind(variant);
  gun.cost = variantCost(variant);
  (state.players[0] as { special: TowerVariant | null }).special = variant;
  state.phaseEndTick = 10_000;
  return state;
}

function ship(state: MatchState, id: number): Ship | undefined {
  return fleet(state).ships.find((s) => s.id === id);
}

function events<K extends MatchEvent['kind']>(
  state: MatchState,
  kind: K,
): Extract<MatchEvent, { kind: K }>[] {
  return state.events.filter((e): e is Extract<MatchEvent, { kind: K }> => e.kind === kind);
}

function landAll(state: MatchState): void {
  for (const shot of [...state.shots]) {
    state.tick = Math.max(state.tick, shot.impactTick);
    resolveImpacts(state);
  }
}

function grunt(id: number, x: number, y: number): Grunt {
  return { id, x, y, facing: 0, nextStepTick: 0, nextActTick: -1, nextBreedTick: 0 };
}

/** A tile index on the board. */
const at = (state: MatchState, x: number, y: number): number => y * state.width + x;

describe('the special towers in a campaign (CAMPAIGN §10)', () => {
  it('lets a tower be bought at the opening, its discount off its price there only', () => {
    const state = withTower('bertha3');
    const player = state.players[0] as MatchState['players'][number];
    player.openingPlacement = true;
    player.cannonsToPlace = 2;
    expect(towerPrice(state, player)).toBe(2);
    expect(specialRefusal(state, player)).toBeNull();
    player.openingPlacement = false;
    expect(towerPrice(state, player)).toBe(3);
    expect(specialRefusal(state, player)).toBe('special_too_dear');
  });

  it("Big Bertha: a hit for each of her crater's tiles on a ship, and the grunts in it", () => {
    const state = withTower('bertha3');
    fleet(state).grunts = [grunt(0, 2, 6)];
    const shot = fire(state, 0, 2, 5);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    // The cross on (2, 5) lays (2, 5), (3, 5) and (2, 4) on ship 1: three hits, sunk.
    expect(events(state, 'ship_hit')).toMatchObject([{ shipId: 1, hits: 3, sunk: true }]);
    expect(ship(state, 1)).toBeUndefined();
    expect(fleet(state).grunts).toEqual([]);
    // Each named by the shell that struck it, for the achievements (STEAM_ACHIEVEMENTS §4.2).
    const by = { kind: 'bertha', id: shot.shot.id };
    expect(events(state, 'ship_hit').map((e) => e.by)).toEqual([by]);
    expect(events(state, 'ship_sunk').map((e) => e.by)).toEqual([by]);
    expect(events(state, 'grunt_killed').map((e) => e.by)).toEqual([by]);
  });

  it("Big Bertha's campaign lever: each tile on a ship counting as more hits", () => {
    const state = withTower('bertha3', { bertha3: { fleetHitsPerTile: 2 } });
    const shot = fire(state, 0, 2, 5);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    expect(events(state, 'ship_hit')).toMatchObject([{ shipId: 1, hits: 6, sunk: true }]);
  });

  it("Big Bertha's campaign lever: her middle tile counting as more hits than the rest", () => {
    const state = withTower('bertha3', { bertha3: { fleetCentreHits: 2 } });
    const shot = fire(state, 0, 2, 5);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    // (2, 5) is the middle, two hits; (3, 5) and (2, 4) one each.
    expect(events(state, 'ship_hit')).toMatchObject([{ shipId: 1, hits: 4, sunk: true }]);
  });

  it('the Biggest Bertha: every ship and grunt in her blast gone at once', () => {
    const state = withTower('biggest3');
    fleet(state).grunts = [grunt(0, 4, 3)];
    const shot = fire(state, 0, 2, 3);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    expect(events(state, 'ship_sunk').map((e) => e.ship.id)).toEqual([0, 1]);
    expect(fleet(state).grunts).toEqual([]);
    // The team's own wall stands.
    expect(state.structure[at(state, 11, 3)]).toBe(Structure.Wall);
  });

  it('the Lightning Tower: the ship aimed at, then jumps to ships and grunts', () => {
    const state = withTower('lightning3', { lightning3: { missChance: 0 } });
    // Within four tiles of both ships.
    fleet(state).grunts = [grunt(0, 3, 3)];
    const shot = fire(state, 0, 2, 4);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    // On the instant: ship 1, then ship 0 and the grunt within four tiles, in some order.
    const hits = events(state, 'ship_hit').map((e) => e.shipId);
    expect(hits.sort()).toEqual([0, 1]);
    expect(fleet(state).grunts).toEqual([]);
    // One bolt: every target struck names it.
    const struckBy = [...events(state, 'ship_hit'), ...events(state, 'grunt_killed')].map(
      (e) => e.by,
    );
    expect(struckBy).toEqual(Array(3).fill({ kind: 'lightning', id: shot.shot.id }));
    const struck = events(state, 'lightning_struck')[0];
    expect(struck?.path[0]).toEqual({ x: 2, y: 4 });
    expect(struck?.path).toHaveLength(4);
  });

  it('the Lightning Tower: a missed jump strikes a tile at random in reach', () => {
    const state = withTower('lightning3', { lightning3: { missChance: 1 } });
    const shot = fire(state, 0, 2, 4);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    const struck = events(state, 'lightning_struck')[0];
    expect(struck?.path[0]).toEqual({ x: 2, y: 4 });
    expect(struck?.path).toHaveLength(4);
    // The first strike on the ship aimed at always lands.
    expect(events(state, 'ship_hit').some((e) => e.shipId === 1)).toBe(true);
    // Every jump lands within reach of the last.
    for (let i = 1; i < (struck?.path.length ?? 0); i++) {
      const a = struck?.path[i - 1] as { x: number; y: number };
      const b = struck?.path[i] as { x: number; y: number };
      expect((a.x - b.x) ** 2 + (a.y - b.y) ** 2).toBeLessThanOrEqual(16);
    }
  });

  it('the Laser Tower: through the ships and grunts on its line, past the team’s walls', () => {
    const state = withTower('laser2');
    // From the gun's middle (13, 6) west along the row.
    fleet(state).grunts = [grunt(0, 8, 6)];
    fleet(state).ships = fleet(state).ships.map((s) => (s.id === 1 ? { ...s, y: 5 } : s));
    const shot = fire(state, 0, 0, 6);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    // Two hits: the grunt nearest, then ship 1; the wall at (11, 6) untouched.
    expect(fleet(state).grunts).toEqual([]);
    expect(events(state, 'ship_hit').map((e) => e.shipId)).toEqual([1]);
    expect(state.structure[at(state, 11, 6)]).toBe(Structure.Wall);
    expect(events(state, 'ship_hit')[0]?.by).toEqual({ kind: 'laser', id: shot.shot.id });
  });

  it('the Subwoofer: each lane taken by the first ship or grunt it meets, a hit', () => {
    const state = withTower('subwoofer2');
    fleet(state).ships = fleet(state).ships.map((s) => (s.id === 1 ? { ...s, y: 5 } : s));
    const shot = fire(state, 0, 0, 6);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    for (let t = 0; t < 200 && state.waves.length > 0; t++) {
      state.tick++;
      advanceWaves(state);
    }
    // Two lanes on rows 5 and 6 (or 6 and 7): ship 1 takes one hit or both.
    const hits = events(state, 'ship_hit').filter((e) => e.shipId === 1);
    expect(hits.length).toBeGreaterThan(0);
    // Each lane names its wave, so a wave's targets are counted together.
    expect(new Set(hits.map((e) => JSON.stringify(e.by))).size).toBe(1);
    expect(hits[0]?.by.kind).toBe('subwoofer');
    expect(state.structure[at(state, 11, 6)]).toBe(Structure.Wall);
  });

  it('the Drone Tower: a missile that follows its ship wherever it sails', () => {
    const state = withTower('drone2');
    const player = state.players[0] as MatchState['players'][number];
    player.droneAnchor = at(state, 2, 4);
    launchDrones(state);
    const missiles = state.shots.filter((s) => s.homing !== undefined);
    expect(missiles.length).toBeGreaterThan(0);
    const target = missiles[0]?.homing as number;
    // The ship sails off before it lands, and is struck all the same.
    fleet(state).ships = fleet(state).ships.map((s) =>
      s.id === target
        ? { ...s, run: { dx: 0, dy: 1, tiles: 3, startTick: state.tick, ticksPerTile: 4 } }
        : s,
    );
    landAll(state);
    expect(events(state, 'ship_hit').some((e) => e.shipId === target)).toBe(true);
  });

  it('the Drone Tower: a spare missile follows a ship again only while it is still needed', () => {
    const state = withTower('drone2');
    const player = state.players[0] as MatchState['players'][number];
    player.droneAnchor = at(state, 2, 4);
    const cannon = state.cannons[0] as MatchState['cannons'][number];
    launchDrones(state);
    const missile = state.shots.find((s) => s.homing !== undefined) as MatchState['shots'][number];
    const following = (ids: number[]): void => {
      state.shots = ids.map((homing, k) => ({ ...missile, id: 100 + k, homing }));
    };
    const ships = (): number[] =>
      droneFleetTargets(state, cannon)
        .map((t) => t.id)
        .sort();
    // Each ship needs two hits. One missile on each: a second may follow either.
    following([0, 1]);
    expect(ships()).toEqual([0, 1]);
    // Two on ship 0 will sink it: only ship 1 still wants one.
    following([0, 0, 1]);
    expect(ships()).toEqual([1]);
    following([0, 0, 1, 1]);
    expect(ships()).toEqual([]);
    // A ship nobody follows comes first, the followed ones left alone.
    following([0]);
    expect(ships()).toEqual([1]);
  });

  it('the Architect: rebuilds what the ships broke, and clears the grunts in its reach', () => {
    const state = withTower('architect3');
    state.cannons[0]!.active = true;
    fleet(state).grunts = [grunt(0, 14, 6)];
    // A ship's shot breaks the wall beside the Architect.
    fleet(state).shots = [
      {
        id: 0,
        shipId: 0,
        kind: 'raider',
        fromX: 256,
        fromY: 512,
        toX: 11,
        toY: 6,
        launchTick: 0,
        impactTick: state.tick,
      },
    ];
    landFleetShots(state);
    expect(state.structure[at(state, 11, 6)]).toBe(Structure.Empty);
    repairWalls(state);
    expect(state.structure[at(state, 11, 6)]).toBe(Structure.Wall);
    expect(fleet(state).grunts).toEqual([]);
    expect(events(state, 'grunt_killed')[0]?.by).toEqual({
      kind: 'architect',
      id: state.cannons[0]!.id,
    });
  });

  it('the Haunted Tower: its line shot a hit for each of its tiles on a ship', () => {
    const state = withTower('haunted3');
    const shot = fire(state, 0, 2, 5);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    // Across or down from (2, 5), two of the three tiles lie on ship 1: two hits, sunk.
    expect(events(state, 'ship_hit')).toMatchObject([{ shipId: 1, hits: 2, sunk: true }]);
  });

  it('the Haunted Tower: the ghost a shot leaves strikes the nearest ship in reach, later', () => {
    const state = withTower('haunted2');
    const length = Math.ceil((state.ruleset.phases.combatMs * state.ruleset.tickRateHz) / 1000);
    state.phaseEndTick = state.tick + length;
    // A miss at (4, 2): ship 0's middle (1, 2) three tiles off, ship 1's (3, 5) farther.
    const shot = fire(state, 0, 4, 2);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    expect(events(state, 'ship_hit')).toEqual([]);
    expect(state.ghosts).toMatchObject([{ tile: at(state, 4, 2), shotId: shot.shot.id }]);
    const due = state.tick + 5 * state.ruleset.tickRateHz;
    while (state.tick < due - 1) {
      state.tick++;
      strikeGhosts(state);
    }
    expect(events(state, 'ghost_struck')).toEqual([]);
    state.tick++;
    strikeGhosts(state);
    expect(events(state, 'ghost_struck')).toMatchObject([{ tiles: [at(state, 1, 2)] }]);
    expect(events(state, 'ship_hit')).toMatchObject([
      { shipId: 0, hits: 1, by: { kind: 'ghost', id: shot.shot.id } },
    ]);
    expect(state.ghosts).toEqual([]);
  });

  it('the Haunted Tower: a ghost with nothing in reach tries again later, battle after battle', () => {
    const state = withTower('haunted3');
    const rate = state.ruleset.tickRateHz;
    state.phaseEndTick = state.tick + 10 * rate;
    const shot = fire(state, 0, 8, 7);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    const tick = (n: number): void => {
      for (let k = 0; k < n; k++) {
        state.tick++;
        strikeGhosts(state);
      }
    };
    // Its clock runs out with nothing in reach: it starts again.
    tick(5 * rate);
    expect(events(state, 'ghost_struck')).toEqual([]);
    expect(state.ghosts).toMatchObject([{ delay: 5 * rate }]);
    // A grunt steps into reach, and waits for the ghost's next try.
    fleet(state).grunts = [grunt(0, 8, 5)];
    tick(5 * rate - 1);
    expect(fleet(state).grunts).toHaveLength(1);
    // The battle ends: the clock stops, and the ghost stays into the next battle.
    state.phase = 'build';
    tick(30 * rate);
    expect(state.ghosts).toMatchObject([{ delay: 1 }]);
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 10 * rate;
    tick(1);
    expect(fleet(state).grunts).toEqual([]);
    expect(events(state, 'grunt_killed').map((e) => e.by)).toEqual([
      { kind: 'ghost', id: shot.shot.id },
    ]);
    expect(state.ghosts).toEqual([]);
  });

  it('the Haunted Tower: a shot landing after the battle leaves a ghost too', () => {
    const state = withTower('haunted2');
    const shot = fire(state, 0, 8, 7);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    state.phase = 'intermission';
    landAll(state);
    expect(state.ghosts).toMatchObject([{ tile: at(state, 8, 7), shotId: shot.shot.id }]);
  });

  it("the Haunted Tower: a ghost's hits shared out, the nearest first, none wasted", () => {
    const state = withTower('haunted2', { haunted2: { fleetHits: 4, fleetRadius: 3 } });
    // A miss at (4, 2): the grunt at (5, 4), then ship 0's middle (1, 2), in reach; ship 1's
    // (3, 5) just out of it. Four hits: the grunt one, ship 0 the two it needs, one left with nothing.
    fleet(state).grunts = [grunt(0, 5, 4)];
    const shot = fire(state, 0, 4, 2);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    landAll(state);
    for (let k = 0; k < 5 * state.ruleset.tickRateHz; k++) {
      state.tick++;
      strikeGhosts(state);
    }
    expect(events(state, 'ghost_struck')).toMatchObject([
      { tiles: [at(state, 5, 4), at(state, 1, 2)] },
    ]);
    expect(fleet(state).grunts).toEqual([]);
    expect(events(state, 'ship_hit')).toMatchObject([{ shipId: 0, hits: 2, sunk: true }]);
    expect(ship(state, 1)?.hits).toBe(0);
  });

  it('the Ring of Fire: a hit for each ring tile on a ship, a grunt killed, burns at most', () => {
    const state = withTower('firering2', { firering2: { burns: 4 } });
    // Round (2, 3) at radius 2, lit at its south-east: the grunt's (4, 3), ship 1's (3, 5) and
    // (2, 5), then ship 0's (1, 1) and (0, 2) — five targets, four burns, so ship 0 takes one.
    fleet(state).grunts = [grunt(0, 4, 3)];
    const shot = fire(state, 0, 2, 3);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    for (let t = 0; t < 200 && state.fireRings.length > 0; t++) {
      state.tick++;
      advanceFireRings(state);
    }
    expect(fleet(state).grunts).toEqual([]);
    expect(events(state, 'ship_sunk').map((e) => e.ship.id)).toEqual([1]);
    expect(events(state, 'ship_hit').map((e) => e.shipId)).toEqual([1, 1, 0]);
    expect(ship(state, 0)?.hits).toBe(1);
    expect(events(state, 'ship_hit')[0]?.by).toEqual({ kind: 'firering', id: shot.shot.id });
    // The team's walls on the ring stand.
    expect(state.structure[at(state, 11, 3)]).toBe(Structure.Wall);
  });

  it("the Ring of Fire's campaign lever: two hits a tile, while the ship needs them", () => {
    const state = withTower('firering2', { firering2: { burns: 4, fleetHitsPerTile: 2 } });
    fleet(state).grunts = [grunt(0, 4, 3)];
    const shot = fire(state, 0, 2, 3);
    if (!('shot' in shot)) throw new Error(shot.rejection);
    for (let t = 0; t < 200 && state.fireRings.length > 0; t++) {
      state.tick++;
      advanceFireRings(state);
    }
    // The grunt one, ship 1's first tile two and sinks it, ship 0's first tile the one left.
    expect(fleet(state).grunts).toEqual([]);
    expect(events(state, 'ship_hit')).toMatchObject([
      { shipId: 1, hits: 2, sunk: true },
      { shipId: 0, hits: 1, sunk: false },
    ]);
  });

  it('the Fortified Tower: no ship aims at it, as it is no wall', () => {
    const state = withTower('fortified2');
    // Stone where the ring's west side was: the fleet's aim passes it over.
    state.structure[at(state, 11, 4)] = Structure.Stone;
    openFire(state);
    state.tick = fleet(state).nextFireTick;
    fireFleet(state);
    const aimed = fleet(state).shots[0];
    expect(aimed === undefined || aimed.toY * state.width + aimed.toX !== at(state, 11, 4)).toBe(
      true,
    );
    // A level steps on with it standing.
    step(state);
  });
});
