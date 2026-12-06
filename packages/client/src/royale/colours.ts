/** The most players on a board, and so the colours a board's looks are made with. */
export const BOARD_SLOTS = 8;

/**
 * Slots by seat: the person's the first, the others the next in seat order; then the slots left,
 * for seats the board has not, so that a look made for one board draws any other without a
 * player it has no colour for, through the frames of a swap.
 */
export function seatColours(members: readonly number[], you: number): number[] {
  let next = 1;
  const slots = members.map((id) => (id === you ? 0 : next++));
  while (slots.length < BOARD_SLOTS) slots.push(next++);
  return slots;
}
