import {
  defaultArtConfig,
  type ArtConfig,
  type ArtStyle,
  type SpecialKind,
} from '@bollfort/config';
import { firesItself, strikesOnFiring, type MatchState, type Ship, type Shot } from '@bollfort/sim';
import {
  BlurFilter,
  Application,
  BigPool,
  Container,
  Graphics,
  Rectangle,
  RenderTexture,
  type Texture,
} from 'pixi.js';
// The text pipe, registered before any renderer starts: Pixi registers it as `Text` is first
// imported, which is now as a style using it is fetched (`StyleDefinition.theme`), after the renderer
// was made — and that renderer, without the pipe, threw at the first text it drew (ARCHIVE 15zf).
import 'pixi.js/text';

import { fitBoard, placeShot, type CameraShot, type FittedView } from '../camera.js';
import type { DrainWash, SealGlow } from '../seal.js';
import type { Look } from '../transition.js';
import { clearDrawn } from './clearDrawn.js';
import { withDrawBudget } from './islandParts.js';
import { StripContainer } from './terrainStrips.js';
import { bloomWanted, renderResolution } from '../graphics.js';

import { styleDefinition } from '../styles/registry.js';
import type { ThemeMaker } from '../styles/definition.js';
import { release } from './release.js';
import { FortifiedDisplay } from './fortified.js';
import { Flourishes, type TowerLanding } from './flourishes.js';
import { drawEmblem, badgeCentre, TowerMarks } from './towerMarks.js';
import { SeaMarks } from './seaMarks.js';
import { CampaignMarks, FleetLayer, fleetShotsAsShots, minesAsShots } from './campaignMarks.js';
import { DroneMarks } from './drones.js';
import {
  hex,
  playerColour,
  type Celebration,
  type Choice,
  type Cell,
  type Debris,
  type Ghost,
  type Pace,
  type Theme,
  type ThemeLayers,
  type ViewTransform,
} from './theme.js';
import { shakeScale } from '../displaySettings.js';

export type { Ghost, Theme, ViewTransform } from './theme.js';

const loaded = new Map<ArtStyle, Promise<ThemeMaker>>();

/** A style's module, fetched once; asked again, the same. A failed fetch may be asked again. */
export function loadStyle(style: ArtStyle): Promise<ThemeMaker> {
  let maker = loaded.get(style);
  if (maker === undefined) {
    maker = styleDefinition(style).theme();
    loaded.set(style, maker);
    maker.catch(() => loaded.delete(style));
  }
  return maker;
}

/** A theme in `style`, its module fetched first if it has not been. */
export async function createTheme(style: ArtStyle, seed = 1): Promise<Theme> {
  return (await loadStyle(style))(seed);
}

/** One look: the theme that draws it, and the art in that theme's own colours. */
export interface SceneLook {
  theme: Theme;
  art: ArtConfig;
}

/** A theme and the layer stack it owns, under one root so it can be masked whole. */
interface Slot {
  theme: Theme;
  art: ArtConfig;
  root: Container;
  /**
   * The look's sea, filling the window behind the board. The canvas has one background
   * colour, and a look with a sea of its own would otherwise sit in the other's frame —
   * during a wipe, half in each.
   */
  backdrop: Graphics;
  layers: ThemeLayers;
  /**
   * Screen-space rectangle this look is confined to during a wipe, where there is no scissor
   * to confine it (`render`): a renderer that is not WebGL's.
   */
  mask: Graphics;
  /** The campaign's ships and grunts in this look, the top of its root (`FleetLayer`). */
  fleet: FleetLayer;
  /**
   * The Drone Towers' drones and missiles in this look, put into the towers' layer while it is on
   * screen (`applyVisibility`), where they stay between the emblems and the waves.
   */
  drones: DroneMarks;
  /**
   * The layers that changed while it was hidden, to be redrawn before it is shown. By
   * layer, since terrain changes only with the window and is each style's dearest drawing:
   * redrawn at every wipe, it was most of a frame of 100 ms as Opera came into view.
   */
  stale: Set<BoardLayer>;
  /**
   * What of its board is still to be rendered once offscreen before it is seen, as paths
   * from a board layer down to one island's drawing (`warmChain`), while it is primed.
   */
  warming: Container[][];
  /** Whether its effects have been drawn and rendered once, unseen (`prime`). */
  effectsPrimed: boolean;
  /**
   * The board and fit its terrain was drawn for in advance, a battle royale's next board
   * (`prepareSpare`), so its swapping in does not draw it again; null for any other drawing.
   */
  terrainKey?: string | null;
}

/**
 * A frame's share of a look made over frames: half of one at 60 Hz, the match's own drawing
 * taking the rest.
 */
const SHARE_MS = 8;

/** Waits for the next frame once `SHARE_MS` of work has been done in this one. */
function pacer(): Pace {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < SHARE_MS) return;
    await new Promise((done) => requestAnimationFrame(done));
    since = performance.now();
  };
}

/**
 * A frame's share of readying the look the next banner brings, in the pause before it
 * (`prime`): the frame's own drawing is light then, nothing moving on the board.
 */
const PRIME_MS = 6;

/** The layers a look draws from the board, as against its effects drawn every frame. */
const BOARD_LAYERS = ['terrain', 'territory', 'structures'] as const;
type BoardLayer = (typeof BOARD_LAYERS)[number];

function newLayers(): ThemeLayers {
  return {
    // Named for the frame-time readout, which says which layer's drawing is rebuilt.
    // The board's layers are render groups of their own: in Pixi 8.21 any drawing redrawn
    // rebuilds its group's whole draw list, and the effects redraw something nearly every
    // frame, which rebuilt the terrain's strips and every island's walls with them (PLAN §11
    // item 3, P4). The effects and overlay stay in the look's own group, whose list is then
    // theirs and three references.
    terrain: new Container({ label: 'terrain', isRenderGroup: true }),
    territory: new Container({ label: 'territory', isRenderGroup: true }),
    structures: new Container({ label: 'structures', isRenderGroup: true }),
    effects: new Container({ label: 'effects' }),
    overlay: new Container({ label: 'overlay' }),
  };
}

/** Nothing to point out: for the look that is leaving, whose overlay must not linger. */
const NO_GHOST: Ghost = {
  tile: null,
  cells: [],
  valid: false,
  footprint: null,
  selectable: [],
  unsealed: [],
  aiming: false,
};

/** Which looks are on screen this frame, and where the line between them is. */
export interface LookFrame {
  /** The look below the banner, which is leaving. */
  from: Look;
  /** The look above it, which is arriving — the only one outside a banner. */
  to: Look;
  /** The banner's centre in screen pixels, or null when no wipe is under way. */
  lineY: number | null;
}

/**
 * The scene owns everything that does not depend on how the game looks: the Pixi
 * application, the layer stacks, the camera fit, and the mapping from screen to tile.
 * Painting is delegated entirely to the themes.
 *
 * There are two looks, one for building and one for combat (see `transition.ts`), and
 * both themes stay alive for the whole match, each in its own layer stack: the pixel
 * style empties its layers with `removeChildren()`, which would take the other style's
 * graphics with it if they shared. Outside a banner only the current look is visible
 * and drawn; the other is marked stale on every change and redrawn in full as a wipe
 * reveals it, so keeping two costs nothing between banners. The same style for both
 * looks is one slot, and a wipe then changes nothing.
 */

/**
 * `&shake=` (dev only): the screen's shake as a share of its reach, for the trailer's versions
 * (STEAM.md §9.2) — `0` none, `0.5` half as far over the same time — over the player's Screen
 * shake; absent or invalid, the setting's. Motion: Reduced would also stop the trailer camera's
 * moves, so it is not used for this.
 */
const SHAKE_PARAM = ((): number | null => {
  const raw = new URLSearchParams(globalThis.location?.search ?? '').get('shake');
  const value = raw === null || raw === '' ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
})();

const shakeReach = (): number => SHAKE_PARAM ?? shakeScale();

export class Scene {
  readonly app = new Application();

  private slots!: Record<Look, Slot>;
  private art: ArtConfig = defaultArtConfig;
  private view: ViewTransform = {
    tile: 8,
    originX: 0,
    originY: 0,
    width: 0,
    height: 0,
    top: 0,
  };
  private shown: LookFrame = { from: 'build', to: 'build', lineY: null };
  /** The looks being prepared for their next banners, and whether each is ready. */
  private pending: Partial<Record<Look, { slot: Slot; ready: boolean }>> = {};
  /** Counts changes of looks from the pause menu, which a preparation under way gives way to. */
  private generation = 0;
  /**
   * A battle royale's looks for its next board (docs/BATTLE_ROYALE.md §6.2), made a little each
   * frame before that board exists — in its players' colours, its terrain drawn and rendered once
   * — so that the swap puts them in at once (`useSpare`) rather than making them in one frame.
   */
  private spare: { key: string; slots: Record<Look, Slot>; ready: boolean } | null = null;
  /** Changes of the spare's making, a newer one giving the older up. */
  private spareRuns = 0;
  /**
   * The sea laid over everything but the player's island as a battle royale's boards swap
   * (§6.2), its neighbours faded out before and in after; under the flourishes.
   */
  private readonly veil = new Graphics();
  /**
   * Whether the scene has been taken down. A look made in the background over frames
   * (`prepare`) outlives the frame loop: with Random looks it can still be going when a match
   * ends, and one going on into the destroyed renderer was the error a tournament's last
   * Continue met (ARCHIVE 12zo).
   */
  private destroyed = false;

  /**
   * Both looks' roots, under the camera (`camera.ts`): scaled and moved together as it
   * zooms. The wipe's masks stay on the stage outside it, since the banner's line is in
   * screen space whatever the camera does.
   */
  private readonly cameraRoot = new Container();
  /**
   * The special towers' emblems and effects, one layer over both looks (`towerMarks.ts`),
   * kept last under the camera as looks come and go.
   */
  private readonly towers = new TowerMarks();
  /** A campaign's Sea mines and ships' health (CAMPAIGN §10.1), over both looks. */
  private readonly sea = new SeaMarks();
  /**
   * A campaign's ships and grunts as they move, shared by both looks; each look draws them in
   * its own `FleetLayer`, so a wipe changes their style only as its banner passes over them.
   */
  private readonly campaign = new CampaignMarks();
  /** The Fortified Towers as the styles draw them: wall with small guns on top. */
  private readonly fortified = new FortifiedDisplay();
  /**
   * The flourishes over every look (PLAN §11 item 15, `flourishes.ts`): its board layer last
   * under the camera, its screen layer over everything on the stage.
   */
  readonly flourishes = new Flourishes(defaultArtConfig.effects.flourishes);
  /** The camera as applied: zoom, and the screen offset of the board under it. */
  private camera = { zoom: 1, x: 0, y: 0 };

  /** The last board drawn, so a stale look can be brought up to date as it is revealed. */
  private board: {
    state: MatchState | null;
    territory: Record<Look, Uint8Array> | null;
    structures: MatchState | null;
  } = { state: null, territory: null, structures: null };

  /** `art` is the shared art, for what no look restyles: the shake. */
  async init(
    canvas: HTMLCanvasElement,
    looks: Record<Look, SceneLook>,
    art: ArtConfig = defaultArtConfig,
  ): Promise<void> {
    this.art = art;
    await this.app.init({
      canvas,
      // Under the looks' own backdrops, and only ever seen before the first is drawn.
      background: hex(looks.build.art.palette.waterMid),
      antialias: false,
      // The screen's density, or 1 when the player chose Fast (`sharpness.ts`).
      resolution: renderResolution(),
      autoDensity: true,
      width: globalThis.innerWidth,
      height: globalThis.innerHeight,
    });
    this.app.ticker.autoStart = false;
    this.app.ticker.stop();
    this.app.stage.addChild(this.cameraRoot);
    this.cameraRoot.addChild(this.towers.root);
    this.towers.root.addChild(this.sea.root);
    this.cameraRoot.addChild(this.veil);
    this.cameraRoot.addChild(this.flourishes.board);
    this.app.stage.addChild(this.flourishes.screen);

    const build = await this.slotFor(looks.build);
    const combat = looks.combat === looks.build ? build : await this.slotFor(looks.combat);
    this.slots = { build, combat };
    this.applyVisibility();
  }

  /**
   * Changes the looks mid-match, from the pause menu (ARCHIVE 12b): the old themes are
   * thrown away and the new ones drawn from the board as it last stood, so nothing is lost
   * but what was in flight in the old ones' effects.
   */
  async replaceLooks(looks: Record<Look, SceneLook>): Promise<void> {
    // The new looks are made before the old go, since frames go on being drawn while
    // they are. A look being prepared is for the old ones' rotation, and goes with them.
    if (this.destroyed) return;
    const generation = ++this.generation;
    const build = await this.slotFor(looks.build);
    const combat = looks.combat === looks.build ? build : await this.slotFor(looks.combat);
    if (generation !== this.generation) {
      if (!this.destroyed) for (const slot of new Set([build, combat])) this.drop(slot);
      return;
    }
    const old = this.all();
    this.pending = {};
    this.dropParked();
    this.slots = { build, combat };
    for (const slot of old) this.drop(slot);
    for (const slot of this.all()) {
      this.paintBackdrop(slot);
      this.refresh(slot);
    }
    this.applyVisibility();
    this.warmUp();
  }

  /**
   * Throws a look away, and what Pixi kept of it for reuse. Its pools of batches hold their
   * last batcher's buffers until reused, several megabytes each, and a look's drawing is
   * far larger than the next one's reuse: they grew about 45 MB a pass through the styles
   * until emptied (PLAN 11.23). Only free items go, so whatever is still drawing keeps its.
   */
  private drop(slot: Slot): void {
    // Through the flourishes, which keep any a cannon falling or a gun flying still shows.
    this.flourishes.release(this.gunTextures.get(slot.theme)?.values() ?? []);
    this.gunTextures.delete(slot.theme);
    slot.theme.destroy();
    slot.fleet.destroy();
    slot.drones.destroy();
    release(slot.root);
    slot.mask.destroy();
    BigPool.clear();
  }

  /**
   * Makes the look `look` takes at its next banner (PLAN 11.23), hidden, over frames where
   * `gradual` — the theme, each layer of the board, then a first render of each thing in
   * them, a frame's share at a time (`pacer`) — since a look made in one frame is 75 to
   * 295 ms at eight players. It goes on screen once the look it replaces is out of sight
   * (`showLooks`); until then the old one is shown again, so a look not ready in time
   * costs only the change.
   */
  async prepare(look: Look, next: SceneLook, gradual = true): Promise<void> {
    // A match's next looks are made one after another, and the second can be asked for
    // after the first has seen the scene go (a guest's screen, a tournament's next match).
    if (this.destroyed) return;
    const generation = this.generation;
    const pace = gradual ? pacer() : undefined;
    const slot = await this.slotFor(next, pace);
    if (generation !== this.generation) {
      if (!this.destroyed) this.drop(slot);
      return;
    }
    const replaced = this.pending[look];
    // Kept up to date from now on, as every slot is: a change marks a layer stale.
    this.pending[look] = { slot, ready: false };
    if (replaced !== undefined) this.drop(replaced.slot);
    this.paintBackdrop(slot);
    // Whether it is still wanted: a change of looks, or a newer preparation, drops it.
    const wanted = async (): Promise<boolean> => {
      await pace?.();
      return generation === this.generation && this.pending[look]?.slot === slot;
    };
    // A layer a frame's share at a time, islands left for the next frame once it is spent:
    // a whole layer at once overran its share by up to 80 ms (ARCHIVE 12zm).
    for (const layer of BOARD_LAYERS) {
      do {
        if (!(await wanted())) return;
      } while (!this.refresh(slot, layer, SHARE_MS));
    }
    // Then its first render, an island's drawing at a time, as against a whole layer of
    // every island's, up to 56 ms.
    for (const chain of this.warmChains(slot)) {
      if (!(await wanted())) return;
      this.warmChain(slot, chain);
    }
    if (!(await wanted())) return;
    this.renderOffscreen(slot.root);
    const entry = this.pending[look];
    if (entry?.slot === slot) entry.ready = true;
  }

  /** Puts a prepared look in place of one out of sight, and throws the old away. */
  private promote(): void {
    for (const look of ['build', 'combat'] as const) {
      const entry = this.pending[look];
      if (entry === undefined || !entry.ready) continue;
      const old = this.slots[look];
      if (this.isVisible(old)) continue;
      delete this.pending[look];
      this.slots = { ...this.slots, [look]: entry.slot };
      const other = look === 'build' ? 'combat' : 'build';
      if (this.slots[other] !== old) this.drop(old);
    }
  }

  private async slotFor({ theme, art }: SceneLook, pace?: Pace): Promise<Slot> {
    const layers = newLayers();
    // A render group, so that a wipe's two passes (`render`), each hiding one look, rebuild
    // only the stage's short list of looks rather than every drawing in both.
    const root = new Container({ isRenderGroup: true });
    const backdrop = new Graphics();
    // The fleet over everything of the look's, Night's darkness included, which its ships are
    // tinted for (`FleetLook.tint`).
    const fleet = new FleetLayer();
    root.addChild(
      backdrop,
      layers.terrain,
      layers.territory,
      layers.structures,
      layers.effects,
      layers.overlay,
      fleet.root,
    );
    // Out of sight, and off the stage, until shown (`applyVisibility`).
    root.visible = false;
    const mask = new Graphics();
    // Masks live on the stage, so the shake moves them with the board, but outside the
    // camera, whose zoom must not move the banner's line. The root itself goes under the
    // camera only once shown (`applyVisibility`).
    // Not into a scene taken down while a look was being made: its stage is gone. The caller
    // finds its generation over and lets the look go.
    if (!this.destroyed) this.app.stage.addChild(mask);
    await theme.init(layers, art, pace);
    // A new look has drawn nothing yet.
    return {
      theme,
      art,
      root,
      backdrop,
      layers,
      mask,
      fleet,
      drones: new DroneMarks(),
      stale: new Set(BOARD_LAYERS),
      warming: [],
      effectsPrimed: false,
    };
  }

  /** The styles in use, one per look. */
  get styles(): Record<Look, ArtStyle> {
    return { build: this.slots.build.theme.id, combat: this.slots.combat.theme.id };
  }

  /** The distinct slots currently on screen. */
  private visible(): Slot[] {
    const to = this.slots[this.shown.to];
    const from = this.slots[this.shown.from];
    return this.shown.lineY === null || from === to ? [to] : [to, from];
  }

  private isVisible(slot: Slot): boolean {
    return this.visible().includes(slot);
  }

  /** Every distinct slot, whether shown or not, and any being prepared. */
  private all(): Slot[] {
    const slots = new Set([this.slots.build, this.slots.combat]);
    for (const entry of Object.values(this.pending)) slots.add(entry.slot);
    return [...slots];
  }

  /**
   * Chooses what is on screen: one look, or two split at the banner's line — the
   * arriving look above it, the leaving one below. A look coming into view after
   * changes it missed is redrawn first.
   */
  showLooks(frame: LookFrame): void {
    this.shown = frame;
    this.promote();
    for (const slot of this.visible()) {
      if (slot.stale.size > 0) this.refresh(slot);
    }
    this.applyVisibility();
  }

  /** The banner's line between two looks on screen, kept near the window, or null for one. */
  private splitLine(): number | null {
    const split = this.visible().length > 1 ? this.shown.lineY : null;
    // Generous margins either side, so the shake never shows an edge.
    return split === null ? null : Math.max(-64, Math.min(this.app.screen.height + 64, split));
  }

  /** WebGL's context, for the scissor a wipe is cut with; undefined under another renderer. */
  private gl(): WebGL2RenderingContext | undefined {
    return (this.app.renderer as { gl?: WebGL2RenderingContext }).gl;
  }

  private applyVisibility(): void {
    const visible = this.visible();
    const line = this.splitLine();
    // Cut by the scissor in `render` where there is one, so no mask is drawn.
    const masked = line !== null && this.gl() === undefined;
    // In CSS pixels, as everything on the stage is. Pixi v8's `renderer.width` already is:
    // dividing it by the resolution, as once here, left the masks covering half the window
    // on a high-density screen, so neither look was drawn beyond them until the wipe ended.
    const { width, height } = this.app.screen;
    for (const slot of this.all()) {
      slot.root.visible = visible.includes(slot);
      // A look out of sight is off the stage, not only hidden: Pixi updates every render group
      // on the stage at each render, visible or not, and skips only drawing it. A look being
      // made in the background was so cut into triangles and its draw list built in the game's
      // own frame, outside its share, up to 168 ms of one, and the warming found it done
      // (PLAN §11 item 3, P1). Off the stage it is rendered only by the warming.
      if (slot.root.visible && slot.root.parent !== this.cameraRoot) {
        // Under the towers' marks, which stay over every look.
        this.cameraRoot.addChildAt(slot.root, this.cameraRoot.getChildIndex(this.towers.root));
      } else if (!slot.root.visible && slot.root.parent !== null) {
        slot.root.parent.removeChild(slot.root);
      }
      // Its drones in the towers' layer while it is on screen, cut at the line by the scissor
      // with the look (`render`). A mask cuts only the look's root, so without the scissor only
      // the arriving look's drones are shown, over both.
      const drones = slot.root.visible && (!masked || slot === this.slots[this.shown.to]);
      if (drones) this.towers.droneLayer.addChild(slot.drones.root);
      else slot.drones.root.removeFromParent();
      clearDrawn(slot.mask);
      if (!masked || line === null || !slot.root.visible) {
        slot.root.mask = null;
        continue;
      }
      if (slot === this.slots[this.shown.to]) slot.mask.rect(-64, -64, width + 128, line + 64);
      else slot.mask.rect(-64, line, width + 128, height + 64 - line);
      slot.mask.fill({ color: 0xffffff });
      slot.root.mask = slot.mask;
    }
  }

  /**
   * Brings a look up to date with the last board drawn: every layer, or one. Given `budgetMs`,
   * islands are drawn only until it is spent (`withDrawBudget`), and a layer with islands
   * left stays stale for the next call to finish. False only when the budget cut one short.
   */
  private refresh(slot: Slot, only?: BoardLayer, budgetMs?: number): boolean {
    const { state, territory, structures } = this.board;
    const due = (layer: BoardLayer): boolean =>
      slot.stale.has(layer) && (only === undefined || only === layer);
    // Only a layer the budget cut short is unfinished: one with no board to draw yet stays
    // stale for whenever there is one, as ever, and must not hold a caller in a loop.
    let finished = true;
    const draw = (layer: BoardLayer, paint: () => void): void => {
      const done = budgetMs === undefined ? (paint(), true) : withDrawBudget(budgetMs, paint);
      if (done) slot.stale.delete(layer);
      else finished = false;
    };
    if (state !== null && due('terrain')) {
      draw('terrain', () => slot.theme.drawTerrain(state, this.view));
    }
    if (state !== null && territory !== null && due('territory')) {
      draw('territory', () =>
        slot.theme.drawTerritory({ ...state, territory: territory[this.lookOf(slot)] }, this.view),
      );
    }
    if (structures !== null && due('structures')) {
      draw('structures', () => slot.theme.drawStructures(structures, this.view));
    }
    return finished;
  }

  /**
   * Readies the look the next banner brings while it is still hidden, in the pause before
   * the banner (ARCHIVE 12zm): its stale layers drawn and its new drawing rendered offscreen
   * once, a frame's share at a time, so the frame the line first reveals it has nothing
   * left to do. That frame redrew every stale layer at once and cut it all into triangles:
   * 33 to 50 ms with chosen looks, 83 to 100 with Random. A board changing again after
   * this is drawn again as the look comes into view, as before.
   */
  prime(look: Look): void {
    const slot = this.slots[look];
    if (this.isVisible(slot)) return;
    const until = performance.now() + PRIME_MS;
    for (const layer of BOARD_LAYERS) {
      if (!slot.stale.has(layer)) continue;
      const left = until - performance.now();
      if (left <= 0 || !this.refresh(slot, layer, left)) return;
      slot.warming.push(...this.warmChains(slot, layer));
    }
    while (slot.warming.length > 0 && performance.now() < until) {
      this.warmChain(slot, slot.warming.shift() as Container[]);
      // Its draw list built whole once the last piece is warm, so the wipe's first frame
      // need not: each piece rendered alone leaves it to be built again.
      if (slot.warming.length === 0) this.renderOffscreen(slot.root);
    }
    // Last, its effects, once: a new look's first frame of them makes its stamps and
    // pools, 16 ms of the frame the line first reveals it. Drawn with no time passing, so
    // nothing in them moves or ages unseen.
    const last = this.lastEffects;
    if (slot.warming.length > 0 || slot.effectsPrimed || last === null) return;
    if (performance.now() >= until) return;
    slot.effectsPrimed = true;
    slot.theme.drawEffects(this.drawnState(last.state), this.view, {
      tickFraction: last.tickFraction,
      deltaMs: 0,
      castleSealed: last.castleSealed[look],
      sealGlow: [],
      humanPlayer: last.humanPlayer,
      celebrate: [],
      choices: [],
      drain: [],
    });
    slot.fleet.draw(this.campaign.frame, this.view, slot.art, slot.theme.fleet);
    slot.drones.draw(
      last.state,
      this.view,
      slot.art,
      last.humanPlayer,
      last.tickFraction,
      slot.theme.drone,
    );
    this.renderOffscreen(slot.root);
  }

  /**
   * The look a slot draws. One slot drawing both looks is handed the same board for
   * each, so either answer serves it.
   */
  private lookOf(slot: Slot): Look {
    if (slot === this.pending.combat?.slot) return 'combat';
    if (slot === this.pending.build?.slot) return 'build';
    return slot === this.slots.combat && slot !== this.slots.build ? 'combat' : 'build';
  }

  /** Draws a layer on the looks on screen and marks it stale in the rest. */
  private paint(layer: BoardLayer, draw: (slot: Slot) => void): void {
    for (const slot of this.all()) {
      if (this.isVisible(slot)) draw(slot);
      else slot.stale.add(layer);
    }
  }

  /** Recomputes the fit of the grid into the canvas. */
  /**
   * Fits the board to the window below `topInset` pixels, which the HUD bar occupies.
   * Centred in the whole window instead, the top island's first rows sat under the bar
   * whenever the window was the height that limited the tile size.
   */
  resize(state: MatchState, width: number, height: number, topInset = 0): void {
    // At the Graphics level as it stands, which the pause menu may have changed since.
    this.app.renderer.resize(width, height, renderResolution());
    this.view = { ...fitBoard(state, width, height, topInset), top: topInset };
    for (const slot of this.all()) this.paintBackdrop(slot);
    this.applyVisibility();
  }

  /** A look's own sea behind the board, past the edges by the shake's reach. */
  private paintBackdrop(slot: Slot): void {
    const margin = this.art.generators.fx.shakePx;
    slot.backdrop.clear();
    slot.backdrop.rect(
      -margin,
      -margin,
      this.view.width + 2 * margin,
      this.view.height + 2 * margin,
    );
    slot.backdrop.fill({ color: hex(slot.art.palette.waterMid) });
  }

  /**
   * Points the camera: a shot from `camera.ts`, or null for the whole map. The focus is
   * kept far enough in that the zoomed view never runs past the edges of the fitted
   * window, where there is nothing drawn.
   */
  setCamera(state: MatchState, shot: CameraShot | null): void {
    this.camera = placeShot(this.view, state, shot);
    this.cameraRoot.scale.set(this.camera.zoom);
    this.cameraRoot.position.set(this.camera.x, this.camera.y);
  }

  /**
   * Puts the camera where it is given, unclamped: a battle royale's move between boards, which
   * holds the player's island where the other board showed it (docs/BATTLE_ROYALE.md §6.2).
   */
  placeCamera(placement: Readonly<{ zoom: number; x: number; y: number }>): void {
    this.camera = { ...placement };
    this.cameraRoot.scale.set(this.camera.zoom);
    this.cameraRoot.position.set(this.camera.x, this.camera.y);
  }

  /** The board as fitted to the window, before any zoom of the camera: the island zoom's frame. */
  fittedView(): FittedView {
    return this.view;
  }

  /** The camera as last pointed, for whoever must follow it (the cursor's tile, `Controls`). */
  cameraPlacement(): Readonly<{ zoom: number; x: number; y: number }> {
    return this.camera;
  }

  /** A tile's size in screen pixels as the whole map shows it, before any zoom of the camera. */
  tilePx(): number {
    return this.view.tile;
  }

  /** Centre of a tile in screen pixels, for anything drawn over the board in HTML. */
  screenAt(x: number, y: number): { x: number; y: number } {
    const { zoom, x: cx, y: cy } = this.camera;
    return {
      x: cx + (this.view.originX + (x + 0.5) * this.view.tile) * zoom,
      y: cy + (this.view.originY + (y + 0.5) * this.view.tile) * zoom,
    };
  }

  /** Screen coordinates to tile, through the camera, or null when outside the grid. */
  tileAt(state: MatchState, screenX: number, screenY: number): { x: number; y: number } | null {
    const { zoom, x: cx, y: cy } = this.camera;
    const x = Math.floor(((screenX - cx) / zoom - this.view.originX) / this.view.tile);
    const y = Math.floor(((screenY - cy) / zoom - this.view.originY) / this.view.tile);
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
    return { x, y };
  }

  /**
   * `board` names the board for a battle royale (its players): a look whose terrain was drawn
   * for it in advance at this fit (`prepareSpare`) is not drawn again.
   */
  drawTerrain(state: MatchState, board?: string): void {
    this.board.state = state;
    const key = board === undefined ? null : this.terrainKey(board, this.view);
    this.paint('terrain', (slot) => {
      if (key !== null && slot.terrainKey === key) return;
      slot.terrainKey = null;
      slot.theme.drawTerrain(state, this.view);
    });
  }

  private terrainKey(board: string, view: FittedView): string {
    return `${board}@${view.tile},${view.originX},${view.originY}`;
  }

  /**
   * Makes the looks for a battle royale's next board, a frame's share at a time: each look's
   * theme, its terrain drawn for `preview` — the board laid out with nothing on it — at the fit
   * it will have, and rendered once offscreen. A newer call gives an older one up; a swap that
   * comes first makes its looks the old way (`replaceLooks`).
   */
  async prepareSpare(
    key: string,
    looks: Record<Look, SceneLook>,
    preview: MatchState,
    view: ViewTransform,
    gradual = true,
    /** Around each drawing of the preview's terrain: the board's own decoration frame. */
    around: (draw: () => boolean) => boolean = (draw) => draw(),
  ): Promise<void> {
    if (this.destroyed) return;
    const run = ++this.spareRuns;
    const generation = this.generation;
    const pace: Pace = gradual ? pacer() : async () => {};
    const old = this.spare;
    this.spare = null;
    if (old !== null) for (const slot of new Set(Object.values(old.slots))) this.drop(slot);
    const wanted = async (): Promise<boolean> => {
      await pace();
      return !this.destroyed && run === this.spareRuns && generation === this.generation;
    };
    const build = await this.slotFor(looks.build, pace);
    const combat = looks.combat === looks.build ? build : await this.slotFor(looks.combat, pace);
    const made = new Set([build, combat]);
    const giveUp = (): void => {
      if (!this.destroyed) for (const slot of made) this.drop(slot);
    };
    if (!(await wanted())) return giveUp();
    const terrainKey = this.terrainKey(key, view);
    for (const slot of made) {
      while (!around(() => withDrawBudget(SHARE_MS, () => slot.theme.drawTerrain(preview, view)))) {
        if (!(await wanted())) return giveUp();
      }
      for (const chain of this.warmChains(slot, 'terrain')) {
        if (!(await wanted())) return giveUp();
        this.warmChain(slot, chain);
      }
      slot.terrainKey = terrainKey;
      slot.stale = new Set(['territory', 'structures']);
    }
    if (!(await wanted())) return giveUp();
    this.spare = { key, slots: { build, combat }, ready: true };
  }

  /** Whether the looks for this next board are made, or set aside for it. */
  spareReady(key: string): boolean {
    return (this.spare?.ready === true && this.spare.key === key) || this.parked?.key === key;
  }

  /**
   * The looks made for this board put in place of the current ones, which are thrown away with
   * any being prepared for a banner (made in the old board's colours); false where none are
   * ready for it.
   */
  useSpare(key: string, park?: string): boolean {
    if (this.destroyed) return false;
    const spare =
      this.spare !== null && this.spare.ready && this.spare.key === key
        ? this.spare
        : this.parked?.key === key
          ? this.parked
          : null;
    if (spare === null) return false;
    if (spare === this.spare) this.spare = null;
    else this.parked = null;
    this.generation++;
    const old = this.all();
    this.pending = {};
    // The looks shown set aside rather than thrown away, their terrain drawn for this fit: a
    // battle royale's own board's, the same colours every round, kept through a battle (BR7).
    let kept: Slot[] = [];
    if (park !== undefined) {
      this.dropParked();
      const terrainKey = this.terrainKey(park, this.view);
      kept = [...new Set([this.slots.build, this.slots.combat])];
      for (const slot of kept) {
        slot.terrainKey = slot.stale.has('terrain') ? null : terrainKey;
        slot.stale.add('territory');
        slot.stale.add('structures');
      }
      this.parked = { key: park, slots: { ...this.slots }, ready: true };
    }
    this.slots = spare.slots;
    for (const slot of this.all()) this.paintBackdrop(slot);
    this.applyVisibility();
    // Off the stage now; thrown away one a frame after (`render`), not in the swap's frame.
    this.retiring.push(...old.filter((slot) => !this.all().includes(slot) && !kept.includes(slot)));
    return true;
  }

  /** Looks set aside for a board to come back to (`useSpare`'s `park`). */
  private parked: { key: string; slots: Record<Look, Slot>; ready: boolean } | null = null;

  private dropParked(): void {
    const parked = this.parked;
    this.parked = null;
    if (parked !== null) this.retiring.push(...new Set(Object.values(parked.slots)));
  }

  /** Looks put out of use by a swap, to be thrown away a frame at a time. */
  private retiring: Slot[] = [];

  /**
   * The sea over everything but a box of tiles, `alpha` of it: a battle royale's swap, the
   * neighbours faded out before it and in after. Null, or 0, for none.
   */
  setVeil(
    clear: { key: string; runs: readonly { x: number; y: number; w: number }[] } | null,
    alpha: number,
  ): void {
    if (clear === null || alpha <= 0) {
      this.veil.visible = false;
      return;
    }
    const { tile, originX, originY, width, height } = this.view;
    const colour = hex(this.slots[this.shown.to].art.palette.waterMid);
    // Drawn again only when what it covers changes; a fade changes its alpha alone.
    const key = `${clear.key}@${tile},${originX},${originY},${width},${height}:${colour}`;
    this.veil.alpha = Math.min(1, alpha);
    this.veil.visible = true;
    if (key === this.veilKey) return;
    this.veilKey = key;
    clearDrawn(this.veil);
    const margin = this.art.generators.fx.shakePx;
    // The window, beyond the board's edges, with the island cut out, run by run: the camera may
    // zoom out from it.
    const far = Math.max(width, height) * 4;
    this.veil.rect(-far - margin, -far - margin, width + 2 * far, height + 2 * far);
    this.veil.fill({ color: colour });
    for (const run of clear.runs) {
      this.veil.rect(originX + run.x * tile, originY + run.y * tile, run.w * tile, tile);
      this.veil.cut();
    }
    // Its edge feathered, so the tiles' steps along the coast do not show against the board's sea;
    // at half resolution, and only while the veil is up.
    this.veilBlur.strength = Math.max(2, tile * 0.9);
    this.veil.filters = [this.veilBlur];
  }

  private veilKey = '';
  private readonly veilBlur = new BlurFilter({ strength: 8, quality: 2, resolution: 0.5 });

  /**
   * Territory, one board per look: the build look's as the board stands, the combat
   * look's as combat began (`holdsCombatEnclosure`). Not the sim's own, which is
   * refreshed at placements and resolutions but not when shots land: drawn from state,
   * a castle breached in combat stayed shaded into the build phase until somebody built,
   * which read as the sea being taken for wall. Display only.
   */
  drawTerritory(state: MatchState, territory: Record<Look, Uint8Array>): void {
    this.board.state = state;
    this.board.territory = territory;
    this.paint('territory', (slot) =>
      slot.theme.drawTerritory({ ...state, territory: territory[this.lookOf(slot)] }, this.view),
    );
  }

  /**
   * Walls, castles and cannons. The state may carry a display board rather than the
   * sim's own — swept walls the banner has not reached yet — so it is kept whole.
   */
  drawStructures(state: MatchState): void {
    const shown = this.fortified.state(state);
    this.board.structures = shown;
    this.paint('structures', (slot) => slot.theme.drawStructures(shown, this.view));
  }

  drawEffects(
    state: MatchState,
    tickFraction: number,
    deltaMs: number,
    castleSealed: Record<Look, readonly boolean[]>,
    sealGlow: readonly SealGlow[] = [],
    humanPlayer = -1,
    celebrate: readonly Celebration[] = [],
    choices: readonly Choice[] = [],
    drain: readonly DrainWash[] = [],
  ): void {
    this.applyShake(deltaMs);
    this.lastEffects = {
      state,
      tickFraction,
      castleSealed,
      sealGlow,
      humanPlayer,
      celebrate,
      choices,
      drain,
    };
    // The towers' marks in the colours of the look in front, as its banner brings it; each look's
    // drones below in its own.
    const front = this.slots[this.shown.to];
    const art = front.art;
    this.towers.draw(state, this.view, art, humanPlayer);
    this.towers.drawWaves(state, this.view, art, tickFraction);
    this.towers.drawRings(state, this.view, tickFraction, deltaMs);
    this.towers.drawEffects(this.view, deltaMs);
    this.sea.drawMines(state, this.view, art, tickFraction);
    this.sea.drawHealth(state, this.view);
    const fleet = this.campaign.advance(
      state,
      tickFraction,
      deltaMs,
      art.campaign.fadeMs,
      art.campaign.retreatMs,
    );
    const shown = this.drawnState(state);
    for (const slot of this.visible()) {
      slot.fleet.draw(fleet, this.view, slot.art, slot.theme.fleet);
      slot.drones.draw(state, this.view, slot.art, humanPlayer, tickFraction, slot.theme.drone);
      slot.theme.drawEffects(shown, this.view, {
        tickFraction,
        deltaMs,
        castleSealed: castleSealed[this.lookOf(slot)],
        sealGlow,
        humanPlayer,
        celebrate,
        choices,
        drain: this.lookOf(slot) === 'build' ? drain : [],
      });
    }
    this.flourishes.draw(this.view);
  }

  /** What the last frame's effects were drawn from, for a look primed before it is seen. */
  private lastEffects: {
    state: MatchState;
    tickFraction: number;
    castleSealed: Record<Look, readonly boolean[]>;
    sealGlow: readonly SealGlow[];
    humanPlayer: number;
    celebrate: readonly Celebration[];
    choices: readonly Choice[];
    drain: readonly DrainWash[];
  } | null = null;

  /** Remaining shake, in milliseconds, and its strength, a share of a hit's. */
  private shaking = 0;
  private shakeStrength = 1;

  /**
   * Shakes the board, for a hit on the player's own wall; `strength` a share of a hit's (a tower
   * of theirs set down). One already going stronger is kept.
   */
  shake(strength = 1): void {
    if (shakeReach() === 0 || strength <= 0) return;
    const { shakeMs } = this.art.generators.fx;
    if (this.shaking > 0 && (this.shaking / shakeMs) * this.shakeStrength > strength) return;
    this.shaking = shakeMs;
    this.shakeStrength = strength;
  }

  private applyShake(deltaMs: number): void {
    this.shaking = Math.max(0, this.shaking - deltaMs);
    const amount =
      (this.shaking / this.art.generators.fx.shakeMs) *
      this.shakeStrength *
      this.art.generators.fx.shakePx *
      shakeReach();
    // Whole pixels: the pixel style is drawn on the pixel grid, and a fractional offset
    // blurs every sprite on the board for the length of the shake.
    this.app.stage.x = Math.round((Math.random() * 2 - 1) * amount);
    this.app.stage.y = Math.round((Math.random() * 2 - 1) * amount);
  }

  /**
   * The overlay belongs to the arriving look, so the aiming cursor that appears with
   * "Fire!" is already the combat one; the leaving look's is cleared.
   */
  drawOverlay(state: MatchState, ghost: Ghost, humanPlayer: number): void {
    const to = this.slots[this.shown.to];
    this.towers.drawGhost(state, this.view, ghost, to.art, humanPlayer);
    const shown = this.drawnState(state);
    for (const slot of this.visible()) {
      slot.theme.drawOverlay(shown, this.view, slot === to ? ghost : NO_GHOST, humanPlayer);
    }
  }

  /** Where a screen height falls on the board, in fractional tile rows. */
  rowAt(screenY: number): number {
    return ((screenY - this.camera.y) / this.camera.zoom - this.view.originY) / this.view.tile;
  }

  /**
   * On the looks on screen only: a hidden style never ages its effects, and a blast
   * noted there would all go off at once when it next came into view.
   */
  /** A campaign's ship hit, and one sunk where it went down, in 1/256 of a tile (CA4). */
  noteShipHit(shipId: number): void {
    this.campaign.noteHit(shipId);
  }

  noteShipSunk(ship: Ship, x: number, y: number): void {
    this.campaign.noteSunk(ship, x, y);
  }

  /** A campaign's grunt smashing a wall, and one killed on its tile (CA5). */
  noteSmash(gruntId: number): void {
    this.campaign.noteSmash(gruntId);
  }

  noteGruntKilled(x: number, y: number): void {
    this.campaign.noteGruntKilled(x, y);
  }

  /**
   * A fleet shot lost on the wall by Sturdy masonry (CAMPAIGN §10.2): a puff of dust where it
   * glanced off, the grunts' own, so every style shows it alike and none needs drawing of its own.
   */
  noteWarded(x: number, y: number): void {
    this.campaign.noteGruntKilled(x, y);
  }

  noteImpact(x: number, y: number, debris: readonly Debris[]): void {
    for (const slot of this.visible()) slot.theme.noteImpact(x, y, debris);
  }

  /**
   * The match as the styles draw its effects and overlay: the Fortified Towers as wall with small
   * guns (`FortifiedDisplay`), no shot another layer draws (`withoutInstantShots`), and a
   * campaign's fleet's shots among the players', so every style fires its own cannonballs from
   * the ships (`withFleetShots`, CA15).
   */
  private drawnState(state: MatchState): MatchState {
    return withFleetShots(withoutInstantShots(this.fortified.state(state)), this.art);
  }

  /**
   * On every look, since it only turns a barrel, which should stay true while hidden. Given the
   * match, a Fortified Tower's shot turns the gun on it that fired it (`FortifiedDisplay`).
   */
  noteShot(shot: Shot, state?: MatchState): void {
    const shown = state === undefined ? shot : this.fortified.shot(shot, state);
    for (const slot of this.all()) slot.theme.noteShot(shown);
  }

  /**
   * A special tower's landing for the flourishes (`Flourishes.dropCannon`): its ring in its owner's
   * colour and its badge, as the towers' layer draws it, in the colours of the look in front as
   * each frame comes. The badge is held off that layer until stamped on.
   */
  towerLanding(tower: {
    id: number;
    kind: SpecialKind;
    cost: number;
    owner: number;
    x: number;
    y: number;
    w: number;
    h: number;
  }): TowerLanding {
    this.towers.holdBadge(tower.id);
    const colour = (): number => playerColour(this.slots[this.shown.to].art, tower.owner, 'light');
    return {
      colour: colour(),
      badge: (g, view, alpha) => {
        const { kind, cost, x, y, w, h } = tower;
        drawEmblem(g, view, kind, cost, x, y, w, h, colour(), alpha);
        return badgeCentre(view, x, y, w, h);
      },
      onStamped: () => this.towers.showBadge(tower.id),
    };
  }

  /** On the looks on screen, for the same reason as impacts. */
  noteLanding(cells: readonly Cell[], owner: number): void {
    for (const slot of this.visible()) slot.theme.noteLanding(cells, owner);
  }

  /** Each look's cannon icons by player and size, as image URLs, made once (`cannonIcon`). */
  private readonly icons = new WeakMap<Theme, Map<string, string>>();

  /**
   * This player's cannon in the style of the look in front, `cssPx` square, as an image's
   * URL for the page's row beside the cursor: drawn by the style (`drawCannonIcon`) and
   * rendered once, at the screen's density, for each look, player and size. A random look
   * each round is a new theme, so it gets its own. Asked first for the look the cannon phase
   * will show, in the still pause before it (`matchScreen`): the image is read back from the
   * GPU, 5 to 65 ms the first time in a headless Chrome, which the moment the cursor first
   * enters the cannon phase would show as a hitch.
   */
  cannonIcon(player: number, cssPx: number, look: Look = this.shown.to): string {
    const theme = this.slots[look].theme;
    let made = this.icons.get(theme);
    if (made === undefined) {
      made = new Map();
      this.icons.set(theme, made);
    }
    // Bloomed or not as the level stands: Cyberpunk's glow is a blur in the icon itself.
    const key = `${player}:${cssPx}:${bloomWanted()}:${theme.iconKey?.() ?? ''}`;
    const known = made.get(key);
    if (known !== undefined) return known;
    const root = new Container();
    theme.drawCannonIcon(root, cssPx, player);
    const canvas = this.app.renderer.extract.canvas({
      target: root,
      frame: new Rectangle(0, 0, cssPx, cssPx),
      resolution: Math.min(2, globalThis.devicePixelRatio || 1),
      clearColor: [0, 0, 0, 0],
    });
    // A style's glow may be a filter on the icon's own layer, which `release` leaves behind.
    const filtered = (node: Container): void => {
      for (const filter of node.filters ?? []) filter.destroy();
      node.children.forEach(filtered);
    };
    filtered(root);
    release(root);
    const url = canvas.toDataURL?.('image/png') ?? '';
    made.set(key, url);
    return url;
  }

  /** Each look's guns as textures by player and size, for the flourishes (`cannonTexture`). */
  private readonly gunTextures = new Map<Theme, Map<string, Texture>>();

  /**
   * This player's gun as the look in front draws its cannon icon, `sizePx` square, as a texture
   * for the flourishes to drop and fly (`flourishes.ts`): rendered on the GPU and kept there, no
   * reading back as `cannonIcon`'s image needs, at the camera's zoom so a gun dropped onto the
   * zoomed island is as sharp as the style's own.
   */
  cannonTexture(player: number, sizePx: number, look: Look = this.shown.to): Texture {
    const theme = this.slots[look].theme;
    let made = this.gunTextures.get(theme);
    if (made === undefined) {
      made = new Map();
      this.gunTextures.set(theme, made);
    }
    const size = Math.max(4, Math.round(sizePx));
    const resolution = this.app.renderer.resolution * Math.max(1, this.camera.zoom);
    const key = `${player}:${size}:${resolution}:${bloomWanted()}:${theme.iconKey?.() ?? ''}`;
    const known = made.get(key);
    if (known !== undefined) return known;
    const root = new Container();
    theme.drawCannonIcon(root, size, player);
    const texture = this.app.renderer.generateTexture({
      target: root,
      frame: new Rectangle(0, 0, size, size),
      resolution,
      clearColor: [0, 0, 0, 0],
    });
    const filtered = (node: Container): void => {
      for (const filter of node.filters ?? []) filter.destroy();
      node.children.forEach(filtered);
    };
    filtered(root);
    release(root);
    made.set(key, texture);
    return texture;
  }

  /** The Architects' reach shown in every phase, for the tower menu's preview. */
  showReachAlways(): void {
    this.towers.reachAlways = true;
  }

  /**
   * A Lightning Tower's strike: its bolt from the tower through every tile struck, in the
   * striker's colour, over whichever look is in front.
   */
  noteLightning(
    fromX: number,
    fromY: number,
    path: readonly { x: number; y: number }[],
    player: number,
  ): void {
    this.towers.noteLightning(
      fromX,
      fromY,
      path,
      playerColour(this.slots[this.shown.to].art, player, 'light'),
    );
  }

  /**
   * A Laser Tower's beam: from the tower to where it ended, through the walls it cleared, in
   * the firer's colour, over whichever look is in front.
   */
  noteLaser(
    fromX: number,
    fromY: number,
    endX: number,
    endY: number,
    hits: { x: number; y: number }[],
    player: number,
  ): void {
    this.towers.noteLaser(
      fromX,
      fromY,
      endX,
      endY,
      hits,
      playerColour(this.slots[this.shown.to].art, player, 'light'),
    );
  }

  /**
   * A Big Bertha's shot — or the Biggest Bertha's — has landed here, clearing these tiles round
   * it: its blast, over whichever look is in front.
   */
  noteBlast(x: number, y: number, crater: readonly (readonly [number, number])[]): void {
    this.towers.noteBlast(x, y, crater);
  }

  /** A Frost Cannon's shot has frozen this tile: its burst, over whichever look is in front. */
  noteGhostStrike(x: number, y: number, tiles: readonly { x: number; y: number }[]): void {
    this.towers.noteGhostStrike(x, y, tiles);
  }

  noteFrost(x: number, y: number): void {
    this.towers.noteFrost(x, y);
  }

  /** An Architect has rebuilt these walls for this player: they shimmer back. */
  noteRepair(tiles: readonly number[], width: number, player: number): void {
    this.towers.noteRepair(
      tiles,
      width,
      playerColour(this.slots[this.shown.to].art, player, 'light'),
    );
  }

  /** In the arriving look: a block goes as the banner reaches it, so above the line. */
  noteCrumble(block: Debris): void {
    this.slots[this.shown.to].theme.noteCrumble(block);
  }

  /**
   * Renders the frame. During a wipe, in two passes, each with one look shown and the scissor
   * cut to its side of the line (ARCHIVE 13o): a mask is a stencil in Pixi v8, which stops pixels
   * being coloured but not the drawing of everything it covers, so both looks were rasterised
   * whole and two heavy ones dropped 22 frames a second at 2560×1440 at a density of 1.5, where
   * the scissor drops 9, as the rest of play does 6. Rejected by the scissor, nothing beyond the
   * line is drawn at all. Pixi never sets the scissor itself, and it is off again before
   * anything else renders.
   */
  render(): void {
    const retired = this.retiring.shift();
    if (retired !== undefined) this.drop(retired);
    const split = this.splitLine();
    const gl = this.gl();
    if (split === null || gl === undefined) {
      this.app.renderer.render(this.app.stage);
      return;
    }
    // The line in the canvas's own pixels, counted from its foot as GL counts, and shaken as
    // the stage is.
    const height = gl.drawingBufferHeight;
    const width = gl.drawingBufferWidth;
    const line = Math.round((split + this.app.stage.y) * this.app.renderer.resolution);
    const above = Math.max(0, Math.min(height, line));
    const to = this.slots[this.shown.to];
    const from = this.slots[this.shown.from];
    const restore = this.scissorScreenOnly(gl);
    gl.enable(gl.SCISSOR_TEST);
    try {
      // Each pass with one look's board and drones, the towers' other marks over both.
      this.showSlot(from, false);
      gl.scissor(0, height - above, width, above);
      this.app.renderer.render(this.app.stage);
      this.showSlot(from, true);
      this.showSlot(to, false);
      gl.scissor(0, 0, width, height - above);
      this.app.renderer.render(this.app.stage);
    } finally {
      this.showSlot(to, true);
      this.showSlot(from, true);
      restore();
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  /** Shows or hides one look for a pass of a wipe: its board and its drones. */
  private showSlot(slot: Slot, shown: boolean): void {
    slot.root.visible = shown;
    slot.drones.root.visible = shown;
  }

  /**
   * Keeps the wipe's scissor to the canvas, off while a filter draws a layer offscreen (2026-11-19).
   * The scissor's box is in the canvas's pixels, but a filter first renders its layer into a texture
   * of its own, which WebGL draws flipped: cut by the same box, the wrong part of the layer was
   * drawn and the texture, pooled, only partly cleared. Petri Dish's fluid, a filter over its whole
   * board, vanished above the banner's line and broke up under the island zoom. So for the wipe's
   * passes every binding of a render target first sets the scissor — on for the canvas, off for
   * anything else — before Pixi binds, and so before it clears. Pixi never sets the scissor itself.
   * Returns what puts the binding back.
   */
  private scissorScreenOnly(gl: WebGL2RenderingContext): () => void {
    const targets = this.app.renderer.renderTarget as unknown as {
      bind: (...args: unknown[]) => unknown;
      getRenderTarget: (surface: unknown) => { isRoot?: boolean };
    };
    const bind = targets.bind;
    targets.bind = function (this: typeof targets, ...args: unknown[]): unknown {
      const options = args[0];
      const surface =
        typeof options === 'object' && options !== null && 'target' in options
          ? (options as { target: unknown }).target
          : options;
      if (this.getRenderTarget(surface).isRoot === true) gl.enable(gl.SCISSOR_TEST);
      else gl.disable(gl.SCISSOR_TEST);
      return bind.apply(this, args);
    };
    return () => {
      targets.bind = bind;
    };
  }

  /**
   * Draws the hidden look once, offscreen, so its first wipe costs no more than any
   * other: a look's first render cuts all of its drawing into triangles and uploads its
   * textures, 100 to 180 ms at eight players (Cyberpunk, Medieval, Opera), which fell on
   * the frame "Fire!" first brought it in. Into a small texture rather than the canvas,
   * which would show both looks at once for a frame; the look's root alone, a render group
   * off the stage while hidden.
   */
  warmUp(): void {
    for (const slot of this.all()) {
      if (this.isVisible(slot)) continue;
      if (slot.stale.size > 0) this.refresh(slot);
      this.renderOffscreen(slot.root);
    }
  }

  /**
   * What of a look's board to render offscreen, a piece at a time: each part of each board
   * layer, and of a part that is a plain container of others — an `IslandParts` layer —
   * each of those, one island's drawing; of a style's terrain strips, each strip in every
   * pass. The whole look at once was 35 to 135 ms; a whole part, every island's drawing of
   * it, up to 56 ms (ARCHIVE 12zm); a style's whole terrain up to 118 ms (ARCHIVE 13n).
   * A piece is the things to render together.
   */
  private warmChains(slot: Slot, only?: BoardLayer): Container[][] {
    const layers = only === undefined ? BOARD_LAYERS : [only];
    return layers.flatMap((name) => {
      const layer = slot.layers[name];
      return layer.children.flatMap((part): Container[][] => {
        if (part instanceof StripContainer) return part.strips();
        if (part.constructor !== Container || part.children.length <= 1) return [[part]];
        // Each drawing a piece of its own, since its first render is what costs: cutting it
        // into triangles. Sprites cost nothing to warm and go together, the part whole after
        // its drawings: one chain a sprite made Pixel's and Night's six thousand tiles six
        // thousand chains, each hiding all the others, and a new look in either was still
        // warming a minute and a half later, long after its banner — so the old look came
        // round again in its place and the style drawn for it was lost (ARCHIVE 13e).
        const drawings = part.children.filter((piece) => piece instanceof Graphics);
        const rest = drawings.length < part.children.length ? [[part]] : [];
        return [...drawings.map((piece) => [piece]), ...rest];
      });
    });
  }

  /**
   * One piece of a look rendered offscreen alone, every other thing in the look hidden for
   * it, so its first render is spread over frames as its drawing is. A piece no longer where
   * it was — drawn again since — is passed over. Only for a look out of sight, and so off the
   * stage: the look's root is rendered, not the stage.
   */
  private warmChain(slot: Slot, piece: readonly Container[]): void {
    // The piece and everything above it up to the look's root, which alone stay visible.
    const kept = new Set<Container>();
    for (const leaf of piece) {
      let node: Container | null = leaf;
      while (node !== null && node !== slot.root) {
        kept.add(node);
        node = node.parent;
      }
      if (node !== slot.root) return;
    }
    const hidden: [Container, boolean][] = [];
    const only = (siblings: readonly Container[], keep: (child: Container) => boolean): void => {
      for (const child of siblings) {
        hidden.push([child, child.visible]);
        child.visible = keep(child);
      }
    };
    const leaves = new Set(piece);
    const open = [slot.root];
    while (open.length > 0) {
      const node = open.pop() as Container;
      only(node.children, (child) => kept.has(child));
      for (const child of node.children)
        if (kept.has(child) && !leaves.has(child)) open.push(child);
    }
    this.renderOffscreen(slot.root);
    for (const [child, visible] of hidden.reverse()) child.visible = visible;
  }

  /** The small target the warming renders into, kept rather than made for every piece. */
  private warmTarget: RenderTexture | null = null;

  /**
   * Renders a hidden look's root into a small texture, never the canvas. Shown for it, since
   * Pixi renders nothing of a container not visible; off the stage, that changes no other list.
   */
  private renderOffscreen(root: Container): void {
    if (this.destroyed || root.parent !== null) return;
    this.warmTarget ??= RenderTexture.create({ width: 64, height: 64 });
    const visible = root.visible;
    root.visible = true;
    try {
      this.app.renderer.render({ container: root, target: this.warmTarget });
    } finally {
      root.visible = visible;
    }
  }

  /**
   * Takes the scene down: anything still making a look in the background stops at its next
   * step, since the generation it was made for is gone, and then the application goes.
   */
  destroy(): void {
    this.destroyed = true;
    this.flourishes.destroy();
    this.generation++;
    this.pending = {};
    this.spare = null;
    this.parked = null;
    this.spareRuns++;
    this.retiring = [];
    this.warmTarget?.destroy(true);
    this.warmTarget = null;
    this.app.destroy(true);
  }
}

/**
 * A campaign's fleet shots added to the players' (`fleetShotsAsShots`): with no owner and no gun,
 * so no player's marks are drawn for one, only the style's cannonball in flight. The Sea mines
 * too, as the style's cannonball at rest (`minesAsShots`).
 */
function withFleetShots(state: MatchState, art: ArtConfig): MatchState {
  const fleet = state.campaign;
  if (fleet === null || (fleet.shots.length === 0 && fleet.mines.length === 0)) return state;
  return {
    ...state,
    shots: [
      ...minesAsShots(state, art, performance.now()),
      ...state.shots,
      ...fleetShotsAsShots(state),
    ],
  };
}

/**
 * The match as the styles are to draw it: a Lightning Tower's or Laser Tower's shot struck as
 * it was fired, and what stays in the air after is only its reload (`strikesOnFiring`), so no
 * style draws it flying; and a Drone Tower's missile is drawn over every style by the towers'
 * layer (`drones.ts`), from its drone. The state itself where there is none, as there nearly
 * always is.
 */
function withoutInstantShots(state: MatchState): MatchState {
  const drawnElsewhere = (s: Shot): boolean => strikesOnFiring(s.kind) || firesItself(s.kind);
  if (!state.shots.some(drawnElsewhere)) return state;
  return { ...state, shots: state.shots.filter((s) => !drawnElsewhere(s)) };
}
