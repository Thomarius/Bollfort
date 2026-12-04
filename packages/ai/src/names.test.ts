import { defaultConfigBundle } from '@bollfort/config';
import { describe, expect, it } from 'vitest';

import { botName } from './names.js';

const pool = defaultConfigBundle.ai.names;
const table = (seed: number, people: string[] = []): string[] =>
  Array.from({ length: 8 }, (_, seat) => botName(seed, seat, pool, people));

describe("the bots' names", () => {
  it('all begin BOT, so nobody takes a bot for a person', () => {
    for (const name of pool) expect(name.startsWith('BOT')).toBe(true);
  });

  it('are dealt by the seed, no two alike at a table, the same for every caller', () => {
    const names = table(7);
    expect(new Set(names).size).toBe(8);
    for (const name of names) expect(pool).toContain(name);
    expect(table(7)).toEqual(names);
    // Another map, other names.
    expect(table(8)).not.toEqual(names);
  });

  it("pass over a person's name, keeping every other seat's", () => {
    const names = table(3);
    const person = names[2] as string;
    const after = table(3, [person.toLowerCase()]);
    expect(after[2]).not.toBe(person);
    expect(pool).toContain(after[2]);
    expect(new Set(after).size).toBe(8);
    expect(after.filter((_, seat) => seat !== 2)).toEqual(names.filter((_, seat) => seat !== 2));
  });

  it('are numbered when every name the seat could have is taken', () => {
    expect(botName(1, 0, ['BOTram'], ['BOTram'])).toBe('BOTram 1');
    expect(botName(1, 3, [], [])).toBe('BOT 4');
  });
});
