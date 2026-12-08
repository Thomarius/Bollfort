import {
  RoyaleConfigSchema,
  RulesetSchema,
  TerrainConfigSchema,
  TowerVariantSchema,
} from '@bollfort/config';
import { z } from 'zod';

import { SnapshotSchema } from './snapshot.js';

/**
 * A battle royale's whole game as its coordinator holds it (docs/BATTLE_ROYALE.md §11.5, BRH2):
 * what a successor's app needs to run the game on as though it had never stopped. Made by
 * `Royale.save` at the standings' hold, when every board is a held home board, but whole at any
 * tick. Plain data that survives JSON; the island and each board's terrain are made again from
 * the seed, as a page makes them, and every board's own state is its snapshot.
 */
const OutSchema = z.strictObject({
  round: z.number().int().nonnegative(),
  by: z.enum(['failed', 'cut']),
});

const PlaceSchema = z.number().int().positive().nullable();

export const RoyaleSaveSchema = z.strictObject({
  /** The save's own shape, for a successor on other code to refuse rather than misread. */
  version: z.literal(1),
  seed: z.number().int().nonnegative(),
  /** The game's rules as the table set them, before they were made a board's. */
  ruleset: RulesetSchema,
  terrain: TerrainConfigSchema,
  royale: RoyaleConfigSchema,
  entrants: z.array(
    z.strictObject({
      name: z.string(),
      isBot: z.boolean(),
      special: TowerVariantSchema.nullable(),
      team: z.number().int().optional(),
    }),
  ),
  /** Each player's standing, by id; the rest of a player is made again from the entrants. */
  players: z.array(
    z.strictObject({
      score: z.number(),
      lastPoints: z.number(),
      out: OutSchema.nullable(),
      place: PlaceSchema,
    }),
  ),
  /** Each team's standing, by id. */
  teams: z.array(z.strictObject({ out: OutSchema.nullable(), place: PlaceSchema })),
  boards: z.array(
    z.strictObject({
      id: z.number().int().nonnegative(),
      kind: z.enum(['home', 'battlefield']),
      members: z.array(z.number().int().nonnegative()),
      snapshot: SnapshotSchema,
    }),
  ),
  winner: z.number().int().nonnegative().nullable(),
  winningTeam: z.number().int().nonnegative().nullable(),
  finished: z.boolean(),
  resolving: z.number().int().nonnegative().nullable(),
  began: z.array(z.number().int().nonnegative()),
  /** Who met whom in the last battle, by team, as pairs of a team and its opponents. */
  met: z.array(z.tuple([z.number().int(), z.array(z.number().int())])),
  next: z.array(z.array(z.number().int().nonnegative())).nullable(),
  nextBoardId: z.number().int().nonnegative(),
  digest: z.number().int().nonnegative(),
  ended: z.strictObject({ tick: z.number().int(), round: z.number().int() }),
  heldSince: z.number().int().nullable(),
  releaseAt: z.number().int().nullable(),
  /** The boards to be taken down at the release, by id. */
  doomed: z.array(z.number().int().nonnegative()),
  finishing: z.boolean(),
});
export type RoyaleSave = z.infer<typeof RoyaleSaveSchema>;
