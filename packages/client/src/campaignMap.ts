import type { CampaignConfig, CampaignLevelRules } from '@bollfort/config';
import { defaultConfigBundle } from '@bollfort/config';
import { campaignRuleset, levelSetup, type CampaignSave } from '@bollfort/campaign';
import { Terrain, generateCampaignTerrain } from '@bollfort/sim';

import { app } from './app.js';
import { sailRoute } from './campaignMotion.js';

/** The level's real map, small: land, sea and castles, from the seed it will be played on. */
export function drawMapPreview(rules: CampaignLevelRules, seed: number): void {
  const canvas = app!.querySelector<HTMLCanvasElement>('#campaign-map');
  if (canvas !== null) drawMapOn(canvas, rules, seed, 6);
}

/** A level's map on a canvas, `scale` pixels a tile (the campaign's graph draws them at 2). */
export function drawMapOn(
  canvas: HTMLCanvasElement,
  rules: CampaignLevelRules,
  seed: number,
  scale: number,
): void {
  const context = canvas.getContext('2d');
  if (context === null) return;
  const map = generateCampaignTerrain(rules, defaultConfigBundle.terrain, seed);
  canvas.width = map.width * scale;
  canvas.height = map.height * scale;
  for (let i = 0; i < map.terrain.length; i++) {
    const x = i % map.width;
    const y = Math.floor(i / map.width);
    const land = map.terrain[i] === Terrain.Land;
    context.fillStyle = land ? '#6f9a4f' : map.sea[i] === 1 ? '#25507a' : '#3a6f9c';
    context.fillRect(x * scale, y * scale, scale, scale);
  }
  context.fillStyle = '#c8283c';
  for (const castle of map.castles) {
    context.fillRect(castle.x * scale, castle.y * scale, castle.w * scale, castle.h * scale);
  }
}

/** Each stage's real map, small, from the seed it is played on (`levelSetup` at that stage). */
export function drawCampaignGraph(
  root: ParentNode,
  config: CampaignConfig,
  save: CampaignSave,
): void {
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas.path-map')) {
    const stage = Number(canvas.dataset['stage']);
    const setup = levelSetup(config, { ...save, stage });
    const rules = campaignRuleset(config, defaultConfigBundle.ruleset, setup)
      .campaign as CampaignLevelRules;
    drawMapOn(canvas, rules, setup.seed, 2);
  }
  // The ship on the route, sailed from the level last cleared to the next (a flourish, AN3).
  sailRoute(root, `${save.id}:${save.stage}`);
}
