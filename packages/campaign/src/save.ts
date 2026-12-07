import {
  CAMPAIGN_MAX_PLAYERS,
  CampaignDifficultySchema,
  TowerVariantSchema,
  UpgradeKindSchema,
} from '@bollfort/config';
import { z } from 'zod';

/**
 * A campaign as it is saved (docs/CAMPAIGN.md §12): its difficulty and seed, the people in it,
 * the next level to play and what is carried into it, and every level played. Saved after every
 * level and as a campaign starts; a level is never saved partway, only marked `underway` with the
 * rounds it has reached, so a level left before its end counts as lost (§9) — the next level is
 * still played from its start, which is what `carry` is.
 */

/**
 * Bumped on any change a save from before could not be read by: such saves are only deleted.
 * 2: continues and the team's firepower in place of lives and retries (2026-11-26).
 * 3: each player's upgrades and offer in place of the team's firepower (2026-11-28).
 * 4: each player's tower and offer of towers, from the Special tower card (2026-11-29).
 */
export const CAMPAIGN_SAVE_VERSION = 4;

const int = z.number().int();

export const LevelRecordSchema = z.strictObject({
  /** The level's index in the campaign's `levels`. */
  level: int.min(0),
  shape: z.string(),
  rounds: int.min(0),
  /** Each player's points earned in the level, its clear bonus included. */
  points: z.array(int),
  result: z.enum(['cleared', 'lost']),
  /** Ships sunk by kind, raider / transport / frost ship, and grunts killed. */
  sunk: z.tuple([int, int, int]),
  grunts: int.min(0),
  /** Lost by being left before its end, not by the fleet (CAMPAIGN §9): its points not known. */
  left: z.literal(true).optional(),
});
export type LevelRecord = z.infer<typeof LevelRecordSchema>;

export const CampaignSaveSchema = z.strictObject({
  version: z.literal(CAMPAIGN_SAVE_VERSION),
  id: z.string(),
  createdAt: z.string(),
  playedAt: z.string(),
  difficulty: CampaignDifficultySchema,
  /** The campaign's; each level's seed derives from it (`levelSeed`). */
  seed: int.min(0),
  players: z
    .array(
      z.strictObject({
        name: z.string(),
        /**
         * The slot of `art.players` the player last played a level in (protocol 45), so the
         * campaign's path and end show their marks in it after the room is gone; absent in saves
         * from before it, which show the player's own number's colour.
         */
        colour: int.min(0).optional(),
      }),
    )
    .min(1)
    .max(CAMPAIGN_MAX_PLAYERS),
  /** The next level to play: its place in the difficulty's `levelOrder`, 0-based. */
  stage: int.min(0),
  carry: z.strictObject({
    scores: z.array(int),
    roundsPlayed: int.min(0),
    continuesUsed: int.min(0),
    /** Each player's upgrades, by player, in the order taken (§10). */
    upgrades: z.array(z.array(UpgradeKindSchema)),
    /** Each player's special tower, from the Special tower card, or null (§10). */
    towers: z.array(TowerVariantSchema.nullable()),
  }),
  /**
   * Each player's offer of upgrades not yet chosen from, by player, or null: the next level waits
   * until every player has chosen (§10). Saved, so leaving and resuming shows the same offer.
   */
  offers: z.array(z.array(UpgradeKindSchema).min(1).nullable()),
  /** Each player's offer of towers once they took the Special tower card, or null (§10). */
  towerOffers: z.array(z.array(TowerVariantSchema).min(1).nullable()),
  history: z.array(LevelRecordSchema),
  /** The last level was lost and not yet retried: the campaign opens on its defeat. */
  defeated: z.boolean(),
  /** Won, or lost with no continue left: kept as its record, its end shown when opened. */
  finished: z.boolean(),
  /**
   * The next level begun and not yet ended, with the rounds it has reached; null between levels.
   * Still set when the save is next opened, the level was left — by Leave, a closed window or a
   * lost power — and counts as lost (`abandonLevel`), so leaving is no free retry (the user's,
   * 2026-12-04). Defaulted, so saves from before it read as between levels.
   */
  underway: z
    .strictObject({ rounds: int.min(0) })
    .nullable()
    .default(null),
});
export type CampaignSave = z.infer<typeof CampaignSaveSchema>;

/** A save read back: whole, or of another version, or damaged. */
export type ParsedSave =
  { ok: true; save: CampaignSave } | { ok: false; reason: 'version' | 'invalid' };

/** Reads a save, telling one of another version from a damaged one, as the tournament's does. */
export function parseCampaignSave(raw: unknown): ParsedSave {
  const parsed = CampaignSaveSchema.safeParse(raw);
  if (parsed.success) return { ok: true, save: parsed.data };
  const version = (raw as { version?: unknown } | null)?.version;
  const other = typeof version === 'number' && version !== CAMPAIGN_SAVE_VERSION;
  return { ok: false, reason: other ? 'version' : 'invalid' };
}
