import { Structure, type MatchState, type Phase } from '@bollfort/sim';
import { LANGUAGES, choosePlurals, defaultRuleset } from '@bollfort/config';
import { locales } from '@bollfort/config/locales';
import { describe, expect, it } from 'vitest';

import {
  CASTLES,
  CHOOSE_BARE,
  CHOOSE_PICK,
  CHOOSE_RING,
  COMBAT,
  COMBAT_TARGET,
  CORNER_DIAGONAL,
  CORNER_TURNED,
  GUNS,
  HOW_TO_PLAY,
  SKIP_CLICK,
  SKIP_FULL,
  howToChapters,
  SEAL_CLOSED,
  SEAL_GAP,
  SEAL_OPEN,
  TEAM_CLOSED,
  TEAM_GAP,
  TEAM_OPEN,
  howToSectionFor,
  loopTime,
  span,
} from './howToPlay.js';

describe('how to play', () => {
  it('starts a page at the beginning of its loop when the frame began before it was shown', () => {
    expect(loopTime(1000, 1004, 27000)).toBe(0);
    expect(loopTime(1000 + 27000 + 5, 1000, 27000)).toBe(5);
  });

  it('is twenty-eight pages, each standing still inside its own loop', () => {
    const pages = HOW_TO_PLAY.flatMap((chapter) => chapter.pages);
    expect(pages).toHaveLength(28);
    expect(new Set(pages.map((page) => page.caption)).size).toBe(pages.length);
    for (const page of pages) {
      expect(page.stillMs).toBeGreaterThanOrEqual(0);
      expect(page.stillMs).toBeLessThan(page.loopMs);
    }
  });

  // Twenty words at most (the user's, 2026-12-03; ten before): a caption names the point the
  // picture shows, and the panel keeps three lines for it. Every caption, the controller's and
  // the wheel's too, in every language, since German runs longer than English. A count inside
  // a caption is counted as it reads, in its plural's last form, not as its ICU source.
  it('captions every page in twenty words or fewer, in every language', () => {
    const notCaptions = /^howTo\.(section\.|back$|next$|close$)/;
    for (const language of LANGUAGES) {
      for (const [key, text] of Object.entries(locales[language])) {
        if (!key.startsWith('howTo.') || notCaptions.test(key)) continue;
        const reads = choosePlurals(String(text), {}, () => 'other');
        expect(reads.split(/\s+/).length, `${key} (${language})`).toBeLessThanOrEqual(20);
      }
    }
  });

  it('shows the last block sealing the castle, as the game judges it', () => {
    expect(SEAL_OPEN.enclosure.castleEnclosed[0]).toBe(false);
    expect(SEAL_CLOSED.enclosure.castleEnclosed[0]).toBe(true);
    // The two boards differ by the one block the piece lays, and nothing else.
    const differ = [...SEAL_OPEN.state.structure.keys()].filter(
      (i) => SEAL_OPEN.state.structure[i] !== SEAL_CLOSED.state.structure[i],
    );
    expect(differ).toEqual([SEAL_GAP.y * SEAL_OPEN.state.width + SEAL_GAP.x]);
    expect(SEAL_CLOSED.floodSteps).toBeGreaterThan(0);
  });

  it('lets the sea through a join at a point, and not round a turned corner', () => {
    expect(CORNER_DIAGONAL.enclosure.castleEnclosed[0]).toBe(false);
    expect(CORNER_TURNED.enclosure.castleEnclosed[0]).toBe(true);
    const differ = [...CORNER_DIAGONAL.state.structure.keys()].filter(
      (i) => CORNER_DIAGONAL.state.structure[i] !== CORNER_TURNED.state.structure[i],
    );
    expect(differ).toEqual([2 * CORNER_DIAGONAL.state.width + 7]);
  });

  it('silences the gun outside sealed ground and only that one', () => {
    expect(GUNS.state.cannons).toHaveLength(2);
    expect(GUNS.enclosure.cannonActive.filter(Boolean)).toHaveLength(1);
    const live = GUNS.state.cannons[GUNS.enclosure.cannonActive.indexOf(true)]!;
    expect(GUNS.enclosure.territory[live.y * GUNS.state.width + live.x]).not.toBe(0);
  });

  it('leaves no room in the sealed ring for one more cannon, where the page clicks above all', () => {
    const { state, enclosure } = SKIP_FULL;
    expect(enclosure.castleEnclosed).toEqual([true]);
    expect(enclosure.cannonActive.every(Boolean)).toBe(true);
    const free = (x: number, y: number): boolean =>
      enclosure.territory[y * state.width + x] !== 0 &&
      state.structure[y * state.width + x] === Structure.Empty &&
      !state.cannons.some((c) => x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h);
    const fits = (x: number, y: number): boolean =>
      free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1);
    expect(state.cannons).toHaveLength(8);
    for (let y = 0; y + 1 < state.height; y++) {
      for (let x = 0; x + 1 < state.width; x++) expect(fits(x, y), `${x},${y}`).toBe(false);
    }
    expect(free(SKIP_CLICK.x, SKIP_CLICK.y)).toBe(true);
    // The page is shown only while the default rules skip at all, its count theirs.
    expect(defaultRuleset.cannons.skipAfterMisses).not.toBeNull();
  });

  it('aims at an opponent’s wall', () => {
    const i = COMBAT_TARGET.y * COMBAT.state.width + COMBAT_TARGET.x;
    expect(COMBAT.state.structure[i]).toBe(Structure.Wall);
    expect(COMBAT.state.islandId[i]).toBe(2);
    const gun = COMBAT.state.cannons[0]!;
    expect(COMBAT.state.islandId[gun.y * COMBAT.state.width + gun.x]).toBe(1);
  });

  it('is in sections, the basics first, then the extras, the modes of their own last', () => {
    expect(HOW_TO_PLAY.map((chapter) => chapter.id)).toEqual([
      'basics',
      'building',
      'combat',
      'extras',
      'campaign',
      'royale',
    ]);
    expect(HOW_TO_PLAY.every((chapter) => chapter.pages.length > 0)).toBe(true);
  });

  it('explains the battle royale only while the menu offers it (royale.menuButton)', () => {
    expect(howToChapters(false).map((chapter) => chapter.id)).not.toContain('royale');
    expect(howToChapters(true).map((chapter) => chapter.id)).toContain('royale');
  });

  it('opens from the pause menu at the phase being played, or the one announced', () => {
    const at = (phase: Phase, pendingPhase: Phase | null = null) =>
      howToSectionFor({ phase, pendingPhase });
    expect(at('castle_select')).toBe('building');
    expect(at('build')).toBe('building');
    expect(at('cannon_place')).toBe('combat');
    expect(at('combat')).toBe('combat');
    expect(at('intermission', 'combat')).toBe('combat');
    expect(at('intermission', 'build')).toBe('building');
    expect(at('intermission')).toBe('basics');
    expect(at('game_over')).toBe('basics');
    // A campaign level's pause opens at the campaign's pages, whatever its phase.
    const fleet = { campaign: {} as NonNullable<MatchState['campaign']> };
    expect(howToSectionFor({ phase: 'build', pendingPhase: null, ...fleet })).toBe('campaign');
    expect(howToSectionFor({ phase: 'combat', pendingPhase: null, campaign: null })).toBe('combat');
    // A battle royale's board opens at the battle royale's pages, whatever its phase.
    expect(howToSectionFor({ phase: 'build', pendingPhase: null, ruleset: { royale: true } })).toBe(
      'royale',
    );
  });

  it('rings the chosen castle alone, the island otherwise as it was', () => {
    expect(CHOOSE_RING.enclosure.castleEnclosed).toEqual(
      CHOOSE_RING.state.castles.map((_, k) => k === CHOOSE_PICK),
    );
    const differ = [...CHOOSE_BARE.state.structure.keys()].filter(
      (i) => CHOOSE_BARE.state.structure[i] !== CHOOSE_RING.state.structure[i],
    );
    expect(differ.length).toBeGreaterThan(0);
    for (const i of differ) expect(CHOOSE_RING.state.structure[i]).toBe(Structure.Wall);
  });

  it('seals both castles, two guns standing with the crowned one and one with the other', () => {
    expect(CASTLES.enclosure.castleEnclosed).toEqual([true, true]);
    expect(CASTLES.enclosure.cannonActive).toEqual([true, true, true]);
    const [crowned, other] = CASTLES.state.castles;
    const near = CASTLES.state.cannons.map((gun) =>
      Math.abs(gun.x - crowned!.x) < Math.abs(gun.x - other!.x) ? 0 : 1,
    );
    // In the order the page places them: the crowned castle’s two first.
    expect(near).toEqual([0, 0, 1]);
  });

  it('lets one teammate seal the other’s castle with one block on their island', () => {
    const [red, blue] = TEAM_OPEN.state.castles;
    expect(red!.islandId).toBe(1);
    expect(blue!.islandId).toBe(2);
    expect(TEAM_OPEN.enclosure.castleEnclosed).toEqual([true, false]);
    expect(TEAM_CLOSED.enclosure.castleEnclosed).toEqual([true, true]);
    const gap = TEAM_GAP.y * TEAM_OPEN.state.width + TEAM_GAP.x;
    const differ = [...TEAM_OPEN.state.structure.keys()].filter(
      (i) => TEAM_OPEN.state.structure[i] !== TEAM_CLOSED.state.structure[i],
    );
    expect(differ).toEqual([gap]);
    expect(TEAM_CLOSED.state.islandId[gap]).toBe(2);
  });

  it('runs a span from nothing to whole, and holds either side', () => {
    expect(span(0, 100, 200)).toBe(0);
    expect(span(150, 100, 200)).toBe(0.5);
    expect(span(900, 100, 200)).toBe(1);
  });
});
