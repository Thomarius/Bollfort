import { describe, expect, it } from 'vitest';
import {
  defaultRuleset,
  defaultTerrainConfig,
  type CampaignLevelRules,
  type Ruleset,
} from '@bollfort/config';

import { createMatch, hashMatchState, step } from '../match.js';
import { currentPieceId } from '../placement.js';
import { pieceAt, pieceByName } from '../pieces.js';
import { fire, resolveImpacts } from '../shots.js';
import { campaignLevelRuleset, fastRuleset, stateFromAscii } from '../testing.js';
import { Structure, type MatchState } from '../types.js';
import { openBattle } from './fleet.js';
import { landFleetShots, openFire } from './gunnery.js';
import { shipToughness, type CampaignState, type FleetShot, type Ship } from './state.js';

/** The minor upgrades (docs/CAMPAIGN.md §10.2): small boosts whose copies add up. */

type Upgrades = CampaignLevelRules['upgrades'][number];

function rules(change: Partial<Upgrades>, base: Ruleset = campaignLevelRuleset()): Ruleset {
  const campaign = base.campaign as CampaignLevelRules;
  return {
    ...base,
    campaign: {
      ...campaign,
      upgrades: [{ ...(campaign.upgrades[0] as Upgrades), ...change }],
    },
  };
}

function state0(): MatchState {
  return stateFromAscii(BOARD, rules({}));
}

function fleet(state: MatchState): CampaignState {
  return state.campaign as CampaignState;
}

/** A level played from its start, the fleet's first wave come in as the cannons are placed. */
function level(change: Partial<Upgrades>): MatchState {
  const state = createMatch({
    seed: 11,
    ruleset: rules(change, campaignLevelRuleset(fastRuleset(defaultRuleset))),
    terrainConfig: defaultTerrainConfig,
    players: [{ name: 'You', isBot: false }],
  });
  for (let i = 0; i < 20_000 && state.phase !== 'cannon_place'; i++) step(state);
  return state;
}

// A ring round a castle, a gun inside it, the sea to the west with a raider in it, and three
// grunts on the land outside the ring.
const BOARD = `
  ..........,,,,,,,,,
  ..........,######,,
  ..........,#,,,,#,,
  ..........,#,@@,#,,
  ..SS......,#,@@,#,,
  ..SS......,#**,,#,,
  ..........,#**,,#,,
  ..........,######,,
  ..........,m,m,m,,,
`;

/** A fleet shot of `kind` landing on (x, y) now. */
function fleetShot(state: MatchState, x: number, y: number, kind: FleetShot['kind']): void {
  fleet(state).shots.push({
    id: fleet(state).nextShotId++,
    shipId: 0,
    kind,
    fromX: 0,
    fromY: 0,
    toX: x,
    toY: y,
    launchTick: state.tick,
    impactTick: state.tick,
  });
}

describe('Battered hulls', () => {
  it('sends so many ships of each wave one hit short, the rest whole', () => {
    for (const n of [1, 2]) {
      const state = level({ weakHulls: n });
      const ships = fleet(state).ships;
      expect(ships.length).toBeGreaterThan(n);
      expect(ships.filter((s) => s.weak === true)).toHaveLength(n);
      expect(fleet(state).hullsLeft).toBe(0);
    }
    const plain = level({});
    expect(fleet(plain).ships.some((s) => s.weak === true)).toBe(false);
    // A level without it keeps no count, so its fingerprints are as they were.
    expect(fleet(plain).hullsLeft).toBeUndefined();
  });

  it('sinks a weak ship one hit sooner, the first-hit upgrade still counted', () => {
    const state = stateFromAscii(BOARD, rules({}));
    fleet(state).ships = fleet(state).ships.map((s) => ({ ...s, weak: true as const }));
    const shot = fire(state, 0, 3, 5);
    if (!('shot' in shot)) throw new Error('no shot');
    state.tick = shot.shot.impactTick;
    resolveImpacts(state);
    // A raider takes two hits; a weak one, one.
    expect(fleet(state).ships).toEqual([]);
    expect(state.events.some((e) => e.kind === 'ship_sunk')).toBe(true);
  });

  it('halves a weak ship’s hits, rounded down, never below one', () => {
    const level = state0();
    const toughness = (kind: Ship['kind'], hits: [number, number, number]): number => {
      const campaign = level.ruleset.campaign as CampaignLevelRules;
      const rules = { ...campaign, fleet: { ...campaign.fleet, hitsToSink: hits } };
      const ship = { ...(fleet(level).ships[0] as Ship), kind, weak: true as const };
      return shipToughness(rules, ship);
    };
    expect(toughness('transport', [2, 3, 5])).toBe(1);
    expect(toughness('frostship', [3, 4, 6])).toBe(3);
    expect(toughness('frostship', [2, 3, 5])).toBe(2);
    expect(toughness('raider', [2, 3, 5])).toBe(1);
    expect(toughness('raider', [1, 3, 5])).toBe(1);
  });
});

describe('The Sharpshooter', () => {
  it('strikes so many grunts down as a battle opens, nobody’s kill', () => {
    const state = stateFromAscii(BOARD, rules({ gruntCull: 2 }));
    expect(fleet(state).grunts).toHaveLength(3);
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openBattle(state);
    expect(fleet(state).grunts).toHaveLength(1);
    const culled = state.events.filter((e) => e.kind === 'grunt_killed');
    expect(culled).toHaveLength(2);
    expect(culled.every((e) => e.kind === 'grunt_killed' && e.how === 'culled')).toBe(true);
    expect(culled.every((e) => e.kind === 'grunt_killed' && e.player === -1)).toBe(true);
    expect(state.players[0]?.score).toBe(0);
  });

  it('rests a copy that struck for the next battle, one that found none trying again', () => {
    const state = stateFromAscii(BOARD, rules({ gruntCull: 2 }));
    const battle = (): number => {
      state.events = [];
      state.round++;
      state.phase = 'combat';
      state.phaseEndTick = state.tick + 300;
      openBattle(state);
      return state.events.filter((e) => e.kind === 'grunt_killed').length;
    };
    expect(battle()).toBe(2);
    expect(battle()).toBe(0);
    // Only one grunt was left: one copy strikes, the other stays ready.
    expect(battle()).toBe(1);
    expect(fleet(state).cullsResting).toBe(1);
    expect(fleet(state).grunts).toEqual([]);
    expect(battle()).toBe(0);
    expect(fleet(state).cullsResting).toBe(0);
  });

  it('strikes none down without it', () => {
    const state = stateFromAscii(BOARD, rules({}));
    state.phase = 'combat';
    state.phaseEndTick = state.tick + 300;
    openBattle(state);
    expect(fleet(state).grunts).toHaveLength(3);
  });
});

describe('Sturdy masonry', () => {
  it("loses the battle's first fleet shots on the walls whole, ice and all", () => {
    const state = stateFromAscii(BOARD, rules({ masonry: 1 }));
    openFire(state);
    expect(fleet(state).wardsLeft).toBe(1);
    const wall = 1 * state.width + 13;
    fleetShot(state, 13, 1, 'frostship');
    landFleetShots(state);
    expect(state.structure[wall]).toBe(Structure.Wall);
    expect(state.frozen).toEqual([]);
    expect(state.events.some((e) => e.kind === 'fleet_landed' && e.warded === true)).toBe(true);
    // The next one takes the wall, as without the upgrade.
    fleetShot(state, 13, 1, 'raider');
    landFleetShots(state);
    expect(state.structure[wall]).toBe(Structure.Empty);
    // A new battle, a new ward.
    openFire(state);
    expect(fleet(state).wardsLeft).toBe(1);
  });

  it('spends nothing on a shot that misses the walls', () => {
    const state = stateFromAscii(BOARD, rules({ masonry: 1 }));
    openFire(state);
    fleetShot(state, 12, 2, 'raider');
    landFleetShots(state);
    expect(fleet(state).wardsLeft).toBe(1);
  });
});

describe('Lookouts', () => {
  it("makes the level's first wave so many ships smaller, those ships left in the pool", () => {
    const plain = level({});
    const spotted = level({ lookouts: 2 });
    const wave = (s: MatchState): number =>
      fleet(s).ships.length + fleet(s).wave.reduce((a, b) => a + b, 0);
    expect(wave(spotted)).toBe(wave(plain) - 2);
    const pool = (s: MatchState): number => fleet(s).pool.reduce((a, b) => a + b, 0);
    expect(pool(spotted)).toBe(pool(plain) + 2);
  });
});

describe("Mason's chisel", () => {
  it("deals the player's first pieces of every build phase as single blocks", () => {
    const state = stateFromAscii(BOARD, rules({ chisel: 2 }));
    const player = state.players[0];
    if (player === undefined) throw new Error('no player');
    const single = pieceByName('i1').id;
    player.pieceIndex = 0;
    expect(currentPieceId(state, 0)).toBe(single);
    player.pieceIndex = 1;
    expect(currentPieceId(state, 0)).toBe(single);
    player.pieceIndex = 2;
    expect(currentPieceId(state, 0)).toBe(pieceAt(state.ruleset, state.seed, player.pieceRound, 2));
  });
});

describe('without any minor upgrade', () => {
  it('plays a level as it did before them', () => {
    // Nothing of them in the state where nobody holds one, so the fingerprints are unchanged:
    // the same level with every lever at 0 hashes alike step for step.
    const a = level({});
    const b = level({ weakHulls: 0, gruntCull: 0, masonry: 0, lookouts: 0, chisel: 0 });
    expect(hashMatchState(a)).toBe(hashMatchState(b));
  });
});
