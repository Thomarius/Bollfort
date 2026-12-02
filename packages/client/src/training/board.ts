import { defaultTerrainConfig } from '@bollfort/config';
import {
  Structure,
  applyAction,
  applyEnclosure,
  createMatch,
  drainEvents,
  startingRingTiles,
  step,
  type Action,
  type Castle,
  type MatchState,
  type Phase,
} from '@bollfort/sim';

import { TRAINING_LAYOUT, trainingRuleset, type Tile, type TrainingLayout } from './layout.js';

/** You: the training is played alone. */
export const YOU = 0;

/** A tile's index on the board. */
export function tileIndex(state: Pick<MatchState, 'width'>, tile: Tile): number {
  return tile.y * state.width + tile.x;
}

/** The castle whose top-left tile is `at`, if it still stands. */
export function castleAt(state: MatchState, at: Tile): Castle | undefined {
  return state.castles.find((c) => c.x === at.x && c.y === at.y);
}

function act(state: MatchState, action: Action): void {
  const refused = applyAction(state, action);
  if (refused !== null) throw new Error(`the training's board: ${action.kind} refused, ${refused}`);
}

/**
 * The board the training opens on (docs/CAMPAIGN_TUTORIAL.md §3), as round 1's battle opens: your
 * castle chosen and sealed with three guns in it, two raiders and a frost ship at sea, a castle on
 * the coast in an old ring open on its sea side, and another with no wall at all.
 *
 * Played up to there by the rules wherever they allow it — the castle chosen and the guns placed as
 * actions, the ships brought by the script — and written in only where they cannot be: the old
 * ring, which no rule builds, with a block inside each end of its gap, so that every block of it has
 * two others beside it and no sweep of orphaned wall widens the gap. Its events are drained, so the
 * screen starts on the board as it stands.
 */
export function trainingBoard(name: string, layout: TrainingLayout = TRAINING_LAYOUT): MatchState {
  const state = createMatch({
    seed: layout.seed,
    ruleset: trainingRuleset(layout),
    terrainConfig: defaultTerrainConfig,
    players: [{ name, isBot: false, team: 0 }],
  });
  // Asked afresh each time: `step` moves the phase on, which the type cannot see.
  const phase = (): Phase => state.phase;
  while (phase() !== 'castle_select') step(state);
  const main = castleAt(state, layout.mainCastle);
  const open = castleAt(state, layout.ringCastle);
  if (
    main === undefined ||
    open === undefined ||
    castleAt(state, layout.loneCastle) === undefined
  ) {
    throw new Error("the training's map has not its castles where the layout says");
  }
  act(state, { kind: 'select_castle', player: YOU, castleId: main.id });
  while (phase() !== 'cannon_place') step(state);
  for (const gun of layout.cannons) act(state, { kind: 'place_cannon', player: YOU, ...gun });

  const island = state.players[YOU]!.islandId;
  const gap = new Set(layout.openGap.map((tile) => tileIndex(state, tile)));
  const wall = (i: number): void => {
    state.structure[i] = Structure.Wall;
    state.owner[i] = island;
  };
  for (const i of startingRingTiles(state, open)) if (!gap.has(i)) wall(i);
  for (const tile of layout.buttresses) wall(tileIndex(state, tile));
  applyEnclosure(state);
  while (phase() !== 'combat') step(state);
  drainEvents(state);
  return state;
}
