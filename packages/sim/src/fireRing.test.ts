import { defaultRuleset, type Ruleset } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { ringCandidates, ringOffsets, ringStart, ringStep } from './fireRing.js';
import { drainEvents, hashMatchState, step } from './match.js';
import { findReadyCannon, fire, flightTicks } from './shots.js';
import { inFlight } from './subwoofer.js';
import { stateFromAscii, withSpecials } from './testing.js';
import { Structure, type MatchEvent, type MatchState, type Shot } from './types.js';

/** The tower's levers for a test, the rest of the ruleset as it is. */
function rules(radius = 2, burns = 5, fireTilesPerSecond = 12, flightFactor = 1): Ruleset {
  const ruleset = withSpecials(defaultRuleset);
  const variant = {
    footprint: [2, 2] as [number, number],
    flightFactor,
    radius,
    burns,
    fireTilesPerSecond,
  };
  return {
    ...ruleset,
    specials: { ...ruleset.specials, firering: { '2': variant, '3': variant } },
  };
}

/**
 * Player 0's Ring of Fire at (2, 5), a cannon below it; player 1's island across the channel,
 * from column 7, with a wall running north to south down column 12.
 */
const ART = `
  ......................
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,,,,..,,,,,#,,,,,,,,.
  .,oo,..,,,,,#,,,,,,,,.
  .,oo,..,,,,,#,,,,,,,,.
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
const WALL_X = 12;

function battery(ruleset = rules(), art = ART): MatchState {
  const state = stateFromAscii(art, ruleset, ISLANDS);
  state.phase = 'combat';
  state.phaseEndTick = 100_000;
  return state;
}

const tile = (state: MatchState, x: number, y: number) => y * state.width + x;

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

/** Steps until no ring burns, gathering the events. */
function burnOut(state: MatchState): MatchEvent[] {
  const events: MatchEvent[] = [];
  while (state.fireRings.length > 0) events.push(...run(state, state.tick + 1));
  return events;
}

/** The walls a run of events burnt, as (x, y). */
const burnt = (state: MatchState, events: readonly MatchEvent[]) =>
  events.flatMap((e) =>
    e.kind === 'ring_burnt' && e.destroyed
      ? [[e.tile % state.width, Math.floor(e.tile / state.width)] as const]
      : [],
  );
const wallsLeft = (state: MatchState) => {
  let n = 0;
  for (let y = 0; y < state.height; y++) {
    if (state.structure[tile(state, WALL_X, y)] === Structure.Wall) n++;
  }
  return n;
};

describe("the Ring of Fire's ring", () => {
  it('is every tile within half a tile of its radius, the clicked tile spared', () => {
    // Radius 2: the four at 2 and the eight at √5 — a ring five across.
    expect(ringOffsets(2)).toHaveLength(12);
    // Radius 2.5: those, the four at 3, and the four diagonals at √8 — two thick there.
    expect(ringOffsets(2.5)).toHaveLength(20);
    for (const r of [1, 1.5, 2, 2.5, 3, 3.5, 4]) {
      expect(ringOffsets(r).some(([dx, dy]) => dx === 0 && dy === 0)).toBe(false);
    }
  });

  it('can never be slipped through: nothing 4-connected gets from its middle past it', () => {
    // A sealing wall is 4-connected, so if a 4-connected walk from the ring's middle cannot get
    // out without standing on the ring, no wall can cross the ring without a tile on it.
    for (const r of [1, 1.5, 2, 2.5, 3, 3.5, 4, 5]) {
      const on = new Set(ringOffsets(r).map(([dx, dy]) => `${dx},${dy}`));
      const seen = new Set(['0,0']);
      const queue: [number, number][] = [[0, 0]];
      let escaped = false;
      while (queue.length > 0 && !escaped) {
        const [x, y] = queue.shift()!;
        for (const [nx, ny] of [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ] as const) {
          const key = `${nx},${ny}`;
          if (on.has(key) || seen.has(key)) continue;
          if (nx * nx + ny * ny > (r + 1) * (r + 1)) escaped = true;
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
      expect(escaped, `radius ${r}`).toBe(false);
    }
  });

  it('runs in order round the ring, each tile a neighbour of the last', () => {
    for (const r of [2, 2.5, 3]) {
      const ring = ringOffsets(r);
      ring.forEach(([x, y], k) => {
        const [nx, ny] = ring[(k + 1) % ring.length]!;
        expect(Math.max(Math.abs(nx - x), Math.abs(ny - y)), `radius ${r} at ${k}`).toBe(1);
      });
    }
  });

  it('is lit where it comes nearest the tower, and reaches the far side last', () => {
    // The tower's centre at (2.5, 5.5); a ring round (12, 5) is nearest it at (10, 5) and (10, 6)
    // alike, and is lit at the first of them in the ring's order.
    const k = ringStart(2, 12, 5, 2.5, 5.5);
    expect(ringOffsets(2)[k]).toEqual([-2, 1]);
    expect(ringOffsets(2)[ringStart(2, 12, 5, 2.5, 5)]).toEqual([-2, 0]);
    const n = ringOffsets(2).length;
    const far = ringOffsets(2).findIndex(([dx, dy]) => dx === 2 && dy === -1);
    expect(ringStep(n, k, far)).toBe(n / 2);
  });
});

describe('the Ring of Fire', () => {
  it('fires first whenever it is ready, its reload the flight to the tile clicked', () => {
    for (const factor of [1, 1.5]) {
      const state = battery(rules(2, 5, 12, factor));
      expect(findReadyCannon(state, 0, 14, 5)?.kind).toBe('firering');
      const shot = shotOf(fire(state, 0, 14, 5));
      expect(shot.kind).toBe('firering');
      expect(shot.impactTick - state.tick).toBe(flightTicks(state, 2.5, 5.5, 14, 5, factor));
      expect(state.fireRings).toHaveLength(1);
      expect(inFlight(state)).toBe(true);
    }
  });

  it('crosses a straight wall twice, sparing the wall clicked', () => {
    const state = battery();
    fire(state, 0, WALL_X, 5);
    const walls = burnt(state, burnOut(state));
    // Radius 2 meets the column only above and below the tile clicked, which stands.
    expect([...walls].sort((a, b) => a[1] - b[1])).toEqual([
      [WALL_X, 3],
      [WALL_X, 7],
    ]);
    expect(state.structure[tile(state, WALL_X, 5)]).toBe(Structure.Wall);
    expect(state.players[0]!.wallsDestroyed).toBe(2);
  });

  it('grazing a wall along its length burns a run of it', () => {
    const state = battery();
    fire(state, 0, WALL_X + 2, 5);
    const walls = burnt(state, burnOut(state));
    expect(walls.map(([, y]) => y).sort()).toEqual([4, 5, 6]);
    expect(walls.every(([x]) => x === WALL_X)).toBe(true);
  });

  it('burns no more than its variant allows, drawn the same for the same shot every time', () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const twice = [0, 1].map(() => {
        const state = battery(rules(2, 2));
        state.seed = seed;
        fire(state, 0, WALL_X + 2, 5);
        burnOut(state);
        expect(wallsLeft(state)).toBe(11 - 2);
        return hashMatchState(state);
      });
      expect(twice[0]).toBe(twice[1]);
      const state = battery(rules(2, 2));
      state.seed = seed;
      fire(state, 0, WALL_X + 2, 5);
      outcomes.add(
        burnt(state, burnOut(state))
          .map(([, y]) => y)
          .sort()
          .join(),
      );
    }
    // Two of the three it grazes, and not always the same two.
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it('burns one more as often as the fraction of its burns says', () => {
    let three = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = battery(rules(2, 2.5));
      state.seed = seed;
      fire(state, 0, WALL_X + 2, 5);
      burnOut(state);
      if (wallsLeft(state) === 11 - 3) three++;
    }
    expect(three).toBeGreaterThan(70);
    expect(three).toBeLessThan(130);
  });

  it('runs round from the side nearest the tower: the near wall burns before the far', () => {
    // Round (14, 5), radius 2.5, the column at 12 is the near side, lit at once; and a second
    // column at 17 is the far side, reached once the fire has run half the ring.
    const art = ART.split('\n')
      .map((row, y) => (y >= 2 && y <= 11 ? row.slice(0, 19) + '#' + row.slice(20) : row))
      .join('\n');
    const state = battery(rules(2.5, 10, 4), art);
    fire(state, 0, 14, 5);
    const fired = state.tick;
    const events = burnOut(state);
    const at = (x: number) =>
      events.flatMap((e) =>
        e.kind === 'ring_burnt' && e.tile % state.width === x ? [e.tick - fired] : [],
      );
    expect(at(WALL_X).length).toBeGreaterThan(0);
    expect(at(17).length).toBeGreaterThan(0);
    expect(Math.max(...at(WALL_X))).toBeLessThan(Math.min(...at(17)));
    // Ten ring tiles each way at four a second: the far side two and a half seconds in.
    expect(Math.max(...at(17))).toBeGreaterThanOrEqual((2 * state.ruleset.tickRateHz) | 0);
  });

  it('costs nothing over open ground and sea, and burns out all the same', () => {
    const state = battery();
    fire(state, 0, 16, 5);
    expect(state.fireRings[0]!.doomed).toEqual([]);
    expect(burnt(state, burnOut(state))).toEqual([]);
    expect(inFlight(state)).toBe(true); // its shot, the reload, still in the air
    expect(state.fireRings).toHaveLength(0);
  });

  it("spares its owner's own walls and a teammate's", () => {
    // Round (5, 5): its own island's column 1 is out of reach, so the ring is laid on its own
    // wall at (3..4, 3) — none of it a candidate.
    const own = battery();
    own.structure[tile(own, 4, 3)] = Structure.Wall;
    own.owner[tile(own, 4, 3)] = 1;
    expect(ringCandidates(own, 0, 2, 4, 5)).toEqual([]);

    const team = battery();
    team.players[1]!.team = 0;
    fire(team, 0, WALL_X, 5);
    expect(burnt(team, burnOut(team))).toEqual([]);
    expect(wallsLeft(team)).toBe(11);
  });

  it("takes an opponent's Fortified Tower as one wall, which takes the burn for nothing", () => {
    // Player 1's Fortified Tower at (13..14, 6..7), beside the column: round (14, 5) at radius 2
    // the ring crosses it, but it is one candidate however many of its tiles lie on the ring.
    const art = ART.split('\n')
      .map((row, y) => (y === 7 || y === 8 ? row.slice(0, 15) + 'kk' + row.slice(17) : row))
      .join('\n');
    const state = battery(rules(2, 1), art);
    const candidates = ringCandidates(state, 0, 2, 14, 5);
    const stone = candidates.filter((c) => state.structure[c.i] === Structure.Stone);
    expect(stone).toHaveLength(1);
    // With one burn and only the tower to draw, it takes the hit and nothing falls.
    const lone = battery(rules(2, 1), art);
    for (let y = 0; y < lone.height; y++) lone.structure[tile(lone, WALL_X, y)] = Structure.Empty;
    fire(lone, 0, 14, 5);
    expect(lone.fireRings[0]!.doomed).toHaveLength(1);
    const events = burnOut(lone);
    expect(events.filter((e) => e.kind === 'ring_burnt' && !e.destroyed)).toHaveLength(1);
    expect(lone.players[0]!.wallsDestroyed).toBe(0);
  });

  it('burns on in the intermission, which waits for it', () => {
    const state = battery(rules(2.5, 10, 1));
    state.phaseEndTick = state.tick + 3;
    fire(state, 0, WALL_X + 2, 5);
    run(state, state.tick + 5);
    expect(state.phase).toBe('intermission');
    expect(state.fireRings).toHaveLength(1);
    burnOut(state);
    expect(state.phase).toBe('intermission');
    expect(state.pendingPhase).toBe('build');
  });

  it('loses a drawn wall another shot cleared before the fire arrived', () => {
    const state = battery(rules(2.5, 10, 1));
    fire(state, 0, 14, 5);
    const ring = state.fireRings[0]!;
    // The last wall the fire will reach, gone before it gets there.
    const k = ring.doomed[ring.doomed.length - 1]!;
    const [dx, dy] = ringOffsets(2.5)[k]!;
    const i = tile(state, 14 + dx, 5 + dy);
    state.structure[i] = Structure.Empty;
    state.owner[i] = 0;
    const events = burnOut(state);
    expect(events.find((e) => e.kind === 'ring_burnt' && e.tile === i)).toMatchObject({
      destroyed: false,
    });
  });
});
