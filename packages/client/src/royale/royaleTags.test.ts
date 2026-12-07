import { describe, expect, it } from 'vitest';

import { royaleTagsFor, tagsShown } from './royaleTags.js';

const player = (id: number, name: string, isBot: boolean, eliminated = false) => ({
  id,
  name,
  isBot,
  eliminated,
});

describe("a battle royale's banners over the islands", () => {
  it('show on a battlefield from its coming in until the battle begins, never at home', () => {
    expect(tagsShown('battlefield', { phase: 'intermission', pendingPhase: 'combat' })).toBe(true);
    expect(tagsShown('battlefield', { phase: 'combat', pendingPhase: null })).toBe(false);
    expect(tagsShown('home', { phase: 'intermission', pendingPhase: 'combat' })).toBe(false);
  });

  it('name each player by seat with their rank, a person, a bot or the archnemesis, the person too', () => {
    // Seats 0–3 of this battlefield are the game's players 7, 2, 11 and 4; the person is 2.
    const players = [
      player(0, 'Ada', false),
      player(1, 'Thomas', false),
      player(2, 'BOT-Rex', true),
      player(3, 'Moriarty', true),
    ];
    const standings = {
      scored: true,
      ranking: [11, 4, 2, 9, 7].map((id, i) => ({ id, name: '', score: 0, rank: i + 1 })),
      nemesis: { name: 'Moriarty', rank: 2 },
    };
    expect(royaleTagsFor(players, [7, 2, 11, 4], standings, 2)).toEqual([
      { player: 0, name: 'Ada', rank: 5, kind: 'person', you: false },
      { player: 1, name: 'Thomas', rank: 3, kind: 'person', you: true },
      { player: 2, name: 'BOT-Rex', rank: 1, kind: 'bot', you: false },
      { player: 3, name: 'Moriarty', rank: 2, kind: 'nemesis', you: false },
    ]);
  });

  it('give no rank before any points, when it would be only the draw, and skip those out', () => {
    const players = [player(0, 'Ada', false), player(1, 'Bo', true, true)];
    const standings = {
      scored: false,
      ranking: [{ id: 5, name: 'Ada', score: 0, rank: 1 }],
      nemesis: null,
    };
    expect(royaleTagsFor(players, [5, 6], standings, 5)).toEqual([
      { player: 0, name: 'Ada', rank: null, kind: 'person', you: true },
    ]);
  });
});
