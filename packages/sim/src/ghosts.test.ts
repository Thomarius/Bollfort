import { defaultRuleset, type Ruleset } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { battleMoment, dropIslandGhosts, ghostTiles } from './ghosts.js';
import { drainEvents, hashMatchState, step } from './match.js';
import { findReadyCannon, fire } from './shots.js';
import { stateFromAscii, withSpecials } from './testing.js';
import { Structure, type MatchEvent, type MatchState, type Shot } from './types.js';

/** The tower's levers for a test, the rest of the ruleset as it is. */
function rules(
  strikes: ('line' | 'cross')[] = ['cross'],
  shot: 'single' | 'line' = 'single',
): Ruleset {
  const ruleset = withSpecials(defaultRuleset);
  const variant = { footprint: [2, 2] as [number, number], flightFactor: 1, shot, strikes };
  return {
    ...ruleset,
    specials: { ...ruleset.specials, haunted: { '2': variant, '3': variant } },
  };
}

/**
 * Player 0's Haunted Tower at (2, 5), a cannon below it; player 1's island across the channel, from
 * column 7, with a wall down column 12 crossed by one along row 6 — so every tile round (12, 6) is
 * wall.
 */
const ART = `
  ......................
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,hh,..,,,,,#,,,,,,,,.
  .,hh,..,,,,###,,,,,,,.
  .,**,..,,,,,#,,,,,,,,.
  .,**,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  ......................
`;
const ISLANDS = `
  ......................
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  .......22222222222222.
  ......................
`;

/** Ticks a combat phase lasts under the default rules. */
const COMBAT = Math.ceil((defaultRuleset.phases.combatMs * defaultRuleset.tickRateHz) / 1000);

/** A battle under way: the board in combat, its first tick the next one. */
function battle(ruleset = rules(), art = ART): MatchState {
  const state = stateFromAscii(art, ruleset, ISLANDS);
  state.round = 1;
  beginBattle(state);
  return state;
}

/** The next battle begins this tick, as `enterPhase` opens one. */
function beginBattle(state: MatchState): void {
  state.phase = 'combat';
  state.phaseEndTick = state.tick + COMBAT;
}

/** The battle after: the round on, its combat begun, every gun loaded. */
function nextBattle(state: MatchState): void {
  state.round++;
  beginBattle(state);
}

const tile = (state: MatchState, x: number, y: number) => y * state.width + x;
const isWall = (state: MatchState, x: number, y: number) =>
  state.structure[tile(state, x, y)] === Structure.Wall;

function shotOf(result: ReturnType<typeof fire>): Shot {
  if (!('shot' in result)) throw new Error(result.rejection);
  return result.shot;
}

/** Steps until the tick given, gathering the events on the way. */
function run(state: MatchState, until: number): MatchEvent[] {
  const events: MatchEvent[] = [];
  while (state.tick < until) {
    step(state);
    events.push(...drainEvents(state));
  }
  return events;
}

/** Fires the tower at (x, y) and lands its shot: the tick it landed. */
function haunt(state: MatchState, x: number, y: number): number {
  expect(findReadyCannon(state, 0, x, y)?.kind).toBe('haunted');
  const shot = shotOf(fire(state, 0, x, y));
  run(state, shot.impactTick);
  return shot.impactTick;
}

describe("the Haunted Tower's ghosts", () => {
  it('haunts the wall its shot clears, at the moment into the battle it landed', () => {
    const state = battle();
    run(state, state.tick + 20);
    const landed = haunt(state, 12, 6);
    expect(isWall(state, 12, 6)).toBe(false);
    expect(state.ghosts).toEqual([
      {
        tile: tile(state, 12, 6),
        owner: 0,
        cost: 2,
        round: 1,
        delay: landed - (state.phaseEndTick - COMBAT),
        struck: 0,
      },
    ]);
  });

  it('haunts nothing where its shot clears no wall', () => {
    const state = battle();
    haunt(state, 14, 6);
    expect(state.ghosts).toEqual([]);
  });

  it('strikes not in its own battle, but in the next at the same moment, the cross with it', () => {
    const state = battle();
    run(state, state.tick + 20);
    haunt(state, 12, 6);
    const delay = state.ghosts[0]?.delay as number;
    // The wall rebuilt where the ghost waits; the battle played out: nothing struck.
    state.structure[tile(state, 12, 6)] = Structure.Wall;
    state.owner[tile(state, 12, 6)] = 2;
    run(state, state.phaseEndTick - 1);
    expect(isWall(state, 12, 6)).toBe(true);

    nextBattle(state);
    const start = state.tick;
    const destroyedBefore = state.players[0]?.wallsDestroyed as number;
    const before = run(state, start + delay - 1);
    expect(before.some((e) => e.kind === 'ghost_struck')).toBe(false);
    expect(isWall(state, 12, 6)).toBe(true);
    const events = run(state, start + delay);
    const struck = events.find((e) => e.kind === 'ghost_struck');
    expect(struck?.kind === 'ghost_struck' && struck.destroyed).toHaveLength(5);
    for (const [x, y] of [
      [12, 6],
      [11, 6],
      [13, 6],
      [12, 5],
      [12, 7],
    ] as const) {
      expect(isWall(state, x, y)).toBe(false);
    }
    // Scored as shots for its owner, and gone.
    expect(state.players[0]?.wallsDestroyed).toBe(destroyedBefore + 5);
    expect(state.ghosts).toEqual([]);
  });

  it('at cost 2 strikes a line, the two beside it one way or the other, drawn as it strikes', () => {
    const ways = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const state = battle(rules(['line']));
      state.seed = seed;
      haunt(state, 12, 6);
      const ghost = state.ghosts[0];
      if (ghost === undefined) throw new Error('no ghost');
      const struck = ghostTiles(state, ghost).map((i) => [i % state.width, (i / state.width) | 0]);
      expect(struck).toHaveLength(3);
      expect(struck[0]).toEqual([12, 6]);
      const across = struck.every(([, y]) => y === 6);
      const down = struck.every(([x]) => x === 12);
      expect(across || down).toBe(true);
      ways.add(across ? 'across' : 'down');
    }
    expect(ways).toEqual(new Set(['across', 'down']));
  });

  it('strikes again in each battle after while it has strikes left, each its own area', () => {
    const state = battle(rules(['line', 'cross']));
    haunt(state, 12, 6);
    const rebuild = () => {
      for (const [x, y] of [
        [12, 6],
        [11, 6],
        [13, 6],
        [12, 5],
        [12, 7],
      ] as const) {
        state.structure[tile(state, x, y)] = Structure.Wall;
        state.owner[tile(state, x, y)] = 2;
      }
    };
    rebuild();
    nextBattle(state);
    const first = run(state, state.tick + COMBAT).find((e) => e.kind === 'ghost_struck');
    expect(first?.kind === 'ghost_struck' && first.destroyed).toHaveLength(3);
    // Still there, for the battle after, its strike one on.
    expect(state.ghosts).toEqual([expect.objectContaining({ struck: 1, round: 2 })]);
    rebuild();
    nextBattle(state);
    const second = run(state, state.tick + COMBAT).find((e) => e.kind === 'ghost_struck');
    expect(second?.kind === 'ghost_struck' && second.destroyed).toHaveLength(5);
    expect(state.ghosts).toEqual([]);
  });

  it('with a line shot clears three, and haunts only the tile hit', () => {
    const state = battle(rules(['cross'], 'line'));
    const before = state.players[0]?.wallsDestroyed as number;
    haunt(state, 12, 6);
    expect(state.players[0]?.wallsDestroyed).toBe(before + 3);
    expect(state.ghosts.map((g) => g.tile)).toEqual([tile(state, 12, 6)]);
  });

  it('strikes as the next battle ends where its shot landed after the last one', () => {
    const state = battle();
    expect(findReadyCannon(state, 0, 12, 6)?.kind).toBe('haunted');
    const shot = shotOf(fire(state, 0, 12, 6));
    // The barrage over before the shell lands: it comes down in the intermission.
    state.phase = 'intermission';
    state.pendingPhase = 'build';
    state.phaseEndTick = 100_000;
    run(state, shot.impactTick);
    expect(state.ghosts[0]?.delay).toBe(COMBAT);
    expect(battleMoment(state)).toBe(COMBAT);
  });

  it('strikes though its tower is gone, and only its own island', () => {
    // A rival's wall at the island's west shore, the channel beside it: the cross's west arm is sea.
    const art = ART.replace('.,hh,..,,,,###,', '.,hh,..###,,#,,');
    const state = battle(rules(), art);
    haunt(state, 7, 6);
    state.structure[tile(state, 7, 6)] = Structure.Wall;
    state.owner[tile(state, 7, 6)] = 2;
    state.cannons = state.cannons.filter((c) => c.kind !== 'haunted');
    nextBattle(state);
    const events = run(state, state.tick + COMBAT);
    const struck = events.find((e) => e.kind === 'ghost_struck');
    if (struck?.kind !== 'ghost_struck') throw new Error('no strike');
    expect(struck.tiles.map((i) => state.islandId[i])).toEqual(struck.tiles.map(() => 2));
    expect(struck.tiles).toHaveLength(4);
    expect(isWall(state, 7, 6)).toBe(false);
    expect(isWall(state, 8, 6)).toBe(false);
  });

  it('credits no one where its owner is on another board', () => {
    const state = battle();
    haunt(state, 12, 6);
    state.ghosts = state.ghosts.map((g) => ({ ...g, owner: -1, ownerGame: 5 }));
    const before = state.players.map((p) => p.wallsDestroyed);
    nextBattle(state);
    run(state, state.tick + COMBAT);
    expect(isWall(state, 13, 6)).toBe(false);
    expect(state.players.map((p) => p.wallsDestroyed)).toEqual(before);
  });

  it("is hashed, and dropped with its island's wipe alone", () => {
    const state = battle();
    haunt(state, 12, 6);
    const haunted = hashMatchState(state);
    state.ghosts = state.ghosts.map((g) => ({ ...g, delay: g.delay + 1 }));
    expect(hashMatchState(state)).not.toBe(haunted);
    dropIslandGhosts(state, 1);
    expect(state.ghosts).toHaveLength(1);
    dropIslandGhosts(state, 2);
    expect(state.ghosts).toEqual([]);
  });
});
