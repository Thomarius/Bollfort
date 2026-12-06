import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { RulesetSchema } from './ruleset.js';
import { TerrainConfigSchema } from './terrain.js';
import { ArtConfigSchema } from './art.js';
import { AudioManifestSchema } from './audio.js';
import { ServerConfigSchema } from './server.js';
import { AiConfigSchema } from './ai.js';
import { TournamentConfigSchema } from './tournament.js';
import { CampaignConfigSchema } from './campaign.js';
import { MutatorsConfigSchema } from './mutators.js';
import { RoyaleConfigSchema } from './royale.js';
import { assertValidConfigBundle, type ConfigBundle } from './bundle.js';

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/**
 * Loads and validates the config bundle from a checkout's `config/` directory.
 * Use this on the server and in tools; the client imports the compiled-in defaults.
 */
export function loadConfigBundle(repoRoot: string): ConfigBundle {
  const dir = join(repoRoot, 'config');
  const bundle: ConfigBundle = {
    ruleset: RulesetSchema.parse(readJson(join(dir, 'ruleset.default.json'))),
    terrain: TerrainConfigSchema.parse(readJson(join(dir, 'terrain.default.json'))),
    art: ArtConfigSchema.parse(readJson(join(dir, 'art.default.json'))),
    audio: AudioManifestSchema.parse(readJson(join(dir, 'audio.manifest.json'))),
    server: ServerConfigSchema.parse(readJson(join(dir, 'server.default.json'))),
    ai: AiConfigSchema.parse(readJson(join(dir, 'ai.default.json'))),
    tournament: TournamentConfigSchema.parse(readJson(join(dir, 'tournament.default.json'))),
    campaign: CampaignConfigSchema.parse(readJson(join(dir, 'campaign.default.json'))),
    mutators: MutatorsConfigSchema.parse(readJson(join(dir, 'mutators.default.json'))),
    royale: RoyaleConfigSchema.parse(readJson(join(dir, 'royale.default.json'))),
  };
  assertValidConfigBundle(bundle);
  return bundle;
}
