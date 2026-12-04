/**
 * Steam's screenshots (STEAM.md §9.2): play as a player sees it — the piece in hand, the cannon's
 * ghost, the reticle, "You" in the bar — laid out at 1920 × 1080, Valve's least, and drawn at
 * twice the density, 3840 × 2160 (2026-12-04, the user's: the largest), at High graphics, across
 * the game's kinds of match, looks, phases, changes of look, special towers and the campaign. The person's seat is played by a bot
 * and shown as a person plays it (`&autopilot=1`, `client/src/autopilot.ts`); the corner's buttons
 * are left out (`&clean=1`). A contact sheet to choose from.
 *
 *   npm run dev -w @bollfort/client                         # in another terminal
 *   npm run shots -w @bollfort/storeart -- [outdir] [shot…]
 *   npm run shots -w @bollfort/storeart -- [outdir] final   # the chosen ten, numbered in
 *                                                           # Steam's order into assets/store/screenshots
 *
 * SHOT_SCALE sets the density: 2 unless said, 1 for a quick look at 1920 × 1080.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium, type Page } from 'playwright';

const BASE = process.env['BASE'] ?? 'http://localhost:5173';
const OUT = resolve(process.argv[2] ?? '/tmp/screenshots');
const SCALE = Number(process.env['SHOT_SCALE'] ?? 2);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/**
 * The screenshots on the store, in Steam's order (2026-12-04, the user's): the eight of
 * 2026-11-04 again, now at High and 3840 × 2160, and the campaign's two added, its fleet third
 * so it is in the store's first row, its grunts later. `final` makes these and numbers them.
 */
const FINAL = [
  'wipe-cyberpunk',
  'combat-noir',
  'campaign-fleet',
  'zoom-sakura-build',
  'tower-lightning',
  'late-eight-oktoberfest',
  'campaign-grunts',
  'tower-bertha',
  'tower-laser',
  'zoom-christmas-cannons',
];
const FINAL_RUN = process.argv[3] === 'final';
const ONLY = FINAL_RUN ? FINAL : process.argv.slice(3);

/**
 * High graphics, the bloom on: a fresh browser has no setting saved, and the game carries one
 * over from the two it replaced — Medium, with none of them there. The first screenshots were
 * taken so, Cyberpunk's change of look without its glow, as the first trailer was (2026-12-04).
 */
const HIGH_GRAPHICS = `(() => {
  try { localStorage.setItem('bollfort.graphics', 'high'); } catch {}
})();`;

interface Shot {
  name: string;
  /** What it shows, for the contact sheet. */
  note: string;
  params: Record<string, string>;
  /** How long to let it play after the board is up. */
  waitMs: number;
  /** Or a moment to wait for, then take it. */
  when?: (page: Page) => Promise<void>;
  /**
   * Taken again, a moment later, while its picture shows Cartoon's film scratch (`drawFilm` in
   * `cartoon.ts`): part of the reel in motion, in a still it reads as a flaw (2026-12-04).
   */
  noScratch?: boolean;
}

/**
 * Whether a picture shows a film scratch: paper at 45% drawn top to bottom over everything, so a
 * column lighter than the columns a few pixels to either side in nearly every row where the
 * ground is not paper already. Read in the page, which decodes the PNG. Measured on the ten
 * store screenshots (2026-12-04): the scratched one 0.94 of such rows, the most of any other
 * 0.62 (Mythos's board frame); the line drawn at 0.8.
 */
async function scratched(page: Page, png: Buffer): Promise<boolean> {
  return page.evaluate(
    async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const { width, height } = image;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, width, height).data;
      // Each pixel's lightness, its three channels summed. Not a helper function: tsx names
      // functions with an `__name` of its own, which the page has not got.
      const lightness = new Uint16Array(width * height);
      for (let i = 0; i < lightness.length; i++) {
        lightness[i] = (data[i * 4] ?? 0) + (data[i * 4 + 1] ?? 0) + (data[i * 4 + 2] ?? 0);
      }
      const side = 6;
      // Paper, where a scratch does not show: all three channels near white.
      const paper = 690;
      for (let x = side; x < width - side; x++) {
        let seen = 0;
        let lighter = 0;
        for (let y = 0; y < height; y += 2) {
          const at = y * width + x;
          const left = lightness[at - side] ?? 0;
          const right = lightness[at + side] ?? 0;
          if (left > paper || right > paper) continue;
          seen++;
          if ((lightness[at] ?? 0) > Math.max(left, right) + 30) lighter++;
        }
        // At least a quarter of the height where it could show, so a sliver of sea decides nothing.
        if (seen > height / 2 / 4 && lighter / seen >= 0.8) return true;
      }
      return false;
    },
    `data:image/png;base64,${png.toString('base64')}`,
  );
}

/** The person's seat resting on a move: a piece in hand on its spot, a castle about to be chosen. */
function resting(kind: string, afterMs = 0) {
  return async (page: Page): Promise<void> => {
    await page.waitForTimeout(afterMs);
    await page.waitForFunction(
      (k) => document.documentElement.dataset['autopilot'] === `resting:${k}`,
      kind,
      { timeout: 120_000, polling: 16 },
    );
  };
}

/**
 * A tower's effect as it fires — `lightning`, `laser`, `wave`, `biggest` (its crater) — marked on
 * the page by the match screen (`data-effect`), then `delayMs` for it to show at its fullest.
 */
function effect(kind: string, delayMs: number, afterMs = 0) {
  return async (page: Page): Promise<void> => {
    await page.waitForTimeout(afterMs);
    const before = await page.evaluate(() =>
      Number(document.documentElement.dataset['effects'] ?? 0),
    );
    await page.waitForFunction(
      ([k, n]) =>
        document.documentElement.dataset['effect'] === k &&
        Number(document.documentElement.dataset['effects'] ?? 0) > (n as number),
      [kind, before] as const,
      { timeout: 150_000, polling: 8 },
    );
    await page.waitForTimeout(delayMs);
  };
}

/** The announcement's banner halfway down: the change of look half done. */
async function midWipe(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const banner = document.querySelector('.phase-call');
      if (banner === null) return false;
      const box = banner.getBoundingClientRect();
      const middle = box.top + box.height / 2;
      return middle > innerHeight * 0.42 && middle < innerHeight * 0.58;
    },
    null,
    { timeout: 120_000, polling: 16 },
  );
}

/**
 * A two-player match from a cannon phase deep in, special towers on: the tower bought there and
 * fired in the combat after. Jumped straight into a combat, no tower was bought on the way and
 * none fired (2026-11-04).
 */
const DUEL_TOWERS = { players: '2', snapshot: 'cannon_place', round: '4', specials: '1' };

/**
 * A campaign level alone (`?campaign=1`, docs/CAMPAIGN.md), on Normal, fast-forwarded into the
 * combat of a round, as the trailer films it: `level` here is the campaign's level, not the bots'.
 */
function campaign(level: number, round: number): Record<string, string> {
  return {
    campaign: '1',
    level: String(level),
    difficulty: 'normal',
    snapshot: 'combat',
    round: String(round),
  };
}

const SHOTS: Shot[] = [
  // The user's favourites of the first round, kept (2026-11-04).
  {
    name: 'wipe-cyberpunk',
    note: 'The change of look: Medieval giving way to Cyberpunk under "Fire!"',
    params: {
      players: '4',
      snapshot: 'cannon_place',
      round: '2',
      buildStyle: 'pixel',
      combatStyle: 'cyberpunk',
    },
    waitMs: 0,
    when: midWipe,
  },
  {
    name: 'combat-noir',
    note: 'Combat, two players, Noir',
    params: { players: '2', snapshot: 'combat', round: '4', style: 'noir' },
    waitMs: 7000,
  },
  // Two players, late: big castles, much destruction, every tile large.
  {
    name: 'duel-medieval-late',
    note: 'Two players, round 7, Medieval: big castles under fire',
    params: { players: '2', snapshot: 'combat', round: '7', style: 'pixel' },
    waitMs: 8000,
  },
  {
    name: 'duel-pirates-build',
    note: 'Two players, round 6, Pirates: rebuilding after a barrage, a piece in hand',
    params: { players: '2', snapshot: 'build', round: '6', style: 'pirates' },
    waitMs: 0,
    when: resting('place_piece', 4000),
  },
  {
    name: 'wipe-duel-mythos',
    note: 'Two players, round 5: Medieval giving way to Mythos under "Fire!"',
    params: {
      players: '2',
      snapshot: 'cannon_place',
      round: '5',
      buildStyle: 'pixel',
      combatStyle: 'mythology',
    },
    waitMs: 0,
    when: midWipe,
  },
  // Close up on the player's own island.
  {
    name: 'zoom-sakura-build',
    note: 'Close up, round 5, Sakura: a piece in hand by the castle',
    params: {
      players: '4',
      snapshot: 'build',
      round: '5',
      style: 'sakura',
      cameraZoom: '1.9',
      cameraOn: 'you',
    },
    waitMs: 0,
    when: resting('place_piece', 5000),
  },
  {
    name: 'zoom-christmas-cannons',
    note: 'Close up, round 4, Christmas: placing cannons',
    params: {
      players: '4',
      snapshot: 'cannon_place',
      round: '4',
      style: 'christmas',
      cameraZoom: '1.9',
      cameraOn: 'you',
    },
    waitMs: 0,
    when: resting('place_cannon', 1500),
  },
  {
    name: 'zoom-medieval-combat',
    note: 'Close up between two rivals, round 6, Medieval: walls breaking',
    params: {
      players: '4',
      snapshot: 'combat',
      round: '6',
      style: 'pixel',
      cameraZoom: '1.7',
      cameraOn: 'duel',
    },
    waitMs: 6000,
  },
  // The towers' effects, caught as they fire.
  {
    name: 'tower-lightning',
    note: "The Lightning Tower's chain strike, Cyberpunk",
    params: { ...DUEL_TOWERS, style: 'cyberpunk', tower: 'lightning2' },
    waitMs: 0,
    when: effect('lightning', 60),
  },
  {
    name: 'tower-subwoofer',
    note: "The Subwoofer's wave, Anime",
    params: { ...DUEL_TOWERS, style: 'anime', tower: 'subwoofer2' },
    waitMs: 0,
    when: effect('wave', 450),
  },
  {
    name: 'tower-bertha',
    note: "The Biggest Bertha's explosion, Halloween",
    params: { ...DUEL_TOWERS, style: 'halloween', tower: 'biggest2' },
    waitMs: 0,
    when: effect('biggest', 120),
  },
  {
    name: 'tower-laser',
    note: "The Laser Tower's beam, Electric",
    // Seed 3, as the trailer's: on seed 7 the person's seat never buys its laser (2026-12-04).
    params: { ...DUEL_TOWERS, style: 'electric', tower: 'laser2', seed: '3' },
    waitMs: 0,
    when: effect('laser', 40),
  },
  // Many players, late.
  {
    name: 'late-eight-oktoberfest',
    note: 'Eight players, round 7, Oktoberfest',
    params: { players: '8', snapshot: 'combat', round: '7', style: 'oktoberfest' },
    waitMs: 7000,
  },
  // The campaign (2026-12-04): one person against the fleet, on the level's own coast, in the
  // trailer's levels and styles.
  {
    name: 'campaign-fleet',
    note: 'Campaign, level 4, Mythos: the fleet sailing in and firing on the coast',
    params: { ...campaign(4, 3), style: 'mythology' },
    waitMs: 4000,
  },
  {
    name: 'campaign-grunts',
    note: 'Campaign, level 5, Cartoon: grunts ashore, smashing a wall',
    // Cartoon, at a wall smashed (2026-12-04): in the trailer's Night, caught as they landed, they
    // were a few dark red dots on dark grass under "Rebuild your walls"; close up, the camera,
    // which follows the castle and not them, showed an empty field. Cartoon's are outlined on
    // pale ground, and no other screenshot is in it.
    params: { ...campaign(5, 2), style: 'cartoon' },
    waitMs: 0,
    when: effect('smashed', 200),
    noScratch: true,
  },
  {
    name: 'teams-pirates',
    note: 'Eight players in teams of two, Pirates, combat',
    params: { players: '8', teams: '2', snapshot: 'combat', round: '2', style: 'pirates' },
    waitMs: 7000,
  },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist'],
});
const made: Shot[] = [];
for (const shot of SHOTS) {
  if (ONLY.length > 0 && !ONLY.includes(shot.name)) continue;
  console.log(shot.name);
  const q = new URLSearchParams({
    autostart: '1',
    autopilot: '1',
    clean: '1',
    level: '7',
    seed: '7',
    lang: 'en',
    ...shot.params,
  });
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: SCALE,
  });
  await page.addInitScript(HIGH_GRAPHICS);
  page.on('pageerror', (e) => console.error(`  page error: ${e.message}`));
  await page.goto(`${BASE}/?${q}`);
  await page.waitForSelector('#stage', { timeout: 60_000 });
  // A moment never caught — an effect nobody fired in time — is taken as it stands, and said.
  if (shot.when)
    await shot
      .when(page)
      .catch((e: Error) => console.error(`  not caught: ${e.message.split('\n')[0]}`));
  else await page.waitForTimeout(shot.waitMs);
  let picture = await page.screenshot();
  // A scratch lasts under a second and comes every few: a few tries, a quarter second apart.
  for (let tries = 0; shot.noScratch === true && tries < 12; tries++) {
    if (!(await scratched(page, picture))) break;
    console.log('  a film scratch: taken again');
    await page.waitForTimeout(250);
    picture = await page.screenshot();
  }
  writeFileSync(join(OUT, `${shot.name}.png`), picture);
  await page.close();
  made.push(shot);
}
await browser.close();

// Every screenshot in the folder, a partial run's with the rest.
const shown = SHOTS.filter((s) => existsSync(join(OUT, `${s.name}.png`)));
writeFileSync(
  join(OUT, 'index.html'),
  `<!doctype html><meta charset="utf-8"><title>Bollfort screenshots</title><style>
body{font:14px system-ui,sans-serif;background:#1b1e25;color:#e8e8ea;margin:24px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(560px,1fr));gap:20px}
figure{margin:0}img{width:100%;display:block}figcaption{color:#9aa0ab;margin-top:6px}</style>
<h1>Bollfort — screenshot candidates (${1920 * SCALE} × ${1080 * SCALE})</h1><div class="grid">${shown
    .map(
      (s) =>
        `<figure><a href="${s.name}.png"><img src="${s.name}.png"></a><figcaption><b>${s.name}</b> — ${s.note}</figcaption></figure>`,
    )
    .join('')}</div>`,
);
console.log(`\n${made.length} screenshots and index.html in ${OUT}`);

// The chosen ten, numbered, in place of what the store's folder held: only once all ten are made.
if (FINAL_RUN) {
  const missing = FINAL.filter((name) => !existsSync(join(OUT, `${name}.png`)));
  if (missing.length > 0) {
    throw new Error(`not made, so the store's folder is left as it was: ${missing.join(', ')}`);
  }
  const store = join(ROOT, 'assets', 'store', 'screenshots');
  for (const old of readdirSync(store)) if (old.endsWith('.png')) rmSync(join(store, old));
  FINAL.forEach((name, i) => {
    const numbered = `${String(i + 1).padStart(2, '0')}-${name}.png`;
    copyFileSync(join(OUT, `${name}.png`), join(store, numbered));
  });
  console.log(`the ${FINAL.length} numbered into ${store}`);
}
