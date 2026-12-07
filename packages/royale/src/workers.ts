/**
 * Which bots' worker thinks for each board (docs/BATTLE_ROYALE.md BR7, the bots' strength): every
 * worker has a planning budget of its own, so a game's bots plan as many pieces a tick between
 * them as there are workers' budgets. A board new to the game goes to the worker holding fewest,
 * the lowest of those alike, and stays there until it is taken down — the same on the room's pool
 * and in the harness's measure of it (`--slots workers:K`), so the two plan alike.
 */
export class BoardAssignment {
  private readonly held: number[];
  private readonly where = new Map<number, number>();

  constructor(readonly workers: number) {
    if (!Number.isInteger(workers) || workers < 1) {
      throw new Error(`BoardAssignment: ${workers} workers`);
    }
    this.held = new Array<number>(workers).fill(0);
  }

  /** The worker for a board new to the game. */
  assign(board: number): number {
    const known = this.where.get(board);
    if (known !== undefined) return known;
    let worker = 0;
    for (let w = 1; w < this.workers; w++) {
      if ((this.held[w] as number) < (this.held[worker] as number)) worker = w;
    }
    this.held[worker] = (this.held[worker] as number) + 1;
    this.where.set(board, worker);
    return worker;
  }

  /** The worker thinking for a board, or null for one never assigned or taken down. */
  workerOf(board: number): number | null {
    return this.where.get(board) ?? null;
  }

  /** A board taken down: its worker freed of it. */
  release(board: number): void {
    const worker = this.where.get(board);
    if (worker === undefined) return;
    this.where.delete(board);
    this.held[worker] = (this.held[worker] as number) - 1;
  }
}
