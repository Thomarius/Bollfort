import { readFileSync } from 'node:fs';

/**
 * Whether the app runs on a Steam Deck (2026-12-09): a battle royale hosted on one takes 32
 * players at most (`royale.room.steamDeckMaxPlayers`, `hostPlayerLimit`), the Deck being measured
 * nowhere and reporting eight threads, which would otherwise count for 64.
 *
 * Steam sets `SteamDeck=1` for what it starts on a Deck; the machine's own name says so anywhere
 * else, the desktop mode's terminal among it: Valve's, an LCD Deck's board "Jupiter" and an OLED's
 * "Galileo" (`/sys/class/dmi/id`). Never a Deck on Windows, where it is not.
 */
export function isSteamDeck(
  env: Record<string, string | undefined> = process.env,
  read: (path: string) => string | null = readQuietly,
  platform: string = process.platform,
): boolean {
  if (env['SteamDeck'] === '1') return true;
  if (platform !== 'linux') return false;
  const vendor = read('/sys/class/dmi/id/sys_vendor')?.trim();
  const board = read('/sys/class/dmi/id/board_name')?.trim();
  return vendor === 'Valve' && (board === 'Jupiter' || board === 'Galileo');
}

function readQuietly(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}
