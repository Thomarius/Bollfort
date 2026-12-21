import { Container, Graphics } from 'pixi.js';
import type { ArtConfig } from '@bollfort/config';
import { SHIP_SIZE, shipPosition, shipToughness, type MatchState } from '@bollfort/sim';

import { clearDrawn } from './clearDrawn.js';
import { levelCleared } from './retreat.js';
import { playerColour, tileX, tileY, type ViewTransform } from './theme.js';

/**
 * The campaign's marks at sea (docs/CAMPAIGN.md §10.1, §14), one layer over both looks, the same in
 * every style as the towers' marks are: the ring that marks a Sea mine as its layer's, and each
 * ship's health as pips over it. The pips began as the Crow's nest's,
 * an upgrade dropped for its noise (the user's, 2026-12-01); they stayed, for everyone.
 */

/** A mine's ring, its radius in tiles: just clear of the cannonball inside it. */
const RING = 0.36;

/** The pips' fill: light, ringed dark, on every sea. */
const PIP = 0xf4f1e8;

export class SeaMarks {
  readonly root = new Container({ label: 'sea' });
  /** The mines, drawn again only when they or the view change. */
  private readonly mines = new Graphics();
  private minesKey = '';
  /** The ships' health, every frame while any ship is afloat. */
  private readonly health = new Graphics();
  private healthShown = false;
  /** The frame's share of a tick, as the effects were drawn, so the marks follow the ships. */
  private tickFraction = 0;

  constructor() {
    this.root.addChild(this.mines, this.health);
  }

  /**
   * Whose each mine is: a thin ring on the water round it, in its layer's colour. The mine itself
   * is the style's own cannonball, drawn by the style (`minesAsShots`); the ring is what tells a
   * team's mines apart, and a mine from a shell still in the air.
   */
  drawMines(state: MatchState, view: ViewTransform, art: ArtConfig, tickFraction: number): void {
    this.tickFraction = tickFraction;
    const mines = state.campaign?.mines ?? [];
    const key = `${view.tile}:${view.originX}:${view.originY}:${mines.map((m) => `${m.tile}.${m.owner}`).join(',')}`;
    if (key === this.minesKey) return;
    this.minesKey = key;
    const g = this.mines;
    clearDrawn(g);
    for (const mine of mines) {
      const x = mine.tile % state.width;
      const y = (mine.tile - x) / state.width;
      g.circle(tileX(view, x + 0.5), tileY(view, y + 0.5), view.tile * RING);
      g.stroke({
        color: playerColour(art, mine.owner, 'light'),
        width: Math.max(1, view.tile * 0.06),
        alpha: 0.85,
      });
    }
  }

  /**
   * Each ship's health, the hits it still takes to sink, as pips over it: the same for everyone,
   * in every difficulty (the user's, 2026-12-01) — a Heavy shell's first hit takes two at once, and
   * the pips show that the ships grow tougher as the campaign goes on. Every frame, as ships move.
   */
  drawHealth(state: MatchState, view: ViewTransform): void {
    const fleet = state.campaign;
    const rules = state.ruleset.campaign;
    // Not once the level is cleared: the fleet is drawn sailing off (`retreat.ts`) while the
    // sim's ships stay where they were, and their health would be left hanging in the sea.
    const shown =
      fleet !== null && rules !== undefined && fleet.ships.length > 0 && !levelCleared(state);
    if (!shown && !this.healthShown) return;
    const g = this.health;
    clearDrawn(g);
    this.healthShown = shown;
    if (!shown) return;
    const tick = state.tick + this.tickFraction;
    const half = SHIP_SIZE / 2;
    const pip = view.tile * 0.14;
    const step = pip * 2.4;
    for (const ship of fleet.ships) {
      // A weak hull's one pip short (CAMPAIGN §10.2).
      const total = shipToughness(rules, ship);
      const left = Math.max(0, total - ship.hits);
      if (left === 0) continue;
      const at = shipPosition(ship, tick);
      const cx = tileX(view, at.x / 256 + half);
      // Over the ship, unless that is above the screen or under the HUD bar: a ship on the top
      // rows of the sea has them under it instead, as far below as they would be above (the
      // testers', 2026-12-03).
      const above = tileY(view, at.y / 256 - 0.35);
      const cy = above - pip < view.top ? tileY(view, at.y / 256 + SHIP_SIZE + 0.35) : above;
      const x0 = cx - ((left - 1) * step) / 2;
      for (let k = 0; k < left; k++) g.circle(x0 + k * step, cy, pip);
    }
    g.fill({ color: PIP });
    g.stroke({ color: 0x000000, width: Math.max(1, view.tile * 0.04), alpha: 0.6 });
  }
}
