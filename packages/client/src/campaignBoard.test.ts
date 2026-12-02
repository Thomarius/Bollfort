import { defaultCampaignConfig as config } from '@bollfort/config';
import {
  chooseUpgrade,
  newCampaign,
  recordLevel,
  teamTotal,
  type CampaignSave,
} from '@bollfort/campaign';
import { describe, expect, it } from 'vitest';

import { boardOf, placeOf, prunedIds, runningOf } from './campaignBoard.js';
import { endingBoard, savedCampaigns, tidyBoards, writeCampaign } from './campaignSaves.js';
import { campaignBoardMarkup, defeatMarkup, victoryMarkup } from './campaignScreens.js';
import { setLanguage } from './i18n.js';

setLanguage('en');

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (i: number) => [...items.keys()][i] ?? null,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
    clear: () => items.clear(),
  };
}

/**
 * A finished campaign: a Legend run, which has no continue, its first level cleared for `points`
 * and its second lost, on `day` of December; `players` alone or together.
 */
function finished(id: string, points: number, day: number, players = 1): CampaignSave {
  const now = `2026-12-${String(day).padStart(2, '0')}T12:00:00.000Z`;
  const names = ['Ada', 'Bo', 'Cy'].slice(0, players);
  let save = newCampaign(config, { id, difficulty: 'legend', names, seed: 3, now });
  const level = (cleared: boolean): void => {
    const scores = save.carry.scores.map((score, k) => score + (cleared && k === 0 ? points : 0));
    save = recordLevel(
      config,
      save,
      { cleared, scores, rounds: 3, shape: 'coast', sunk: [0, 0, 0], grunts: 0 },
      now,
    );
    for (let p = 0; p < save.players.length; p++) {
      const offer = save.offers[p];
      if (offer) save = chooseUpgrade(config, save, p, offer[0]!, now);
    }
  };
  level(true);
  level(false);
  expect(save.finished).toBe(true);
  return save;
}

describe("the campaign's leaderboards", () => {
  it('rank a board by points, the earlier first on equal points', () => {
    const area = memoryStorage();
    writeCampaign(finished('a', 3000, 1), area);
    writeCampaign(finished('b', 5000, 2), area);
    writeCampaign(finished('c', 3000, 3), area);
    const board = boardOf(savedCampaigns(area), { difficulty: 'legend', players: 1 }, 10);
    expect(board.map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(teamTotal(board[0]!)).toBeGreaterThan(teamTotal(board[1]!));
  });

  it('keep each board apart: a team never on a player alone’s', () => {
    const area = memoryStorage();
    writeCampaign(finished('solo', 3000, 1), area);
    writeCampaign(finished('duo', 9000, 2, 2), area);
    const saved = savedCampaigns(area);
    expect(boardOf(saved, { difficulty: 'legend', players: 1 }, 10).map((s) => s.id)).toEqual([
      'solo',
    ]);
    expect(boardOf(saved, { difficulty: 'legend', players: 2 }, 10).map((s) => s.id)).toEqual([
      'duo',
    ]);
    expect(boardOf(saved, { difficulty: 'normal', players: 1 }, 10)).toEqual([]);
  });

  it('delete a finished campaign below its board’s last as it is written, lost or won alike', () => {
    const area = memoryStorage();
    for (let k = 0; k < 10; k++) writeCampaign(finished(`f${k}`, 1000 + k * 100, k + 1), area);
    // A running campaign is never pruned, nor counted.
    const running = newCampaign(config, {
      id: 'run',
      difficulty: 'legend',
      names: ['Ada'],
      seed: 3,
      now: '2026-12-01T12:00:00.000Z',
    });
    writeCampaign(running, area);
    expect(savedCampaigns(area)).toHaveLength(11);
    // An eleventh, better than the worst: the worst goes.
    const better = finished('better', 1050, 20);
    writeCampaign(better, area);
    const ids = savedCampaigns(area).map((e) => e.id);
    expect(ids).toHaveLength(11);
    expect(ids).not.toContain('f0');
    expect(ids).toContain('better');
    expect(placeOf(savedCampaigns(area), better, 10)).toBe(10);
    // One worse than them all does not place, and is gone at once.
    const worse = finished('worse', 10, 21);
    writeCampaign(worse, area);
    expect(savedCampaigns(area).map((e) => e.id)).not.toContain('worse');
    expect(endingBoard(worse, false, area)).toEqual({ place: null, size: 10, opened: false });
    expect(runningOf(savedCampaigns(area)).map((e) => e.id)).toEqual(['run']);
    expect(prunedIds(savedCampaigns(area), 10)).toEqual([]);
  });

  it('sort onto the boards those finished before there were boards, as they open', () => {
    const area = memoryStorage();
    // Written as before the boards: straight into storage, nothing pruned.
    for (let k = 0; k < 12; k++) {
      const save = finished(`old${k}`, 500 + k, k + 1);
      area.setItem(`bollfort.campaign.${save.id}`, JSON.stringify(save));
    }
    expect(prunedIds(savedCampaigns(area), 10).sort()).toEqual(['old0', 'old1']);
    tidyBoards(area, 10);
    expect(savedCampaigns(area)).toHaveLength(10);
  });

  it('show a board with all its places, the first three as medals, each opening on its end', () => {
    const area = memoryStorage();
    writeCampaign(finished('a', 3000, 1), area);
    writeCampaign(finished('b', 5000, 2), area);
    const board = boardOf(savedCampaigns(area), { difficulty: 'legend', players: 1 }, 10);
    const html = campaignBoardMarkup(config, board, { difficulty: 'legend', players: 1 }, 10);
    expect(html.match(/<tr/g)).toHaveLength(11);
    expect(html).toContain('medal-1');
    expect(html).toContain('Lost at level 2');
    expect(html).toContain('data-id="b"');
    expect(html.indexOf('data-id="b"')).toBeLessThan(html.indexOf('data-id="a"'));
    // A tab for each difficulty offered and each number of players, the open ones marked.
    expect(html).toMatch(/class="tab on" role="tab" data-difficulty="legend"/);
    expect(html).toMatch(/class="tab on" role="tab" data-players="1"/);
    expect(html).toContain('data-players="3"');
    const empty = campaignBoardMarkup(config, [], { difficulty: 'easy', players: 3 }, 10);
    expect(empty).toContain('No campaign finished here yet.');
    expect(empty.match(/<tr/g)).toHaveLength(11);
  });

  it('say at a campaign’s end where it placed, and lead on to its board', () => {
    const over = finished('a', 3000, 1);
    const placed = defeatMarkup(config, over, true, { place: 3, size: 10 });
    expect(placed).toContain('Place 3 on the leaderboard');
    expect(placed).toContain('id="to-board"');
    expect(defeatMarkup(config, over, true, { place: null, size: 10 })).toContain(
      'Not among the best 10',
    );
    // Opened from the board: no place said again, and Back returns to it.
    const opened = victoryMarkup(config, over, { place: 1, size: 10, opened: true });
    expect(opened).not.toContain('on the leaderboard');
    expect(opened).not.toContain('id="to-board"');
    expect(opened).toContain('Back to the leaderboard');
  });
});
