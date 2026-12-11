import { variantCost, variantKind, type SpecialKind } from '@bollfort/config';
import {
  barrelsOf,
  canPlaceAnyCannon,
  canPlaceCannon,
  canPlacePiece,
  currentPieceId,
  currentRotation,
  computeEnclosure,
  craterTilesOf,
  findReadyCannon,
  footprintOf,
  firesItself,
  isImpactTower,
  isAwake,
  isLoaded,
  choosableCastles,
  owesCastleChoice,
  specialRefusal,
  pieceCells,
  startingRingTiles,
  type Action,
  type Cannon,
  type MatchState,
  type Shot,
} from '@bollfort/sim';

import type { Ghost, Scene } from './render/scene.js';
import type { Cell, NextTower, TowerBadge } from './render/theme.js';
import { sealingCells } from './sealPreview.js';

/** What a click means for this player right now. */
export type InputMode = 'castle' | 'cannon' | 'piece' | 'fire' | 'aim' | 'none';

/**
 * What a click means for a player, from the state alone.
 *
 * Mostly the phase — but a player who has just spent a continue has no castle, and
 * chooses one in the cannon phase before placing any guns, exactly as at the start of
 * the match. Keyed on the phase alone, the controls offered that player a cannon they
 * had nowhere to put, and no way to choose the castle the sim was waiting for.
 */
export function inputMode(state: MatchState, playerId: number): InputMode {
  const player = state.players[playerId];
  if (player === undefined || player.eliminated) return 'none';
  switch (state.phase) {
    case 'castle_select':
      return owesCastleChoice(player) ? 'castle' : 'none';
    case 'cannon_place':
      return owesCastleChoice(player) ? 'castle' : 'cannon';
    case 'build':
      // Overtime is one more piece, and once it is down there is nothing to hold.
      return state.overtime && player.overtimeSpent ? 'none' : 'piece';
    case 'combat':
      return 'fire';
    case 'intermission':
      // While "Fire!" is announced the cursor is already the aiming one, so a player
      // can pick a target before the phase opens — but a click does nothing yet.
      return state.pendingPhase === 'combat' ? 'aim' : 'none';
    default:
      return 'none';
  }
}

/**
 * Whether the rules let this player aim at a tile at all: never at a teammate's island,
 * nor at your own unless the rules allow it. The cursor and the click both ask, so the
 * cursor never looks ready over ground the shot would be refused on.
 */
export function mayTarget(state: MatchState, playerId: number, x: number, y: number): boolean {
  // Any tile on the map (the user's, 2026-12-02, docs/MUTATORS.md §6.3): your own island and a
  // teammate's too, where a shot harms nothing of your team's — under Grunts, it kills them.
  return (
    state.players[playerId] !== undefined && x >= 0 && y >= 0 && x < state.width && y < state.height
  );
}

/**
 * Shots this player could fire right now: a barrel free on each active gun awake — one a gun,
 * a Rapid Cannon's several.
 */
export function readyCannons(state: MatchState, playerId: number): number {
  let ready = 0;
  for (const cannon of state.cannons) {
    // A gun asleep (a Lullaby Tower's doing) fires nothing, so a click would do nothing on it
    // alone (the test session, 2026-11-14): the sim skips it as findReadyCannon does.
    // A Drone Tower fires on its own: no click is ever its shot.
    if (firesItself(cannon.kind)) continue;
    if (cannon.owner === playerId && cannon.active && isAwake(state, cannon)) {
      ready += barrelsOf(cannon) - cannon.shotIds.length;
    }
  }
  return ready;
}

/** The first of a gun's shots in the air to land, which frees a barrel; null if none is. */
function landingFirst(state: MatchState, cannon: Cannon): Shot | null {
  let first: Shot | null = null;
  for (const id of cannon.shotIds) {
    const shot = state.shots.find((s) => s.id === id);
    if (shot !== undefined && (first === null || shot.impactTick < first.impactTick)) {
      first = shot;
    }
  }
  return first;
}

/**
 * How far the next of a player's guns is from firing again, 0 to 1 — the share of its
 * shot's flight gone, since flight time is the reload — for the aiming cursor to fill as
 * it comes round. Of the gun ready soonest: the shot landing first. Null while a gun is
 * ready already, and when none could fire at all (no active guns, or none loading).
 */
export function nextReload(state: MatchState, playerId: number, tickFraction = 0): number | null {
  const now = state.tick + tickFraction;
  let soonest: { launchTick: number; impactTick: number } | null = null;
  for (const cannon of state.cannons) {
    // A gun asleep (a Lullaby Tower's doing) is neither ready nor coming round.
    if (cannon.owner !== playerId || !cannon.active || !isAwake(state, cannon)) continue;
    // A Drone Tower's reload is no click's: the cursor's ring tells only the guns a click fires.
    if (firesItself(cannon.kind)) continue;
    if (isLoaded(cannon)) return null;
    const shot = landingFirst(state, cannon);
    if (shot !== null && (soonest === null || shot.impactTick < soonest.impactTick)) {
      soonest = shot;
    }
  }
  if (soonest === null) return null;
  const span = soonest.impactTick - soonest.launchTick;
  return span <= 0 ? 1 : Math.min(1, Math.max(0, (now - soonest.launchTick) / span));
}

/**
 * Where a player's impact towers stand (docs/SPECIAL_TOWERS.md §2.2): whether one is ready —
 * the next shot is then its, whatever is aimed at — or else how far the one ready soonest is
 * from firing again, 0 to 1, for the cursor's second ring. Null when they own none that can
 * fire.
 */
export function impactReadiness(
  state: MatchState,
  playerId: number,
  tickFraction = 0,
): { ready: true } | { ready: false; reload: number } | null {
  const now = state.tick + tickFraction;
  let soonest: { launchTick: number; impactTick: number } | null = null;
  for (const cannon of state.cannons) {
    if (cannon.owner !== playerId || !cannon.active || !isImpactTower(cannon.kind)) continue;
    if (!isAwake(state, cannon)) continue;
    if (isLoaded(cannon)) return { ready: true };
    const shot = landingFirst(state, cannon);
    if (shot !== null && (soonest === null || shot.impactTick < soonest.impactTick)) {
      soonest = shot;
    }
  }
  if (soonest === null) return null;
  const span = soonest.impactTick - soonest.launchTick;
  const reload = span <= 0 ? 1 : Math.min(1, Math.max(0, (now - soonest.launchTick) / span));
  return { ready: false, reload };
}

/**
 * The player's impact towers as the cursor's emblems show them (2026-10-30, the user's, in place
 * of a second reload ring): each one's kind and cost, whether it is ready, how far its reload has
 * come, 0 to 1, and whether it sleeps — ready ones first, then the one ready soonest. Left out:
 * one inert, and one whose reload ends only after the barrage, which will not be ready in it —
 * the Biggest Bertha once fired.
 */
export function towerBadges(state: MatchState, playerId: number, tickFraction = 0): TowerBadge[] {
  const now = state.tick + tickFraction;
  const badges: (TowerBadge & { left: number })[] = [];
  for (const cannon of state.cannons) {
    if (cannon.owner !== playerId || !cannon.active || !isImpactTower(cannon.kind)) continue;
    const asleep = !isAwake(state, cannon);
    if (isLoaded(cannon)) {
      badges.push({
        kind: cannon.kind as SpecialKind,
        cost: cannon.cost,
        ready: !asleep,
        fill: 1,
        asleep,
        left: 0,
      });
      continue;
    }
    const shot = landingFirst(state, cannon);
    if (shot === null) continue;
    if (state.phase === 'combat' && shot.impactTick > state.phaseEndTick) continue;
    const span = shot.impactTick - shot.launchTick;
    const fill = span <= 0 ? 1 : Math.min(1, Math.max(0, (now - shot.launchTick) / span));
    const left = shot.impactTick - now;
    badges.push({
      kind: cannon.kind as SpecialKind,
      cost: cannon.cost,
      ready: false,
      fill,
      asleep,
      left,
    });
  }
  badges.sort((a, b) => Number(b.ready) - Number(a.ready) || a.left - b.left);
  return badges.map(({ left: _, ...badge }) => badge);
}

/**
 * The impact tower whose shot a click here would fire, and the crater it would clear round
 * the tile — the gun the sim itself would choose (`findReadyCannon`), so the cursor shows
 * exactly what the shot will do. Null when the next shot is an ordinary gun's, or none's.
 */
export function nextTowerShot(
  state: MatchState,
  playerId: number,
  x: number,
  y: number,
): NextTower | null {
  const next = findReadyCannon(state, playerId, x, y);
  if (next === null || next.kind === 'cannon' || !isImpactTower(next.kind)) return null;
  return {
    kind: next.kind,
    crater: craterTilesOf(state.ruleset, next.kind, next.cost),
    fromX: next.x + (next.w - 1) / 2,
    fromY: next.y + (next.h - 1) / 2,
    cost: next.cost,
  };
}

/**
 * Cannons this player may still place: none once nowhere is left for one, though the sim
 * keeps the count until combat — it ends the phase early for them, and the count beside
 * the cursor said there were more to come (play-testing, 2026-10-16). A player still to
 * choose a castle has no ground yet, so theirs is the count.
 */
export function placeableCannons(state: MatchState, playerId: number): number {
  const player = state.players[playerId];
  if (player === undefined || player.eliminated) return 0;
  if (owesCastleChoice(player)) return player.cannonsToPlace;
  return player.cannonsToPlace > 0 && canPlaceAnyCannon(state, playerId)
    ? player.cannonsToPlace
    : 0;
}

/**
 * Whether the right button would switch the cannon ghost now (`placingTower`): while the
 * rules sell the player their tower, and some cannon still fits.
 */
export function maySwitchTower(state: MatchState, playerId: number): boolean {
  const player = state.players[playerId];
  return (
    player !== undefined &&
    inputMode(state, playerId) === 'cannon' &&
    specialRefusal(state, player) === null &&
    placeableCannons(state, playerId) > 0
  );
}

/** The two cues the simulation never sees, because neither changes the match. */
type InputCue = 'piece_rotate' | 'piece_invalid';

/**
 * Pointer and keyboard handling.
 *
 * Every phase uses the same two gestures — move to aim, click to commit — so the
 * player never has to learn a new control scheme mid-match. Rotation is the only
 * extra verb, and only the build phase uses it: the right button or the wheel, unless the
 * player has the wheel work the island zoom instead (the user's, 2026-11-16). In the
 * cannon phase the right button switches between a cannon and the player's special tower,
 * where they may buy one (docs/SPECIAL_TOWERS.md §2.1). Mouse
 * only — R and E turned the piece once, and went with the hint line that listed them
 * (PLAN 11.15), since nothing in the game is meant to need the keyboard.
 */
export class Controls {
  private hover: { x: number; y: number } | null = null;
  /**
   * Where the mouse last was over the canvas, in its pixels, for the tile under it as the
   * camera moves (the island zoom); null once it left, or a controller took the ghost.
   */
  private pointer: { x: number; y: number } | null = null;
  private rotation = 0;
  /**
   * Whether the cannon ghost is the player's tower: chosen as each cannon placement opens where
   * they may buy it, and switched by the right button.
   */
  private towerChosen = false;
  /** The cannon placement the tower was last chosen for at its start (`chooseTowerAtStart`). */
  private towerStart: string | null = null;
  /**
   * Refused cannon placements in a row, and the cannon placement they were made in
   * (`placementKey`), for skipping the rest (`cannons.skipAfterMisses`, an experiment). Counted
   * here because a refused move never reaches the match: only the skip does.
   */
  private misses = { start: '', count: 0 };
  /** The sealing preview's last answer, asked again only when the question changes. */
  private sealing: { key: string; cells: Cell[] } = { key: '', cells: [] };
  /** The territory as the board stands, kept with the board's sum it was computed for. */
  private standing: { sum: number; territory: Uint8Array } | null = null;
  private detachers: (() => void)[] = [];
  /**
   * Whether the wheel works the island zoom rather than turning the piece, asked at each turn
   * of it, and the zoom it then works (`mouseWheelSetting.ts`, `matchScreen.ts`).
   */
  wheelZooms: () => boolean = () => false;
  /**
   * Whether a move is let through, before the rules are asked: the tutorial's, which keeps a
   * piece to the gap of the moment (docs/TUTORIAL.md §5). A move held back is cued as a refused
   * one, and its ghost shown red.
   */
  allows: (action: Action) => boolean = () => true;
  zoomWheel: (zoomIn: boolean) => void = () => {};

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: Scene,
    private state: MatchState,
    private humanPlayer: number,
    private readonly submit: (action: Action) => void,
    private readonly cue: (cue: InputCue) => void = () => {},
  ) {}

  /**
   * Another board under the same screen, the person its player `humanPlayer`: a battle royale's
   * move (docs/BATTLE_ROYALE.md §6.2). What was worked out on the old board is forgotten.
   */
  rebind(state: MatchState, humanPlayer: number): void {
    this.state = state;
    this.humanPlayer = humanPlayer;
    this.towerChosen = false;
    this.towerStart = null;
    this.misses = { start: '', count: 0 };
    this.sealing = { key: '', cells: [] };
    this.standing = null;
    this.followCamera();
  }

  attach(): void {
    const move = (event: PointerEvent): void => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.hover = this.scene.tileAt(this.state, this.pointer.x, this.pointer.y);
    };
    const leave = (): void => {
      this.hover = null;
      this.pointer = null;
    };
    const down = (event: PointerEvent): void => {
      if (event.button === 2) {
        this.turn();
        event.preventDefault();
        return;
      }
      move(event);
      this.accept();
    };
    const wheel = (event: WheelEvent): void => {
      event.preventDefault();
      // Up in, down out, where the player has the wheel zoom; a sideways scroll does neither.
      if (this.wheelZooms()) {
        if (event.deltaY !== 0) this.zoomWheel(event.deltaY < 0);
        return;
      }
      this.rotate(event.deltaY > 0 ? 1 : -1);
    };
    const contextMenu = (event: Event): void => event.preventDefault();

    this.canvas.addEventListener('pointermove', move);
    this.canvas.addEventListener('pointerleave', leave);
    this.canvas.addEventListener('pointerdown', down);
    this.canvas.addEventListener('wheel', wheel, { passive: false });
    this.canvas.addEventListener('contextmenu', contextMenu);

    this.detachers = [
      () => this.canvas.removeEventListener('pointermove', move),
      () => this.canvas.removeEventListener('pointerleave', leave),
      () => this.canvas.removeEventListener('pointerdown', down),
      () => this.canvas.removeEventListener('wheel', wheel),
      () => this.canvas.removeEventListener('contextmenu', contextMenu),
    ];
  }

  detach(): void {
    for (const off of this.detachers) off();
    this.detachers = [];
  }

  /** The tile the ghost or the reticle is over, or null; the mouse's, or a controller's. */
  get hoverTile(): { x: number; y: number } | null {
    return this.hover;
  }

  /** Puts the ghost or the reticle over a tile, as a controller moves it (`padMatch.ts`). */
  set hoverTile(tile: { x: number; y: number } | null) {
    this.hover = tile;
    this.pointer = null;
  }

  /**
   * The tile under the mouse again after the camera moved under it (the island zoom): the
   * ghost stays under the pointer rather than on the tile it was over. A controller's ghost
   * keeps its tile, and goes with the board.
   */
  followCamera(): void {
    if (this.pointer !== null)
      this.hover = this.scene.tileAt(this.state, this.pointer.x, this.pointer.y);
  }

  /**
   * Everything the right button does: turn the piece, or switch between a cannon and the
   * tower in the cannon phase. A controller's Turn is this (STEAM.md §8).
   */
  turn(): void {
    if (inputMode(this.state, this.humanPlayer) === 'cannon') this.switchTower();
    else this.rotate(1);
  }

  /** Everything the left button does, at the tile hovered. A controller's Accept is this. */
  accept(): void {
    this.commit();
  }

  /** Turns the ghost to a rotation, as the autopilot shows a bot's piece (`autopilot.ts`). */
  setRotation(rotation: number): void {
    this.rotation = rotation;
  }

  /** Shows the tower's ghost or a cannon's, as the autopilot shows a bot's choice. */
  setTowerChosen(chosen: boolean): void {
    this.towerChosen = chosen;
  }

  /** Resets rotation between phases so a new piece starts upright. */
  resetRotation(): void {
    this.rotation = 0;
  }

  /**
   * Whether the next placement is the player's tower: chosen as each cannon placement opens where
   * they may buy it (the user's, 2026-11-29: usually the right choice), switched by the right
   * button, and only while they may buy it — once bought, or the phase over, a cannon again.
   */
  get placingTower(): boolean {
    this.chooseTowerAtStart();
    if (!this.towerChosen) return false;
    if (!maySwitchTower(this.state, this.humanPlayer)) this.towerChosen = false;
    return this.towerChosen;
  }

  /**
   * As a cannon placement opens — each round's, and a campaign's opening, where its tower may be
   * bought (CAMPAIGN §10) — the ghost is the tower if it may be bought then, a cannon if not; after
   * that only the right button changes it.
   */
  private chooseTowerAtStart(): void {
    const player = this.state.players[this.humanPlayer];
    if (player === undefined || inputMode(this.state, this.humanPlayer) !== 'cannon') {
      this.towerStart = null;
      return;
    }
    const start = `${this.state.round}:${player.openingPlacement}`;
    if (start === this.towerStart) return;
    this.towerStart = start;
    this.towerChosen = maySwitchTower(this.state, this.humanPlayer);
  }

  private switchTower(): void {
    this.chooseTowerAtStart();
    if (!maySwitchTower(this.state, this.humanPlayer)) {
      this.towerChosen = false;
      this.cue('piece_invalid');
      return;
    }
    this.towerChosen = !this.towerChosen;
    this.cue('piece_rotate');
  }

  /**
   * The rotation the held piece goes down in: the one it was dealt in under Stubborn pieces
   * (docs/MUTATORS.md §4.3), the player's own turning otherwise.
   */
  private turned(state: MatchState): number {
    return currentRotation(state, this.humanPlayer) ?? this.rotation;
  }

  /**
   * Rotation is only a verb during the build phase, so only there does it speak; and under
   * Stubborn pieces not at all, the piece held as it was dealt.
   */
  private rotate(by: number): void {
    if (this.state.phase === 'build' && currentRotation(this.state, this.humanPlayer) !== null) {
      return;
    }
    this.rotation += by;
    if (this.state.phase === 'build') this.cue('piece_rotate');
  }

  private commit(): void {
    const tile = this.hover;
    if (tile === null) return;
    const player = this.humanPlayer;

    switch (inputMode(this.state, player)) {
      case 'castle': {
        const castle = this.castleAt(tile.x, tile.y);
        if (castle) this.submit({ kind: 'select_castle', player, castleId: castle.id });
        else this.cue('piece_invalid');
        return;
      }
      case 'fire': {
        // Your own island and a teammate's are refused by the sim, so say so here rather
        // than send it.
        if (!mayTarget(this.state, player, tile.x, tile.y)) this.cue('piece_invalid');
        else this.submit({ kind: 'fire', player, x: tile.x, y: tile.y });
        return;
      }
      case 'piece': {
        const action: Action = {
          kind: 'place_piece',
          player,
          x: tile.x,
          y: tile.y,
          rotation: this.turned(this.state),
        };
        if (!this.allows(action)) {
          this.cue('piece_invalid');
          return;
        }
        if (canPlacePiece(this.state, player, action.rotation, tile.x, tile.y) !== null) {
          this.cue('piece_invalid');
        }
        this.submit(action);
        return;
      }
      case 'cannon': {
        const special = this.placingTower;
        const action: Action = {
          kind: 'place_cannon',
          player,
          x: tile.x,
          y: tile.y,
          ...(special ? { special: true as const } : {}),
        };
        if (!this.allows(action)) {
          this.cue('piece_invalid');
          return;
        }
        const refused = canPlaceCannon(this.state, player, tile.x, tile.y, special) !== null;
        if (refused) this.cue('piece_invalid');
        this.submit(action);
        this.countMiss(refused);
        return;
      }
      default:
        return;
    }
  }

  /** Which cannon placement this is: each round's, and a campaign's opening apart from it. */
  private placementKey(): string {
    const player = this.state.players[this.humanPlayer];
    return `${this.state.round}:${player?.openingPlacement ?? false}`;
  }

  /**
   * A cannon click counted towards skipping the rest: a refused one adds to the run, a placed one
   * ends it. At the ruleset's count the cannons left are given up, the run starting afresh.
   */
  private countMiss(refused: boolean): void {
    const limit = this.state.ruleset.cannons.skipAfterMisses;
    if (limit === null) return;
    const start = this.placementKey();
    if (this.misses.start !== start || !refused) this.misses = { start, count: 0 };
    if (!refused) return;
    this.misses.count++;
    if (this.misses.count < limit) return;
    this.misses.count = 0;
    const skip: Action = { kind: 'skip_cannons', player: this.humanPlayer };
    if (this.allows(skip)) this.submit(skip);
  }

  /**
   * The run of refused cannon clicks towards skipping the rest, for the meter by the cursor; null
   * while the rules have no skipping, or the tutorial's and the training's rails refuse it: a
   * meter filling to nothing there would tell a beginner of a skip that never comes.
   */
  cannonMisses(): { count: number; limit: number } | null {
    const limit = this.state.ruleset.cannons.skipAfterMisses;
    if (limit === null) return null;
    if (!this.allows({ kind: 'skip_cannons', player: this.humanPlayer })) return null;
    const count = this.misses.start === this.placementKey() ? this.misses.count : 0;
    return { count, limit };
  }

  private castleAt(x: number, y: number) {
    const player = this.state.players[this.humanPlayer];
    if (player === undefined) return undefined;
    // A teammate's castle is not on offer in a campaign (CAMPAIGN §6.1).
    return choosableCastles(this.state, player).find(
      (c) => x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h,
    );
  }

  /**
   * What the piece would seal where it is held, remembered until the piece, the tile or
   * the board changes: the ghost is asked for every frame, the enclosure is two floods.
   */
  private sealingFor(cells: readonly (readonly [number, number])[], x: number, y: number): Cell[] {
    let sum = 0;
    const { structure } = this.state;
    for (let i = 0; i < structure.length; i++) sum = (sum * 31 + (structure[i] as number)) | 0;
    const key = `${x},${y},${JSON.stringify(cells)},${sum}`;
    if (key !== this.sealing.key) {
      // By round as well: who is out, which decides whose pockets count, changes only
      // at a resolution.
      const board = sum ^ (this.state.round * 0x9e3779b1);
      if (this.standing?.sum !== board) {
        this.standing = { sum: board, territory: computeEnclosure(this.state).territory };
      }
      const now = this.standing.territory;
      this.sealing = { key, cells: sealingCells(this.state, cells, x, y, now) };
    }
    return this.sealing.cells;
  }

  /**
   * What the overlay should draw this frame. `tickFraction` is how far into the next tick
   * the frame is, so the cursor's reload fills smoothly rather than a tick at a time.
   */
  ghost(tickFraction = 0): Ghost {
    const state = this.state;
    const player = this.humanPlayer;
    const tile = this.hover;
    const me = state.players[player];

    const mode = inputMode(state, player);
    const selectable = mode === 'castle' && me !== undefined ? choosableCastles(state, me) : [];

    if (tile === null) {
      return {
        tile: null,
        cells: [],
        valid: false,
        footprint: null,
        selectable,
        unsealed: [],
        aiming: false,
      };
    }

    switch (mode) {
      case 'piece': {
        const rotation = this.turned(state);
        const cells = pieceCells(currentPieceId(state, player), rotation);
        const valid =
          canPlacePiece(state, player, rotation, tile.x, tile.y) === null &&
          this.allows({
            kind: 'place_piece',
            player,
            x: tile.x,
            y: tile.y,
            rotation,
          });
        const sealing = valid ? this.sealingFor(cells, tile.x, tile.y) : [];
        return {
          tile,
          cells,
          valid,
          footprint: null,
          selectable,
          unsealed: [],
          aiming: false,
          sealing,
        };
      }
      case 'cannon': {
        const special = this.placingTower;
        const tower = special ? (state.players[player]?.special ?? null) : null;
        const [w, h] =
          tower === null
            ? footprintOf(state.ruleset, 'cannon', 1)
            : footprintOf(state.ruleset, variantKind(tower), variantCost(tower));
        const valid =
          canPlaceCannon(state, player, tile.x, tile.y, special) === null &&
          this.allows({
            kind: 'place_cannon',
            player,
            x: tile.x,
            y: tile.y,
            ...(special ? { special: true as const } : {}),
          });
        return {
          tile,
          cells: [],
          valid,
          footprint: { w, h },
          selectable,
          unsealed: [],
          aiming: false,
          tower,
        };
      }
      case 'aim':
        return {
          tile,
          cells: [],
          valid: readyCannons(state, player) > 0 && mayTarget(state, player, tile.x, tile.y),
          footprint: null,
          selectable,
          unsealed: [],
          aiming: true,
          reload: nextReload(state, player, tickFraction),
          impact: impactReadiness(state, player, tickFraction),
          badges: towerBadges(state, player, tickFraction),
          nextTower: nextTowerShot(state, player, tile.x, tile.y),
        };
      case 'fire': {
        const valid =
          findReadyCannon(state, player, tile.x, tile.y) !== null &&
          mayTarget(state, player, tile.x, tile.y);
        return {
          tile,
          cells: [],
          valid,
          footprint: null,
          selectable,
          unsealed: [],
          aiming: true,
          reload: nextReload(state, player, tickFraction),
          impact: impactReadiness(state, player, tickFraction),
          badges: towerBadges(state, player, tickFraction),
          nextTower: nextTowerShot(state, player, tile.x, tile.y),
        };
      }
      case 'castle': {
        const castle = this.castleAt(tile.x, tile.y);
        return {
          tile,
          cells: [],
          valid: castle !== undefined,
          footprint: null,
          selectable,
          unsealed: [],
          aiming: false,
          ...(castle === undefined
            ? {}
            : {
                ring: {
                  tiles: startingRingTiles(state, castle),
                  width: state.width,
                  owner: player,
                },
              }),
        };
      }
      default:
        return {
          tile,
          cells: [],
          valid: false,
          footprint: null,
          selectable,
          unsealed: [],
          aiming: false,
        };
    }
  }
}
