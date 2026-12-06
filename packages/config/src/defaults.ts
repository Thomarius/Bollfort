import rulesetJson from '../../../config/ruleset.default.json' with { type: 'json' };
import terrainJson from '../../../config/terrain.default.json' with { type: 'json' };
import artJson from '../../../config/art.default.json' with { type: 'json' };
import audioJson from '../../../config/audio.manifest.json' with { type: 'json' };
import serverJson from '../../../config/server.default.json' with { type: 'json' };
import aiJson from '../../../config/ai.default.json' with { type: 'json' };
import tournamentJson from '../../../config/tournament.default.json' with { type: 'json' };
import campaignJson from '../../../config/campaign.default.json' with { type: 'json' };
import mutatorsJson from '../../../config/mutators.default.json' with { type: 'json' };
import royaleJson from '../../../config/royale.default.json' with { type: 'json' };
import achievementsJson from '../../../config/achievements.json' with { type: 'json' };
import enJson from '../../../config/locale/en.json' with { type: 'json' };
import deJson from '../../../config/locale/de.json' with { type: 'json' };
import hesJson from '../../../config/locale/hes.json' with { type: 'json' };

import { RulesetSchema, type Ruleset } from './ruleset.js';
import { TerrainConfigSchema, type TerrainConfig } from './terrain.js';
import { ArtConfigSchema, type ArtConfig } from './art.js';
import { AudioManifestSchema, type AudioManifest } from './audio.js';
import { ServerConfigSchema, type ServerConfig } from './server.js';
import { AiConfigSchema, type AiConfig } from './ai.js';
import { TournamentConfigSchema, type TournamentConfig } from './tournament.js';
import { CampaignConfigSchema, type CampaignConfig } from './campaign.js';
import { MutatorsConfigSchema, type MutatorsConfig } from './mutators.js';
import { RoyaleConfigSchema, type RoyaleConfig } from './royale.js';
import { LocaleSchema, type Language, type Locale } from './locale.js';
import { AchievementsConfigSchema, type AchievementsConfig } from './achievements.js';

/**
 * Parsed at module load, so a malformed config file fails immediately at startup
 * rather than at the moment the bad value is first read mid-match.
 */
export const defaultRuleset: Ruleset = RulesetSchema.parse(rulesetJson);
export const defaultTerrainConfig: TerrainConfig = TerrainConfigSchema.parse(terrainJson);
export const defaultArtConfig: ArtConfig = ArtConfigSchema.parse(artJson);
export const defaultAudioManifest: AudioManifest = AudioManifestSchema.parse(audioJson);
export const defaultServerConfig: ServerConfig = ServerConfigSchema.parse(serverJson);
export const defaultAiConfig: AiConfig = AiConfigSchema.parse(aiJson);
export const defaultTournamentConfig: TournamentConfig =
  TournamentConfigSchema.parse(tournamentJson);
export const defaultCampaignConfig: CampaignConfig = CampaignConfigSchema.parse(campaignJson);
export const defaultMutators: MutatorsConfig = MutatorsConfigSchema.parse(mutatorsJson);
export const defaultRoyale: RoyaleConfig = RoyaleConfigSchema.parse(royaleJson);

/** The Steam achievements' thresholds (docs/STEAM_ACHIEVEMENTS.md), apart from the bundle: no rule reads them. */
export const defaultAchievements: AchievementsConfig =
  AchievementsConfigSchema.parse(achievementsJson);

export const defaultConfigBundle = {
  ruleset: defaultRuleset,
  terrain: defaultTerrainConfig,
  art: defaultArtConfig,
  audio: defaultAudioManifest,
  server: defaultServerConfig,
  ai: defaultAiConfig,
  tournament: defaultTournamentConfig,
  campaign: defaultCampaignConfig,
  mutators: defaultMutators,
  royale: defaultRoyale,
} as const;

/** Every text the game shows, keyed as in English, the reference. */
export type TextKey = keyof typeof enJson;

/**
 * The texts of every language, English first. Parsed, not checked against English here: a
 * gap shows the English text at runtime, and the locale test fails on it
 * (`localeProblems`), as the credits' test does on a sound without a credit.
 */
export const locales: Record<Language, Locale> = {
  en: LocaleSchema.parse(enJson),
  de: LocaleSchema.parse(deJson),
  hes: LocaleSchema.parse(hesJson),
};
