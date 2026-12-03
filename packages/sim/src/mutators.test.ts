import { defaultRuleset, defaultTerrainConfig, type Ruleset } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { createMatch, hazardsPending, step } from './match.js';
import {
  dealtRotation,
  pieceAt,
  pieceById,
  pieceByName,
  sameRotation,
  wildSlot,
} from './pieces.js';
import {
  canPlacePiece,
  currentPieceId,
  currentRotation,
  fitsAnywhere,
  passUnplaceable,
} from './placement.js';
import { quake, quakeCount } from './quake.js';
import { landRaid, openRaid, raidShips, raidSize } from './raid.js';
import { fire, resolveImpacts } from './shots.js';
import { formIce } from './iceAge.js';
import { startFreezes } from './frost.js';
import { ageIce } from './campaign/ice.js';
import { stateFromAscii } from './testing.js';
import { Structure, type MatchState } from './types.js';

/** The mechanics mutators bring (docs/MUTATORS.md §4): each off unless its mutator is chosen. */

function withQuake(share: number): Ruleset {
  return { ...defaultRuleset, hazards: { ...defaultRuleset.hazards, quake: { share } } };
}

/** Island 1's ring of wall round a castle beside island 2's, with a gun on island 1. */
const BOARD = `
  #######.#######
  #..@..#.#..@..#
  #.....#.#.....#
  #######.#######
`;
const ISLANDS = `
  1111111.2222222
  1111111.2222222
  1111111.2222222
  1111111.2222222
`;

function walls(state: MatchState, island: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < state.structure.length; i++) {
    if (state.structure[i] === Structure.Wall && state.islandId[i] === island) out.push(i);
  }
  return out;
}

describe('Earthquake', () => {
  it("takes its share of each island's wall, rounded, wall alone, and says which", () => {
    const state = stateFromAscii(BOARD, withQuake(0.2), ISLANDS);
    const before = [walls(state, 1).length, walls(state, 2).length];
    // Eighteen tiles of wall an island: a fifth is 3.6, so four go from each.
    expect(before).toEqual([18, 18]);
    quake(state);
    expect([walls(state, 1).length, walls(state, 2).length]).toEqual([14, 14]);
    // The castles stand.
    const castles = (m: MatchState): number =>
      [...m.structure].filter((k) => k === Structure.Castle).length;
    expect(castles(state)).toBe(castles(stateFromAscii(BOARD, withQuake(0.2), ISLANDS)));
    const event = state.events.find((e) => e.kind === 'walls_quaked');
    expect(event?.kind === 'walls_quaked' ? event.tiles.length : 0).toBe(8);
    if (event?.kind === 'walls_quaked') {
      for (const tile of event.tiles) {
        expect(state.structure[tile]).toBe(Structure.Empty);
        expect(state.owner[tile]).toBe(0);
      }
    }
  });

  it('takes at least one tile while any wall stands, and never more than stands', () => {
    expect(quakeCount(0.2, 0)).toBe(0);
    expect(quakeCount(0.2, 2)).toBe(1);
    expect(quakeCount(0.2, 88)).toBe(18);
    expect(quakeCount(1, 5)).toBe(5);
  });

  it('draws the same tiles from the same seed and round, other tiles another round', () => {
    const tilesOf = (round: number): number[] => {
      const state = stateFromAscii(BOARD, withQuake(0.2), ISLANDS);
      state.round = round;
      quake(state);
      const event = state.events.find((e) => e.kind === 'walls_quaked');
      return event?.kind === 'walls_quaked' ? event.tiles : [];
    };
    expect(tilesOf(2)).toEqual(tilesOf(2));
    expect(tilesOf(2)).not.toEqual(tilesOf(3));
  });

  it('spares an eliminated player rubble, and does nothing when off', () => {
    const state = stateFromAscii(BOARD, withQuake(0.2), ISLANDS);
    (state.players[1] as { eliminated: boolean }).eliminated = true;
    const rubble = walls(state, 2).length;
    quake(state);
    expect(walls(state, 2).length).toBe(rubble);
    const calm = stateFromAscii(BOARD, defaultRuleset, ISLANDS);
    const standing = walls(calm, 1).length;
    quake(calm);
    expect(walls(calm, 1).length).toBe(standing);
    expect(calm.events.some((e) => e.kind === 'walls_quaked')).toBe(false);
  });
});

describe('Stubborn pieces', () => {
  const stiff: Ruleset = {
    ...defaultRuleset,
    build: { ...defaultRuleset.build, fixedOrientation: true },
  };

  it('deals each place in the queue one rotation, the same for everyone, only when on', () => {
    expect(dealtRotation(defaultRuleset, 7, 1, 0)).toBeNull();
    const turns = Array.from({ length: 40 }, (_, i) => dealtRotation(stiff, 7, 2, i));
    expect(turns.every((r) => r !== null && r >= 0 && r < 4)).toBe(true);
    // Drawn, not fixed: several rotations among forty pieces.
    expect(new Set(turns).size).toBeGreaterThan(1);
    expect(dealtRotation(stiff, 7, 2, 5)).toBe(turns[5]);
    // The piece itself is the one the rules deal without the mutator.
    expect(pieceAt(stiff, 7, 2, 5)).toBe(pieceAt(defaultRuleset, 7, 2, 5));
  });

  it('refuses a piece laid in any other rotation', () => {
    const state = createMatch({
      seed: 11,
      ruleset: stiff,
      terrainConfig: defaultTerrainConfig,
      players: [
        { name: 'a', isBot: true },
        { name: 'b', isBot: true },
      ],
    });
    state.phase = 'build';
    const piece = currentPieceId(state, 0);
    const dealt = currentRotation(state, 0) as number;
    for (let rotation = 0; rotation < 4; rotation++) {
      const refused = canPlacePiece(state, 0, rotation, 0, 0) === 'wrong_orientation';
      expect(refused).toBe(!sameRotation(piece, rotation, dealt));
    }
  });
});

describe('Crazy tiles', () => {
  const WILD = ['bar_8', 'c_8', 'stair_8', 'corner_8', 'h_8', 'ring_8', 'pyramid_8'];
  const crazy: Ruleset = {
    ...defaultRuleset,
    build: {
      ...defaultRuleset.build,
      wildPiece: { slots: [0, 9], pieces: WILD.map((name) => ({ name, weight: 1 })) },
    },
  };

  it("has the user's seven shapes, eight cells each", () => {
    for (const name of WILD) expect(pieceByName(name).size, name).toBe(8);
    expect(pieceByName('ring_8').rotations).toHaveLength(1);
    expect(pieceByName('bar_8').rotations).toHaveLength(2);
    expect(pieceByName('pyramid_8').rotations).toHaveLength(4);
  });

  it('deals a wild piece at its place of every round and the bag everywhere else', () => {
    for (let round = 1; round <= 10; round++) {
      const slot = wildSlot(crazy, 7, round);
      expect(WILD).toContain(pieceById(pieceAt(crazy, 7, round, slot)).name);
      for (let index = 0; index < 14; index++) {
        if (index === slot) continue;
        expect(pieceAt(crazy, 7, round, index)).toBe(pieceAt(defaultRuleset, 7, round, index));
      }
    }
    // Drawn, not fixed.
    const drawnNames = new Set(
      Array.from({ length: 30 }, (_, r) => {
        return pieceById(pieceAt(crazy, 7, r + 1, wildSlot(crazy, 7, r + 1))).name;
      }),
    );
    expect(drawnNames.size).toBeGreaterThan(3);
  });

  it('draws its place afresh each round, within its range, from seed and round alone', () => {
    expect(wildSlot(defaultRuleset, 7, 1)).toBe(-1);
    const places = Array.from({ length: 200 }, (_, i) => wildSlot(crazy, 1 + (i % 13), 1 + i));
    expect(places.every((p) => p >= 0 && p <= 9)).toBe(true);
    // Every place in the range is drawn, the first and the tenth too.
    expect(new Set(places).size).toBe(10);
    expect(wildSlot(crazy, 7, 4)).toBe(wildSlot(crazy, 7, 4));
    const fixed: Ruleset = {
      ...crazy,
      build: { ...crazy.build, wildPiece: { ...crazy.build.wildPiece!, slots: [3, 3] } },
    };
    expect(wildSlot(fixed, 7, 4)).toBe(3);
  });

  it("passes over a wild piece with no room on its holder's island, and only then", () => {
    const fitted = (seed: number): boolean => {
      // Island 1 has a 3x3 of free land and no more: room for the ring and the corner only.
      // Island 2's 7x7 has room for any of them.
      const state = stateFromAscii(
        `
        #####.#########
        #,,,#.#,,,,,,,#
        #,,,#.#,,,,,,,#
        #,,,#.#,,,,,,,#
        #####.#,,,,,,,#
        ......#,,,,,,,#
        ......#,,,,,,,#
        ......#,,,,,,,#
        ......#########
      `,
        crazy,
        `
        11111.222222222
        11111.222222222
        11111.222222222
        11111.222222222
        11111.222222222
        ......222222222
        ......222222222
        ......222222222
        ......222222222
      `,
      );
      state.phase = 'build';
      state.seed = seed;
      const slot = wildSlot(crazy, seed, 1);
      for (const player of state.players) {
        player.pieceRound = 1;
        player.pieceIndex = slot;
      }
      const name = pieceById(currentPieceId(state, 0)).name;
      const fits = name === 'ring_8' || name === 'corner_8';
      expect(fitsAnywhere(state, 0)).toBe(fits);
      expect(fitsAnywhere(state, 1)).toBe(true);
      passUnplaceable(state);
      expect(state.players[0]!.pieceIndex).toBe(fits ? slot : slot + 1);
      expect(state.players[1]!.pieceIndex).toBe(slot);
      expect(state.events.filter((e) => e.kind === 'piece_skipped')).toHaveLength(fits ? 0 : 1);
      return fits;
    };
    // Seeds enough to deal both a piece that fits and one that does not.
    const outcomes = new Set(Array.from({ length: 12 }, (_, seed) => fitted(seed + 1)));
    expect(outcomes).toEqual(new Set([true, false]));
  });
});

describe('Ice age', () => {
  const icy: Ruleset = {
    ...defaultRuleset,
    hazards: { ...defaultRuleset.hazards, ice: { patches: 3, patchSize: 3, buildPhases: 2 } },
  };

  /** A real map of four, mirrored islands, at a build phase's opening. */
  function opening(): MatchState {
    const state = createMatch({
      seed: 21,
      ruleset: icy,
      terrainConfig: defaultTerrainConfig,
      players: [0, 1, 2, 3].map((i) => ({ name: `p${i}`, isBot: true })),
    });
    state.round = 2;
    return state;
  }

  it('lays the same ice on every island, mirrored as the islands are', () => {
    const state = opening();
    formIce(state);
    const byIsland = [1, 2, 3, 4].map(
      (id) => state.frozen.filter((f) => state.islandId[f.tile] === id).length,
    );
    expect(byIsland[0]).toBeGreaterThan(0);
    expect(new Set(byIsland).size).toBe(1);
    // Equal on every island: a frame found for each, its mirroring and all; none would mean 0.
    const event = state.events.find((e) => e.kind === 'ice_formed');
    expect(event?.kind === 'ice_formed' ? event.tiles.length : 0).toBe(state.frozen.length);
  });

  it('takes no piece in its build phases and is gone after them', () => {
    const state = opening();
    formIce(state);
    state.phase = 'build';
    startFreezes(state);
    const tile = (state.frozen[0] as { tile: number }).tile;
    const x = tile % state.width;
    const y = Math.floor(tile / state.width);
    const player = (state.islandId[tile] as number) - 1;
    // Any rotation of the held piece with a cell on the ice is refused for it.
    let refused = false;
    for (let r = 0; r < 4; r++) {
      if (canPlacePiece(state, player, r, x, y) === 'frozen') refused = true;
    }
    expect(refused).toBe(true);
    // Two build phases: aged as each of the next two battles opens.
    ageIce(state);
    expect(state.frozen.some((f) => f.tile === tile)).toBe(true);
    ageIce(state);
    expect(state.frozen.some((f) => f.tile === tile)).toBe(false);
  });

  it('is none by default', () => {
    const state = createMatch({
      seed: 21,
      ruleset: defaultRuleset,
      terrainConfig: defaultTerrainConfig,
      players: [0, 1].map((i) => ({ name: `p${i}`, isBot: true })),
    });
    formIce(state);
    expect(state.frozen).toEqual([]);
  });
});

describe('Grunts', () => {
  const raiding: Ruleset = {
    ...defaultRuleset,
    hazards: {
      ...defaultRuleset.hazards,
      grunts: {
        everyRounds: 2,
        first: 1,
        growth: 1,
        landingRadius: 2,
        timing: { landMs: 1000, breedMs: 10000, stepMs: 1600, smashWindowMs: [500, 9500] },
      },
    },
  };

  function raidAt(round: number, players = 4): MatchState {
    const state = createMatch({
      seed: 33,
      ruleset: raiding,
      terrainConfig: defaultTerrainConfig,
      players: Array.from({ length: players }, (_, i) => ({ name: `p${i}`, isBot: true })),
    });
    state.round = round;
    state.phase = 'build';
    return state;
  }

  it('lands a growing wave every second round, none between', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 10].map((r) => raidSize(raidAt(r, 2)))).toEqual([
      0, 1, 0, 2, 0, 3, 4, 5,
    ]);
  });

  it('brings a transport to every island at the same spot, and lands its grunts', () => {
    const state = raidAt(4);
    openRaid(state);
    const landings = state.raid!.landings;
    expect(landings.map((l) => l.island)).toEqual([1, 2, 3, 4]);
    // The same spot on each: the same land round it, the coast's sea beside it.
    for (const l of landings) {
      expect(state.islandId[l.tile]).toBe(l.island);
      expect(state.islandId[l.sea]).toBe(0);
    }
    expect(raidShips(state)).toHaveLength(4);
    // Two grunts each this round, a landing a second apart.
    for (let t = 0; t < 3 * 30; t++) {
      landRaid(state);
      state.tick++;
    }
    const byIsland = [1, 2, 3, 4].map(
      (id) =>
        state.raid!.grunts.filter((g) => state.islandId[g.y * state.width + g.x] === id).length,
    );
    expect(byIsland).toEqual([2, 2, 2, 2]);
    expect(landings.length).toBe(4);
  });

  it('lets a player shoot a grunt on their own island', () => {
    const state = raidAt(2, 2);
    openRaid(state);
    landRaid(state);
    const grunt = state.raid!.grunts.find(
      (g) => state.islandId[g.y * state.width + g.x] === state.players[0]!.islandId,
    )!;
    expect(grunt).toBeDefined();
    state.phase = 'combat';
    state.cannons.push({
      id: 99,
      owner: 0,
      kind: 'cannon',
      cost: 1,
      x: grunt.x,
      y: grunt.y,
      w: 1,
      h: 1,
      active: true,
      shotIds: [],
    } as never);
    const fired = fire(state, 0, grunt.x, grunt.y);
    expect('shot' in fired).toBe(true);
    if ('shot' in fired) state.tick = fired.shot.impactTick;
    resolveImpacts(state);
    expect(state.raid!.grunts.some((g) => g.id === grunt.id)).toBe(false);
  });
});

describe("the hazards' moment", () => {
  it('deals them once, in the pause before the build phase, after the last shot is down', () => {
    const state = createMatch({
      seed: 5,
      ruleset: {
        ...defaultRuleset,
        hazards: {
          quake: { share: 0.2 },
          ice: { patches: 3, patchSize: 3, buildPhases: 2 },
          grunts: {
            everyRounds: 2,
            first: 1,
            growth: 1,
            landingRadius: 2,
            timing: { landMs: 1866, breedMs: 11733, stepMs: 1600, smashWindowMs: [500, 9500] },
          },
        },
      },
      terrainConfig: defaultTerrainConfig,
      players: [
        { name: 'a', isBot: true },
        { name: 'b', isBot: true },
      ],
    });
    // When each hazard's event came, and in what phase; and the transports as the phase opened.
    const seen: { kind: string; round: number; phase: string; pending: string | null }[] = [];
    let landingsAtBuild = -1;
    while (!(state.round === 2 && state.phase === 'build')) {
      const before = state.phase;
      step(state);
      for (const e of state.events) {
        if (e.kind === 'walls_quaked' || e.kind === 'ice_formed') {
          seen.push({
            kind: e.kind,
            round: state.round,
            phase: state.phase,
            pending: state.pendingPhase,
          });
        }
      }
      state.events = [];
      if (before !== 'build' && state.phase === 'build') {
        landingsAtBuild = state.raid!.landings.length;
      }
      if (state.phase === 'intermission' && state.pendingPhase === 'build') {
        // Never while a shot is still in the air, and dealt before the phase opens.
        if (hazardsPending(state)) expect(state.shots.length).toBe(0);
      }
    }
    for (const round of [1, 2]) {
      const mine = seen.filter((s) => s.round === round);
      expect(mine.map((s) => s.kind)).toEqual(['walls_quaked', 'ice_formed']);
      for (const s of mine) expect([s.phase, s.pending]).toEqual(['intermission', 'build']);
    }
    // Round 2 has a landing: its transports came in the pause, before the phase opened.
    expect(landingsAtBuild).toBe(2);
    expect(state.hazardsRound).toBe(2);
  });
});

describe('the mechanics by default', () => {
  it('are all off, so a match without mutators is the base game', () => {
    expect(defaultRuleset.scoring.lastRoundFactor).toBe(1);
    expect(defaultRuleset.hazards.quake).toBeNull();
    expect(defaultRuleset.build.fixedOrientation).toBe(false);
    expect(defaultRuleset.build.wildPiece).toBeNull();
    expect(defaultRuleset.hazards.ice).toBeNull();
    expect(defaultRuleset.hazards.grunts).toBeNull();
  });
});
