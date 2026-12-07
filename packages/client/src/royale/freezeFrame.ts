/**
 * A picture of the board held over a battle royale's heavy moments (docs/BATTLE_ROYALE.md BR7):
 * the canvas copied as it was last drawn into a canvas of the page's own, over it, kept moving by
 * a slow push-in the browser's compositor plays — so a stall while the next board's looks are
 * made, or the board is swapped, never shows as the screen stopping — and dissolved into the live
 * board once it has been drawn again.
 *
 * The copy must be taken right after the board is rendered, in the same frame: a WebGL canvas's
 * drawing is gone once the page has been composited. So `capture` asks for it, and the frame loop
 * calls `rendered` after each render.
 */
export class FreezeFrame {
  private readonly picture = document.createElement('canvas');
  private wanted: ((held: boolean) => void) | null = null;
  private holding = false;

  constructor(private readonly source: HTMLCanvasElement) {
    this.picture.className = 'freeze-frame';
    this.picture.setAttribute('aria-hidden', 'true');
  }

  get held(): boolean {
    return this.holding;
  }

  /**
   * The board held as the next frame draws it, and the page given a frame to show the picture
   * before the work begins. False where nothing was held: the work goes on all the same.
   */
  async capture(): Promise<boolean> {
    if (this.holding) return true;
    const held = await new Promise<boolean>((resolve) => {
      this.wanted?.(false);
      this.wanted = resolve;
    });
    if (!held) return false;
    // Two frames: the picture painted and composited before anything holds the thread.
    await new Promise((done) => requestAnimationFrame(done));
    await new Promise((done) => requestAnimationFrame(done));
    return true;
  }

  private drawn: (() => void)[] = [];

  /** The next frame's render done: the live board drawn again under the picture. */
  nextRender(): Promise<void> {
    return new Promise((done) => this.drawn.push(done));
  }

  /** Called by the frame loop right after the board is rendered: takes a copy asked for. */
  rendered(): void {
    const drawn = this.drawn;
    this.drawn = [];
    for (const done of drawn) done();
    const wanted = this.wanted;
    if (wanted === null) return;
    this.wanted = null;
    const { width, height } = this.source;
    const context = this.picture.getContext('2d');
    if (context === null || width === 0 || height === 0) {
      wanted(false);
      return;
    }
    this.picture.width = width;
    this.picture.height = height;
    context.drawImage(this.source, 0, 0);
    // Over the board, under the HUD: the canvas's own place in the page, its size as shown.
    const rect = this.source.getBoundingClientRect();
    Object.assign(this.picture.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    this.picture.classList.remove('leaving');
    this.source.after(this.picture);
    // Restarted from its beginning: the push-in runs through the hold.
    void this.picture.offsetWidth;
    this.picture.classList.add('holding');
    this.holding = true;
    wanted(true);
  }

  /** The live board shown again, the picture dissolving into it. */
  release(): void {
    this.wanted?.(false);
    this.wanted = null;
    if (!this.holding) return;
    this.holding = false;
    this.picture.classList.add('leaving');
    const picture = this.picture;
    const gone = (): void => {
      if (this.holding) return;
      picture.classList.remove('holding', 'leaving');
      picture.remove();
    };
    picture.addEventListener('transitionend', gone, { once: true });
    // Under reduced motion nothing transitions: taken away at once.
    setTimeout(gone, 600);
  }

  destroy(): void {
    this.wanted?.(false);
    this.wanted = null;
    this.holding = false;
    this.picture.remove();
  }
}
