import type { CampaignDifficulty } from '@bollfort/config';
import { teamTotal, type CampaignSave } from '@bollfort/campaign';

import type { SavedCampaign } from './campaignSaves.js';

/**
 * The campaign's leaderboards (the user's, 2026-12-02): every finished campaign on this computer,
 * won or lost, on a board of its difficulty and its number of players — a co-op team's points are
 * its members' together, so it never shares a board with a player alone. Each board keeps its
 * best `campaign.boardSize`; a finished campaign below that is deleted (`prunedIds`), so the
 * finished ones no longer pile up in a list, and there is no Delete for them.
 */

/** A board: a difficulty and a number of players. */
export interface BoardCategory {
  difficulty: CampaignDifficulty;
  players: number;
}

/** The board a finished campaign belongs on. */
export function categoryOf(save: CampaignSave): BoardCategory {
  return { difficulty: save.difficulty, players: save.players.length };
}

/** Best first; on equal points, the one that got there first. */
function better(a: CampaignSave, b: CampaignSave): number {
  return teamTotal(b) - teamTotal(a) || a.playedAt.localeCompare(b.playedAt);
}

function finished(saved: readonly SavedCampaign[]): CampaignSave[] {
  return saved.flatMap((e) => (e.kind === 'ok' && e.save.finished ? [e.save] : []));
}

function sameBoard(save: CampaignSave, category: BoardCategory): boolean {
  return save.difficulty === category.difficulty && save.players.length === category.players;
}

/** A board's campaigns, best first, as many as it keeps. */
export function boardOf(
  saved: readonly SavedCampaign[],
  category: BoardCategory,
  size: number,
): CampaignSave[] {
  return finished(saved)
    .filter((s) => sameBoard(s, category))
    .sort(better)
    .slice(0, size);
}

/** The finished campaigns that place below their board's last: to be deleted. */
export function prunedIds(saved: readonly SavedCampaign[], size: number): string[] {
  const boards = new Map<string, CampaignSave[]>();
  for (const save of finished(saved)) {
    const key = `${save.difficulty}|${save.players.length}`;
    boards.set(key, [...(boards.get(key) ?? []), save]);
  }
  return [...boards.values()].flatMap((board) =>
    board
      .sort(better)
      .slice(size)
      .map((s) => s.id),
  );
}

/** Where a finished campaign stands on its board, from 1; null where it did not place. */
export function placeOf(
  saved: readonly SavedCampaign[],
  save: CampaignSave,
  size: number,
): number | null {
  const at = boardOf(saved, categoryOf(save), size).findIndex((s) => s.id === save.id);
  return at < 0 ? null : at + 1;
}

/** The running campaigns, and the saves that cannot be read, which only a Delete can clear. */
export function runningOf(saved: readonly SavedCampaign[]): SavedCampaign[] {
  return saved.filter((e) => e.kind !== 'ok' || !e.save.finished);
}
