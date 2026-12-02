import { describe, expect, it } from 'vitest';
import { leadOnShip } from '@bollfort/ai';
import {
  Structure,
  Terrain,
  canPlacePiece,
  currentPieceId,
  legalCannonPlacements,
  pieceById,
  pieceCells,
  startingRingTiles,
  threat,
  type MatchState,
} from '@bollfort/sim';

import { DirectedMatch } from '../tutorial/session.js';
import { YOU, castleAt, tileIndex, trainingBoard } from './board.js';
import { TrainingDirector, type TrainingStep } from './director.js';
import { TRAINING_LAYOUT, type Tile } from './layout.js';

const layout = TRAINING_LAYOUT;

function newTraining(): DirectedMatch<TrainingDirector> {
  const state = trainingBoard('You');
  return new DirectedMatch(state, new TrainingDirector(state));
}

/** The placement that fills every tile of `target` with the piece held, as a person would find it. */
function placementInto(
  state: MatchState,
  target: readonly Tile[],
): { x: number; y: number; rotation: number } | null {
  const piece = currentPieceId(state, YOU);
  for (let rotation = 0; rotation < 4; rotation++) {
    const cells = pieceCells(piece, rotation);
    for (const goal of target) {
      for (const [dx, dy] of cells) {
        const x = goal.x - dx;
        const y = goal.y - dy;
        const covered = cells.map(([cx, cy]) => (y + cy) * state.width + x + cx);
        const fills = target.every((t) => covered.includes(tileIndex(state, t)));
        if (fills && canPlacePiece(state, YOU, rotation, x, y) === null) {
          return { x, y, rotation };
        }
      }
    }
  }
  return null;
}

/** The tiles of every placement of the piece held that the rules would take and the rails let by. */
function allowedPlacements(match: DirectedMatch<TrainingDirector>): number[][] {
  const { state, director } = match;
  const piece = currentPieceId(state, YOU);
  const found = new Map<string, number[]>();
  for (let rotation = 0; rotation < pieceById(piece).rotations.length; rotation++) {
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (canPlacePiece(state, YOU, rotation, x, y) !== null) continue;
        const action = { kind: 'place_piece' as const, player: YOU, x, y, rotation };
        if (!director.allows(state, action)) continue;
        const tiles = pieceCells(piece, rotation)
          .map(([dx, dy]) => (y + dy) * state.width + x + dx)
          .sort((a, b) => a - b);
        found.set(tiles.join(','), tiles);
      }
    }
  }
  return [...found.values()];
}

function indices(state: MatchState, tiles: readonly Tile[]): number[] {
  return tiles.map((t) => tileIndex(state, t)).sort((a, b) => a - b);
}

/** One tick of a prompt person: a note read at once, each task done as soon as it is set. */
function act(match: DirectedMatch<TrainingDirector>): void {
  const { state, director } = match;
  if (director.holding) {
    match.continue();
    return;
  }
  const step = director.step;
  if (step === 'retreat') director.retreated();
  if (step === 'cannons') {
    const spot = legalCannonPlacements(state, YOU)[0];
    if (spot !== undefined) match.submit({ kind: 'place_cannon', player: YOU, ...spot });
  }
  if ((step === 'sink' || step === 'clear') && state.phase === 'combat') {
    const ship = state.campaign!.ships[0];
    const grunt = state.campaign!.grunts[0];
    const lead = ship === undefined ? null : leadOnShip(state, YOU, ship);
    if (lead !== null) match.submit({ kind: 'fire', player: YOU, x: lead.x, y: lead.y });
    else if (grunt !== undefined) {
      match.submit({ kind: 'fire', player: YOU, x: grunt.x, y: grunt.y });
    }
  }
  if (state.phase !== 'build') return;
  const target =
    step === 'repair'
      ? layout.breaks
      : step === 'ice'
        ? layout.aroundIce[0]!
        : step === 'wallIn'
          ? layout.openGap
          : null;
  const spot = target === null ? null : placementInto(state, target);
  if (spot !== null) match.submit({ kind: 'place_piece', player: YOU, ...spot });
}

/** Plays until `until` is reached or the training ends; the steps in the order they came. */
function playThrough(
  match: DirectedMatch<TrainingDirector>,
  until: TrainingStep = 'done',
  maxTicks = 30 * 60 * 10,
): { steps: TrainingStep[]; ticks: number } {
  const { director } = match;
  const steps: TrainingStep[] = [director.step];
  let ticks = 0;
  while (ticks < maxTicks && director.step !== until && !director.finished) {
    act(match);
    if (!director.holding && !match.finished) {
      match.tick();
      ticks++;
    }
    if (steps.at(-1) !== director.step) steps.push(director.step);
  }
  return { steps, ticks };
}

describe('the campaign’s training', () => {
  it('opens on the board its script is written for', () => {
    const state = trainingBoard('You');
    expect(state.phase).toBe('combat');
    expect(state.round).toBe(1);
    const main = castleAt(state, layout.mainCastle)!;
    expect(main.enclosed).toBe(true);
    expect(state.players[YOU]!.startingCastleId).toBe(main.id);
    expect(state.cannons.filter((c) => c.owner === YOU && c.active)).toHaveLength(3);
    // The old ring stands but for its gap, which meets the sea, and its blocks inside.
    expect(castleAt(state, layout.ringCastle)!.enclosed).toBe(false);
    for (const tile of layout.openGap) {
      expect(state.structure[tileIndex(state, tile)]).toBe(Structure.Empty);
      expect(state.terrain[tileIndex(state, { x: tile.x, y: tile.y + 1 })]).toBe(Terrain.Water);
    }
    for (const tile of layout.buttresses) {
      expect(state.structure[tileIndex(state, tile)]).toBe(Structure.Wall);
    }
    // The lone castle has no wall round it at all: its ring's 28 tiles all empty.
    const lone = castleAt(state, layout.loneCastle)!;
    expect(startingRingTiles(state, lone)).toHaveLength(28);
    // Three ships at sea where the script put them; the transports still to come.
    expect(state.campaign!.ships.map((s) => [s.kind, s.x, s.y])).toEqual([
      ['raider', 12, 22],
      ['raider', 30, 23],
      ['frostship', 16, 26],
    ]);
    expect(state.campaign!.pool).toEqual([0, 2, 0]);
  });

  it('places every ship, run and splash of its script on open water', () => {
    const state = trainingBoard('You');
    const water = (x: number, y: number): boolean =>
      state.terrain[y * state.width + x] === Terrain.Water;
    for (const ship of layout.script.ships) {
      let x = ship.x;
      let y = ship.y;
      const footprint = (): boolean =>
        water(x, y) && water(x + 1, y) && water(x, y + 1) && water(x + 1, y + 1);
      expect(footprint()).toBe(true);
      for (const run of ship.runs) {
        for (let i = 0; i < run.tiles; i++) {
          x += run.dx;
          y += run.dy;
          expect(footprint()).toBe(true);
        }
      }
    }
    for (const splash of layout.script.splashes) expect(water(splash.x, splash.y)).toBe(true);
    // The frozen tile is the main ring's, and the ways round it are land.
    expect(state.structure[tileIndex(state, layout.iceTile)]).toBe(Structure.Wall);
    for (const line of layout.aroundIce) {
      for (const tile of line) expect(state.terrain[tileIndex(state, tile)]).toBe(Terrain.Land);
    }
  });

  it('plays through every step to the level cleared', () => {
    const match = newTraining();
    const { steps } = playThrough(match);
    expect(steps).toEqual([
      'welcome',
      'fleet',
      // The threat bar pointed at and explained, before anything is asked.
      'threat',
      'sink',
      'between',
      // One build phase: both gaps in your wall, then the soldiers.
      'repair',
      'ice',
      'ashore',
      'landing',
      'wallIn',
      'walledIn',
      // The other soldiers already stand at the lone castle: no wait for them.
      'between',
      'cannons',
      'between',
      // The lone castle taken, watched close and explained; then the rest beaten.
      'siege',
      'fallen',
      'clear',
      'retreat',
      // The win put down to the threat bar, pointed at again.
      'won',
      'outlast',
      'continues',
      'upgrades',
      'done',
    ]);
    const { state } = match;
    expect(state.phase).toBe('game_over');
    expect(state.endedBy).toBe('level_cleared');
    // Won as the last card says: the threat under its line, not the rounds outlasted.
    expect(threat(state)).toBeLessThan(state.ruleset.campaign!.threshold);
    expect(state.winners).toEqual([YOU]);
    expect(state.round).toBe(2);
    const fleet = state.campaign!;
    expect(fleet.sunk).toEqual([2, 2, 1]);
    expect(fleet.castlesTaken).toBe(1);
    expect(fleet.gruntsKilled).toBe(4);
    // The old ring's castle walled in with its soldiers, and yours now.
    expect(castleAt(state, layout.ringCastle)!.enclosed).toBe(true);
    expect(castleAt(state, layout.loneCastle)).toBeUndefined();
  });

  it('lands all three ships’ shots though you fire at once', () => {
    const match = newTraining();
    playThrough(match, 'repair');
    const { state } = match;
    for (const tile of layout.breaks) {
      expect(state.structure[tileIndex(state, tile)]).toBe(Structure.Empty);
    }
    expect(state.frozen.map((f) => f.tile)).toContain(tileIndex(state, layout.iceTile));
  });

  it('lets each piece go only exactly where its task marks', () => {
    const match = newTraining();
    playThrough(match, 'repair');
    expect(allowedPlacements(match)).toEqual([indices(match.state, layout.breaks)]);
    playThrough(match, 'ice');
    const ways = allowedPlacements(match);
    expect(ways.length).toBeGreaterThan(0);
    for (const way of ways) {
      expect(layout.aroundIce.map((line) => indices(match.state, line))).toContainEqual(way);
    }
    playThrough(match, 'wallIn');
    expect(allowedPlacements(match)).toEqual([indices(match.state, layout.openGap)]);
  });

  it('keeps the soldiers out of the gap while they are to be walled in, and walls in only those', () => {
    const match = newTraining();
    playThrough(match, 'wallIn');
    const { state } = match;
    expect(state.campaign!.grunts).toHaveLength(4);
    const gap = new Set(layout.openGap.map((t) => tileIndex(state, t)));
    // Held a long while: they walk, and never into the gap.
    for (let i = 0; i < 30 * 30; i++) {
      match.tick();
      for (const g of state.campaign!.grunts) {
        expect(gap.has(g.y * state.width + g.x)).toBe(false);
      }
    }
    expect(match.director.step).toBe('wallIn');
    playThrough(match, 'walledIn');
    // The two inside are gone; the two at the lone castle are left for the battle.
    expect(state.campaign!.gruntsKilled).toBe(2);
    expect(state.campaign!.grunts).toHaveLength(2);
    expect(castleAt(state, layout.ringCastle)!.enclosed).toBe(true);
  });

  it('shows the lone castle taken close, with no move open, before it is explained', () => {
    const match = newTraining();
    playThrough(match, 'siege');
    const { director } = match;
    expect(director.camera()).toMatchObject({
      x: layout.loneCastle.x + 1,
      y: layout.loneCastle.y + 1,
    });
    expect(director.inputOpen).toBe(false);
    playThrough(match, 'fallen');
    expect(castleAt(match.state, layout.loneCastle)).toBeUndefined();
    expect(director.holding).toBe(true);
    expect(director.camera()).not.toBe('board');
    expect(match.state.players[YOU]!.eliminated).toBe(false);
  });

  it('marks where to aim once three shots have missed', () => {
    const match = newTraining();
    playThrough(match, 'sink');
    const { state, director } = match;
    expect(director.marks(state)).toEqual([]);
    // Far out in the empty sea, until the help shows.
    for (let i = 0; i < 30 * 20 && director.marks(state).length === 0; i++) {
      match.submit({ kind: 'fire', player: YOU, x: 2, y: 30 });
      match.tick();
    }
    expect(state.campaign!.ships.every((s) => s.hits === 0)).toBe(true);
    const marks = director.marks(state);
    expect(marks).toHaveLength(1);
    expect(state.terrain[tileIndex(state, marks[0]!)]).toBe(Terrain.Water);
  });

  it('holds the match still while a note is read', () => {
    const match = newTraining();
    expect(match.director.holding).toBe(true);
    const tick = match.state.tick;
    match.advance(5000);
    expect(match.state.tick).toBe(tick);
    match.continue();
    match.continue();
    expect(match.director.step).toBe('threat');
    expect(match.director.pointsAtThreat).toBe(true);
    match.continue();
    expect(match.director.step).toBe('sink');
    expect(match.director.pointsAtThreat).toBe(false);
    match.advance(1000);
    expect(match.state.tick).toBeGreaterThan(tick);
  });

  it('is under three minutes of play for someone who does each task at once', () => {
    const match = newTraining();
    const { ticks } = playThrough(match);
    expect(match.director.finished).toBe(true);
    expect(ticks / match.state.ruleset.tickRateHz).toBeLessThan(3 * 60);
  });
});
