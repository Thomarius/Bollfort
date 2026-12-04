import { streamFor } from '@bollfort/sim';

/** The largest table: a seat's spare name is this far on in the shuffled pool. */
const TABLE = 8;

/**
 * A bot's name at a table (ARCHIVE 17b): from the bots' pool (`AiConfig.names`, puns all
 * beginning BOT), shuffled by the table's seed, the seat's own. The seed is fixed while the table
 * is set, so the lobby shows the names the match will play under, as it shows the map; a new
 * map deals new names. A name a person at the table already goes by is passed over for the
 * seat's spare, a table's length further on, so no bot and person share one and the other seats'
 * names stay as they were. Drawn on its own stream: the match's draws are untouched.
 *
 * The server's rooms and the page's local tables both call this, so a room's bots have the same
 * names in every guest's lobby and in the match.
 */
export function botName(
  seed: number,
  seat: number,
  pool: readonly string[],
  people: readonly string[] = [],
): string {
  if (pool.length === 0) return `BOT ${seat + 1}`;
  const order = streamFor(seed, 'bot-names').shuffle([...pool]);
  const taken = new Set(people.map((name) => name.trim().toLowerCase()));
  for (let at = seat; at < order.length; at += TABLE) {
    const name = order[at] as string;
    if (!taken.has(name.toLowerCase())) return name;
  }
  // Every spare taken, or more seats than the pool: the seat's name numbered, which no other
  // seat's can be.
  const base = order[seat % order.length] as string;
  return `${base} ${seat + 1}`;
}
