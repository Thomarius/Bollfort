import type { MatchState } from '@bollfort/sim';

import type { Standings } from './standings.js';

/**
 * A battle royale's banners over the islands (the users' test, 2026-12-07): as a battlefield
 * comes in, through the camera's pull out and the "Fire!" banner, each island carries its player's
 * name, their rank among those still in, and whether a person, a bot or the archnemesis plays it —
 * the person's own island too. They go quickly as the battle begins. They took the place of a card
 * listing the opponents in the pause before, which was hard to take in as the players changed every
 * round. Pure, tested; placed and faded by `BoardLabels.showRoyaleTags`.
 */

export type RoyaleTagKind = 'person' | 'bot' | 'nemesis';

export interface RoyaleTag {
  /** The player on this board, its seat. */
  player: number;
  name: string;
  /** Among those still in, 1 the leader; null before any points, when it is only the draw. */
  rank: number | null;
  kind: RoyaleTagKind;
  /** The person's own island. */
  you: boolean;
}

/** Whether a board is a battlefield waiting for its battle: the banners' time. */
export function tagsShown(
  kind: 'home' | 'battlefield',
  state: Pick<MatchState, 'phase' | 'pendingPhase'>,
): boolean {
  return (
    kind === 'battlefield' && state.phase === 'intermission' && state.pendingPhase === 'combat'
  );
}

/**
 * The banners of a battlefield's players, by seat: `members` are the players of the game in its
 * seats, `you` the person's player in the game.
 */
export function royaleTagsFor(
  players: readonly Pick<MatchState['players'][number], 'id' | 'name' | 'isBot' | 'eliminated'>[],
  members: readonly number[],
  standings: Pick<Standings, 'scored' | 'ranking' | 'nemesis'>,
  you: number,
): RoyaleTag[] {
  return players.flatMap((p) => {
    const id = members[p.id];
    if (id === undefined || p.eliminated) return [];
    const ranked = standings.ranking.find((r) => r.id === id);
    // The archnemesis is a bot of the host's naming, known to the standings by that name.
    const nemesis = standings.nemesis !== null && standings.nemesis.name === p.name;
    return [
      {
        player: p.id,
        name: p.name,
        rank: standings.scored && ranked !== undefined ? ranked.rank : null,
        kind: nemesis ? 'nemesis' : p.isBot ? 'bot' : 'person',
        you: id === you,
      },
    ];
  });
}
