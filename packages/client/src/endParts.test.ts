import { describe, expect, it } from 'vitest';

import { endingPageMarkup, figureTiles, podiumMarkup, rankCell, ticked } from './endParts.js';

describe('the end screens’ shared parts', () => {
  it('raise the first place in the middle of the podium, crowned, the blocks rising to it', () => {
    const html = podiumMarkup([
      { names: 'Ada', score: 30, place: 1 },
      { names: 'Bo', score: 20, place: 2, you: true },
      { names: 'Cy', score: 10, place: 3 },
      { names: 'Di', place: 4 },
    ]);
    // Shown 2 1 3 4.
    expect([...html.matchAll(/class="names">(\w+)</g)].map((m) => m[1])).toEqual([
      'Bo',
      'Ada',
      'Cy',
      'Di',
    ]);
    expect(html.match(/class="crown"/g)).toHaveLength(1);
    expect(html).toContain('class="step p2 you" style="--rise:2"');
    expect(html).toContain('class="step p1" style="--rise:3"');
    // A place without points shows none.
    expect(html).not.toMatch(/Di<\/span><b/);
    expect(podiumMarkup([])).toBe('');
  });

  it('draw figures as tiles, a share as a meter clamped to whole', () => {
    const html = figureTiles(
      [
        { value: '3 of 4', label: 'ships', share: 1.5 },
        { value: '0', label: 'castles lost', tone: 'good' },
      ],
      'campaign-report',
    );
    expect(html).toContain('class="figure-tiles campaign-report" style="--tiles:2"');
    expect(html).toContain('style="width:100%"');
    expect(html).toContain('class="figure-tile good"');
  });

  it('lay out a run’s end, confetti only for a win', () => {
    const page = {
      classes: 'x',
      emblem: '',
      title: 'T',
      lead: '',
      body: '',
      path: '',
      buttons: '',
    };
    expect(endingPageMarkup(page)).not.toContain('confetti');
    expect(endingPageMarkup({ ...page, celebrate: true })).toContain('class="confetti"');
  });

  it('crown the winner’s row and number every round, or every other beyond twelve', () => {
    expect(rankCell(1, true)).toContain('class="crown"');
    expect(rankCell(2, false)).toBe('<td class="rank">2</td>');
    expect([0, 1, 2].map((i) => ticked(i, 3))).toEqual([true, true, true]);
    expect([0, 1, 12].map((i) => ticked(i, 13))).toEqual([false, true, true]);
  });
});
