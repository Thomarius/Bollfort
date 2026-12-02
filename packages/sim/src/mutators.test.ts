import { defaultRuleset, defaultTerrainConfig, type Ruleset } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { createMatch } from './match.js';
import { dealtRotation, pieceAt, sameRotation } from './pieces.js';
import { canPlacePiece, currentPieceId, currentRotation } from './placement.js';
import { quake } from './quake.js';
import { stateFromAscii } from './testing.js';
import { Structure, type MatchState } from './types.js';

/** The mechanics mutators bring (docs/MUTATORS.md §4): each off unless its mutator is chosen. */

function withQuake(tiles: number): Ruleset {
  return { ...defaultRuleset, hazards: { quake: { tiles } } };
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
  it('takes as many wall tiles from each island, wall alone, and says which', () => {
    const state = stateFromAscii(BOARD, withQuake(3), ISLANDS);
    const before = [walls(state, 1).length, walls(state, 2).length];
    quake(state);
    expect([walls(state, 1).length, walls(state, 2).length]).toEqual([
      (before[0] as number) - 3,
      (before[1] as number) - 3,
    ]);
    // The castles stand.
    const castles = (m: MatchState): number =>
      [...m.structure].filter((k) => k === Structure.Castle).length;
    expect(castles(state)).toBe(castles(stateFromAscii(BOARD, withQuake(3), ISLANDS)));
    const event = state.events.find((e) => e.kind === 'walls_quaked');
    expect(event?.kind === 'walls_quaked' ? event.tiles.length : 0).toBe(6);
    if (event?.kind === 'walls_quaked') {
      for (const tile of event.tiles) {
        expect(state.structure[tile]).toBe(Structure.Empty);
        expect(state.owner[tile]).toBe(0);
      }
    }
  });

  it('draws the same tiles from the same seed and round, other tiles another round', () => {
    const tilesOf = (round: number): number[] => {
      const state = stateFromAscii(BOARD, withQuake(3), ISLANDS);
      state.round = round;
      quake(state);
      const event = state.events.find((e) => e.kind === 'walls_quaked');
      return event?.kind === 'walls_quaked' ? event.tiles : [];
    };
    expect(tilesOf(2)).toEqual(tilesOf(2));
    expect(tilesOf(2)).not.toEqual(tilesOf(3));
  });

  it('spares an eliminated player rubble, and does nothing when off', () => {
    const state = stateFromAscii(BOARD, withQuake(3), ISLANDS);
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

describe('Stiff pieces', () => {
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

describe('the mechanics by default', () => {
  it('are all off, so a match without mutators is the base game', () => {
    expect(defaultRuleset.scoring.lastRoundFactor).toBe(1);
    expect(defaultRuleset.hazards.quake).toBeNull();
    expect(defaultRuleset.build.fixedOrientation).toBe(false);
  });
});
