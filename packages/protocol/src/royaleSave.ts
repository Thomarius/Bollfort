import {
  BotTowerSchema,
  LevelSchema,
  PersonalitySchema,
  ROYALE_MAX_PLAYERS,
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
  /**
   * Walls Haunted Towers' ghosts took for owners on other boards, by the game's player, not yet
   * carried to them (SPECIAL_TOWERS §2.13); absent where there are none, as in saves before it.
   */
  credits: z
    .array(z.tuple([z.number().int().nonnegative(), z.number().int().positive()]))
    .optional(),
});
export type RoyaleSave = z.infer<typeof RoyaleSaveSchema>;

/**
 * A battle royale's room as it hands itself over (docs/BATTLE_ROYALE.md §11.5, BRH3): the game
 * (`RoyaleSave`) and what only the room knows — its table, each person's seat by the game's player
 * number with the token and Steam ID they come back by, the bots' setups, and the new host. Made by
 * the old room frozen between ticks, its coordinator's own actions applied; validated by the
 * successor's app before it runs anything of it.
 */
export const RoyaleRoomSaveSchema = z.strictObject({
  version: z.literal(1),
  code: z.string().min(1).max(16),
  duos: z.boolean(),
  /** The table's size, people and bots. */
  players: z.number().int().min(2).max(ROYALE_MAX_PLAYERS),
  levels: z.strictObject({ min: LevelSchema, max: LevelSchema }),
  specials: z.boolean(),
  archnemesis: z.string().nullable(),
  /** The archnemesis by the game's player number, or null, as the game's `royale` message names him. */
  nemesis: z.number().int().nonnegative().nullable(),
  /** The new host: the successor's player number. */
  hostId: z.number().int().nonnegative(),
  seats: z.array(
    z.strictObject({
      playerId: z.number().int().nonnegative(),
      name: z.string(),
      token: z.string().min(1).max(64),
      special: TowerVariantSchema.nullable(),
      browserId: z.string().nullable(),
      steamId: z
        .string()
        .regex(/^\d{1,20}$/)
        .nullable(),
      /** Ticks of grace left to a seat already dropped as the room froze. */
      graceTicks: z.number().int().nonnegative(),
      /**
       * Connected as the room froze: expected back, and given a whole grace from the resume should
       * they not come.
       */
      connected: z.boolean(),
      following: z.number().int().nonnegative().nullable(),
      team: z.number().int().nonnegative(),
      partner: z.strictObject({ name: z.string().nullable(), tower: BotTowerSchema }),
    }),
  ),
  /** Each player's bot, the people's too, for a drop. */
  setups: z.array(z.strictObject({ level: LevelSchema, personality: PersonalitySchema })),
  /** The round each person's page last said it was ready for its battlefield in, by player. */
  readyFor: z.array(z.tuple([z.number().int().nonnegative(), z.number().int()])),
  game: RoyaleSaveSchema,
});
export type RoyaleRoomSave = z.infer<typeof RoyaleRoomSaveSchema>;
