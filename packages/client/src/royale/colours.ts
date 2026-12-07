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

/** Whose colours a board's looks are made in: `matchPalette`'s and `matchShapes`' arguments. */
export interface BoardPalette {
  state: { players: readonly { id: number; team: number }[] };
  colours: readonly number[] | undefined;
}

/** Solo's: every seat a team of its own, the colours by slot. */
const SOLO_SEATS = {
  players: Array.from({ length: BOARD_SLOTS }, (_, id) => ({ id, team: id })),
};

/**
 * A board's palette. Solo, the slots of `seatColours`. Duos (docs/BATTLE_ROYALE.md §8.4), a team
 * match's: each team a family of hues, its members shades of it — the person's team always the
 * first family, the others the next in seat order, and the seats the board has not in pairs after
 * them — so a team reads as one colour and the person's pair looks the same on every board.
 */
export function boardPalette(
  members: readonly number[],
  you: number,
  teamOf: ((player: number) => number | undefined) | null = null,
): BoardPalette {
  if (teamOf === null) return { state: SOLO_SEATS, colours: seatColours(members, you) };
  const own = teamOf(you);
  const order: (number | undefined)[] = [own];
  const teams = members.map((id) => {
    const team = teamOf(id);
    if (!order.includes(team)) order.push(team);
    return order.indexOf(team);
  });
  let next = order.length;
  while (teams.length < BOARD_SLOTS) {
    teams.push(next);
    if (teams.length < BOARD_SLOTS) teams.push(next);
    next++;
  }
  return { state: { players: teams.map((team, id) => ({ id, team })) }, colours: undefined };
}
