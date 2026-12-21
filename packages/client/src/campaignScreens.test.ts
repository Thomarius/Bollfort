import {
  defaultArtConfig,
  defaultCampaignConfig as config,
  variantKind,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import {
  chooseTower,
  chooseUpgrade,
  levelSetup,
  newCampaign,
  continueLevel,
  recordLevel,
  type LevelOutcome,
} from '@bollfort/campaign';
import type { Seat } from '@bollfort/protocol';
import { describe, expect, it } from 'vitest';

import { campaignGraphMarkup } from './campaignGraph.js';
import { setLanguage } from './i18n.js';
import { runningOf } from './campaignBoard.js';
import { deleteCampaign, loadCampaign, savedCampaigns, writeCampaign } from './campaignSaves.js';
import {
  campaignMenuMarkup,
  campaignMusic,
  campaignResumeMarkup,
  campaignRoomMarkup,
  campaignStartBlocked,
  defeatMarkup,
  type CampaignRoomView,
  introMarkup,
  levelEndButton,
  levelEndText,
  towerShort,
  upgradeHint,
  upgradeMarkup,
  upgradeName,
  victoryMarkup,
} from './campaignScreens.js';
import { campaignTowerWhat, towerName } from './towers.js';

setLanguage('en');

const NOW = '2026-11-25T12:00:00.000Z';

/** A Storage over a map, as the browser's would hold the saves. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

function campaign(
  difficulty: 'easy' | 'normal' | 'veteran' | 'legend' = 'normal',
  id = 'c-1',
  now = NOW,
) {
  return newCampaign(config, { id, difficulty, names: ['Ada'], seed: 3, now });
}

function outcome(cleared: boolean, score: number, rounds = 3): LevelOutcome {
  return {
    cleared,
    scores: [score],
    rounds,
    shape: 'coast',
    sunk: [5, 1, 0],
    grunts: 4,
  };
}

describe('the campaign screens', () => {
  it('offer the four difficulties, easiest first', () => {
    // A number is kept with its noun by a no-break space; read here as a plain one.
    const markup = campaignMenuMarkup(config, 'veteran', null).replace(/\u00a0/g, ' ');
    const order = [...markup.matchAll(/data-difficulty="(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['easy', 'normal', 'veteran', 'legend']);
    // Chosen by its edge and tick, in the same lettering as the rest, so it keeps its size.
    expect(markup).toContain('class="tile difficulty chosen" data-difficulty="veteran"');
    expect(markup).not.toMatch(/class="[^"]*primary[^"]*" data-difficulty/);
    // Each difficulty's facts, from its config.
    expect(markup).toContain('∞ continues');
    expect(markup).toContain('No continues');
    expect(markup).toContain('Points × 2');
    expect(markup).toContain('Starts at level 2, +500');
    expect(markup).toContain('3 upgrades');
    // The saves are not here: the running ones are under Resume campaign, the finished on the
    // leaderboards (the user's, 2026-12-02).
    expect(markup).not.toContain('saved-list');
    // The colour is chosen where a level is set, not here (the user's, 2026-11-30).
    expect(markup).not.toContain('colour-choice');
  });

  it('list the saves, the one played last first, and delete them', () => {
    const area = memoryStorage();
    writeCampaign(campaign('normal', 'c-1', '2026-11-24T10:00:00.000Z'), area);
    writeCampaign(campaign('veteran', 'c-2'), area);
    area.setItem('bollfort.campaign.c-3', '{"version":9}');
    const saved = savedCampaigns(area);
    expect(saved.map((s) => [s.id, s.kind])).toEqual([
      ['c-2', 'ok'],
      ['c-1', 'ok'],
      ['c-3', 'version'],
    ]);
    const markup = campaignResumeMarkup(config, runningOf(saved), 'all', 'c-1', null);
    expect(markup).toContain('Veteran · Level 1 of 6 · 500 points');
    // Both are solo: no filter to choose from.
    expect(markup).not.toContain('campaign-tabs');
    expect(markup).toContain('Really delete');
    expect(loadCampaign('c-2', area)?.difficulty).toBe('veteran');
    deleteCampaign('c-2', area);
    expect(loadCampaign('c-2', area)).toBeNull();
  });

  it('introduce a level: its number, its shape, the fleet it sends', () => {
    const markup = introMarkup(config, campaign(), 'coast', ['#fff', '#d9a531', '#8fd3f0'], null);
    expect(markup).toContain('Level 1 of 6');
    expect(markup).toContain('A coast');
    expect(markup).toContain('<span>Raiders</span><b>× 10</b>');
    expect(markup).not.toContain('Transports');
    expect(markup).toContain('and another frost ship every 5 rounds');
    expect(markup).toContain('id="campaign-map"');
    expect(markup).not.toContain('Reinforced ships');
    // The last level is the final battle.
    let save = campaign();
    for (let stage = 0; stage < 5; stage++) save = recordLevel(config, save, outcome(true, 0), NOW);
    const final = introMarkup(config, save, 'island', [], null);
    expect(final).toContain('The final battle');
    // From level 4 on, every ship takes one hit more, and the intro says so in a row of the fleet's
    // own, as each kind of ship has (co-op session, 2026-12-05).
    expect(final).toMatch(
      /<li class="reinforced" data-tip="From this level on every ship takes one hit more\.">.*<span>Reinforced ships<\/span><b>\+1 toughness<\/b><\/li>/,
    );
  });

  it('tell a level’s end and lead on: the next level, the level again, or the campaign’s end', () => {
    const start = campaign();
    const cleared = recordLevel(config, start, outcome(true, 400), NOW);
    expect(levelEndText(config, start, cleared, true)).toEqual({
      headline: 'Level 1 cleared!',
      line: 'Score: 650',
    });
    expect(levelEndButton(cleared)).toBe('campaign.next');
    const lost = recordLevel(config, start, outcome(false, 0), NOW);
    expect(levelEndText(config, start, lost, false)).toEqual({
      headline: 'Level 1 lost',
      line: 'Continues left: 2',
    });
    expect(levelEndButton(lost)).toBe('campaign.continueLevel');
    const firstRound = recordLevel(config, start, outcome(false, 0, 1), NOW);
    expect(levelEndText(config, start, firstRound, false).line).toContain('this retry is free');
    expect(levelEndButton(firstRound)).toBe('campaign.tryAgain');
    const legend = campaign('legend');
    const over = recordLevel(config, legend, outcome(false, 0), NOW);
    expect(levelEndText(config, legend, over, false).line).toBe('The campaign is over.');
    expect(levelEndButton(over)).toBe('campaign.campaignEnd');

    const veteran = recordLevel(config, campaign('veteran'), outcome(false, 0), NOW);
    expect(defeatMarkup(config, veteran)).toContain('Continues left: 1');
    expect(defeatMarkup(config, veteran)).toContain('Continue: play it again');
    expect(defeatMarkup(config, veteran)).toContain('id="retry-level"');
    const out = recordLevel(config, continueLevel(veteran, NOW), outcome(false, 0), NOW);
    expect(out.finished).toBe(true);
    expect(defeatMarkup(config, out)).toContain('The campaign is over.');
    expect(defeatMarkup(config, out)).not.toContain('retry-level');
    expect(defeatMarkup(config, out)).not.toContain('class="confetti"');
    expect(campaignMusic(config, out)).toBe('music_defeat');
    expect(campaignMusic(config, veteran)).toBe('music_menu');
    // Lost in its first round: played again for nothing.
    const early = recordLevel(config, campaign('legend'), outcome(false, 0, 1), NOW);
    expect(defeatMarkup(config, early)).toContain('this retry is free');
    expect(defeatMarkup(config, early)).toContain('Play the level again');
  });

  it('list the running campaigns apart from the finished, filtered by their players', () => {
    const area = memoryStorage();
    writeCampaign(campaign('normal', 'c-1'), area);
    writeCampaign(
      newCampaign(config, {
        id: 'c-2',
        difficulty: 'normal',
        names: ['Ada', 'Bo'],
        seed: 3,
        now: NOW,
      }),
      area,
    );
    const over = recordLevel(config, campaign('legend', 'c-3'), outcome(false, 0), NOW);
    writeCampaign(over, area);
    const running = runningOf(savedCampaigns(area));
    expect(running.map((e) => e.id).sort()).toEqual(['c-1', 'c-2']);
    const all = campaignResumeMarkup(config, running, 'all', null, null);
    // A filter where they differ: all, alone and two together, no three.
    expect(all).toContain('data-filter="all"');
    expect(all).toContain('data-filter="2"');
    expect(all).not.toContain('data-filter="3"');
    expect(all).toContain('data-id="c-1"');
    expect(all).toContain('data-id="c-2"');
    const two = campaignResumeMarkup(config, running, 2, null, null);
    expect(two).not.toContain('data-id="c-1"');
    expect(two).toContain('data-id="c-2"');
    // A filter left on a kind no longer saved shows them all again.
    expect(campaignResumeMarkup(config, running, 3, null, null)).toContain('data-id="c-1"');
    expect(campaignResumeMarkup(config, [], 'all', null, null)).toContain('id="create"');
  });

  it('show a level lost with its retry, and the campaign over with its path', () => {
    let save = campaign();
    save = recordLevel(config, save, outcome(true, 1000), NOW);
    const lost = recordLevel(config, save, outcome(false, 1400), NOW);
    const markup = defeatMarkup(config, lost).replace(/\u00a0/g, ' ');
    expect(markup).toContain('Level 2 lost');
    expect(markup).toContain('id="retry-level"');
    expect(markup).toContain('Continues left: 2');
    expect(markup).toContain('path-stage');
    // A teammate waits for the host's choice.
    expect(defeatMarkup(config, lost, false)).not.toContain('id="retry-level"');
  });

  it('show the victory with every level', () => {
    let save = campaign();
    for (let stage = 0; stage < 6; stage++)
      save = recordLevel(config, save, outcome(true, save.carry.scores[0] ?? 0), NOW);
    const markup = victoryMarkup(config, save).replace(/\u00a0/g, ' ');
    expect(markup).toContain('Campaign won!');
    expect(markup).toContain('data-count="5750"');
    // Celebrated as a tournament won is, to its music (2026-12-11).
    expect(markup).toContain('class="confetti"');
    expect(campaignMusic(config, save)).toBe('music_victory');
    expect(markup).toContain('6 of 6 levels cleared');
    expect(markup).toContain('No continue used');
    // Each level on the campaign's path, its points under it.
    expect(markup.match(/class="path-stage/g)).toHaveLength(6);
  });
});

describe("a co-op campaign's room (CAMPAIGN §13)", () => {
  const save = newCampaign(config, {
    id: 'c-coop',
    difficulty: 'normal',
    names: ['Ada', 'Bo'],
    seed: 3,
    now: NOW,
  });
  const seat = (playerId: number, name: string, ready: boolean, connected = true): Seat => ({
    playerId,
    name,
    isBot: false,
    connected,
    ready,
    special: null,
  });
  const view = (over: Partial<CampaignRoomView> = {}): CampaignRoomView => ({
    save,
    level: levelSetup(config, save),
    shape: 'coast',
    seats: [seat(0, 'Ada', false), seat(1, 'Bo', false)],
    playerCount: 2,
    hostId: 0,
    humanPlayer: 0,
    code: 'ABCD',
    invite: null,
    justCleared: false,
    ...over,
  });

  it('offers co-op for two and three in the campaign menu', () => {
    const html = campaignMenuMarkup(config, 'normal', null, 2);
    expect(html).toContain('data-players="1"');
    expect(html).toContain('2 players, online');
    expect(html).toMatch(/class="tile players chosen" data-players="2"/);
  });

  it('offers the colour where a level is set, solo and co-op alike', () => {
    const solo = introMarkup(config, campaign('normal', 'c-colour'), 'coast', [], null, 3);
    expect(solo).toContain('class="colour-choice chosen" data-colour="3"');
    const room = campaignRoomMarkup(
      config,
      view({ seats: [seat(0, 'Ada', true), { ...seat(1, 'Bo', true), colour: 5 }] }),
      [],
    );
    // Bo's colour is not Ada's to take, and says whose it is.
    expect(room).toMatch(/class="colour-choice taken" data-colour="5"[^>]*disabled/);
    expect(room).toContain('data-tip="Bo&#39;s colour"');
  });

  it('holds the start until every seat is taken and everyone is ready', () => {
    expect(campaignStartBlocked(view({ seats: [seat(0, 'Ada', false)] }))).toContain(
      '1 more player',
    );
    expect(campaignStartBlocked(view())).toContain('1 player to be ready');
    expect(
      campaignStartBlocked(view({ seats: [seat(0, 'Ada', false), seat(1, 'Bo', true)] })),
    ).toBe(null);
    expect(
      campaignStartBlocked(view({ seats: [seat(0, 'Ada', false), seat(1, 'Bo', true, false)] })),
    ).not.toBe(null);
  });

  it("shows the host Play and the room's code, and a teammate Ready", () => {
    const host = campaignRoomMarkup(config, view(), ['#fff', '#ec3', '#9df']);
    expect(host).toContain('id="start-level"');
    expect(host).toContain('disabled');
    expect(host).toContain('ABCD');
    expect(host).toContain('Ada');
    const guest = campaignRoomMarkup(config, view({ humanPlayer: 1 }), []);
    expect(guest).toContain('id="ready"');
    expect(guest).not.toContain('id="start-level"');
  });

  it('shows a defeat with its retry to the host alone, and waits without a save', () => {
    const lost = recordLevel(config, save, { ...outcome(false, 10), scores: [10, 5] }, NOW);
    const host = campaignRoomMarkup(config, view({ save: lost, level: null, shape: null }), []);
    expect(host).toContain('id="retry-level"');
    const guest = campaignRoomMarkup(
      config,
      view({ save: lost, level: null, shape: null, humanPlayer: 1 }),
      [],
    );
    expect(guest).not.toContain('id="retry-level"');
    expect(guest).toContain('Waiting for the host');
    expect(campaignRoomMarkup(config, view({ save: null }), [])).toContain('Waiting for the host');
  });

  it('offers each page its own upgrade, and holds the start until every player has chosen', () => {
    // Easy offers after the first level.
    const easy = { ...save, difficulty: 'easy' as const };
    const cleared = recordLevel(config, easy, { ...outcome(true, 100), scores: [100, 80] }, NOW);
    const ready = [seat(0, 'Ada', true), seat(1, 'Bo', true)];
    const at = (over: Partial<CampaignRoomView>): CampaignRoomView =>
      view({ save: cleared, level: levelSetup(config, cleared), seats: ready, ...over });
    expect(campaignStartBlocked(at({}))).toContain('2 players to choose an upgrade');
    const [ada, bo] = cleared.offers;
    const host = campaignRoomMarkup(config, at({}), []);
    for (const kind of ada ?? []) expect(host).toContain(`data-upgrade="${kind}"`);
    // On the solo's own screen, centred, the room's Leave its way out (the user's, 2026-12-05).
    expect(host).toContain('class="menu campaign-upgrade"');
    expect(host).toContain('id="leave"');
    expect(host).not.toContain('campaign-seats');
    const guest = campaignRoomMarkup(config, at({ humanPlayer: 1 }), []);
    for (const kind of bo ?? []) expect(guest).toContain(`data-upgrade="${kind}"`);
    // Ada chose; Bo still to. A card other than the Special tower's, which opens a choice of its own.
    const plain = (offer: UpgradeKind[] | null | undefined): UpgradeKind =>
      (offer ?? []).find((k) => k !== 'tower') as UpgradeKind;
    const half = chooseUpgrade(config, cleared, 0, plain(ada), NOW);
    expect(campaignStartBlocked(at({ save: half }))).toContain('1 player to choose an upgrade');
    const hers = campaignRoomMarkup(config, at({ save: half }), []);
    expect(hers).not.toContain('data-upgrade=');
    expect(hers).toContain('Your upgrades');
    expect(hers).toContain(`<span>${upgradeName(plain(ada))}</span>`);
    // The room again for Ada, Bo's seat saying he is still choosing.
    expect(hers).toContain('campaign-seats');
    expect(hers).toMatch(/Bo<\/b><small>[^<]*choosing an upgrade/);
    const both = chooseUpgrade(config, half, 1, plain(bo), NOW);
    expect(campaignStartBlocked(at({ save: both }))).toBeNull();
  });

  it("shows a solo player's offer as cards, with what each does", () => {
    const solo = newCampaign(config, {
      id: 'c-solo',
      difficulty: 'easy',
      names: ['Ada'],
      seed: 3,
      now: NOW,
    });
    const cleared = recordLevel(config, solo, outcome(true, 100), NOW);
    const html = upgradeMarkup(config, cleared, 0);
    expect(html).toContain('Choose an upgrade');
    expect(html.match(/class="choice-card upgrade"/g)).toHaveLength(3);
    expect(html).toContain('style="--cards:3"');
    expect(upgradeHint(config, 'shotSpeed')).toBe('Shots fly 40% faster.');
    expect(upgradeHint(config, 'firstHit')).toBe('Your first hit on a ship counts 2 times.');
    expect(upgradeHint(config, 'openingCannons')).toBe(
      "+2 cannons at each level's start, +1 every round.",
    );
  });

  it('shows the towers offered after the Special tower card, and the tower taken', () => {
    const solo = newCampaign(config, {
      id: 'c-tower',
      difficulty: 'normal',
      names: ['Ada'],
      seed: 3,
      now: NOW,
    });
    const cleared = recordLevel(config, solo, outcome(true, 100), NOW);
    const card = chooseUpgrade(
      config,
      { ...cleared, offers: [['tower', 'firstHit']] },
      0,
      'tower',
      NOW,
    );
    const html = upgradeMarkup(config, card, 0);
    expect(html).toContain('Choose your special tower');
    expect(html.match(/class="choice-card tower-choice"/g)).toHaveLength(3);
    // Each with its line, and a "?" for the whole of it.
    for (const variant of card.towerOffers[0] ?? []) {
      expect(towerShort(variant)).not.toBe('');
      expect(html).toContain(`data-info="${variant}"`);
    }
    expect(html).toContain('1 cannon cheaper then');
    const tower = card.towerOffers[0]?.[0] as TowerVariant;
    const taken = chooseTower(card, 0, tower, NOW);
    expect(introMarkup(config, taken, 'coast', [], null)).toContain(
      `${towerName(variantKind(tower))} (`,
    );
    expect(campaignTowerWhat('lightning2')).toBe(
      'Strikes at once, then jumps 2 times to ships and soldiers within 4 blocks, a hit each, though 30% of jumps go astray. Fires first whenever it is ready.',
    );
    // The campaign's own levers, not versus play's.
    expect(campaignTowerWhat('biggest2')).toContain('5 seconds');
    expect(campaignTowerWhat('bertha3')).toContain('each tile on a ship is 2 hits');
    expect(campaignTowerWhat('bertha2')).toContain(
      'its middle on a ship is 2 hits, each other tile on a ship a hit',
    );
    expect(campaignTowerWhat('laser3')).toContain('first 2–3 ships');
    expect(campaignTowerWhat('firering2')).toContain('up to 2 hits');
    expect(campaignTowerWhat('firering2')).toContain('6 hits in all at most');
    expect(campaignTowerWhat('firering3')).toContain('8 hits in all at most');
    expect(campaignTowerWhat('haunted2')).toBe(
      "Its shot hits as a cannon's and leaves a ghost where it lands, hit or miss. After 5 seconds of battle the ghost deals 3 hits to the ships and soldiers within 5 blocks, the nearest first; with none in reach it tries again later, battle after battle. Fires first whenever it is ready.",
    );
    expect(campaignTowerWhat('haunted3')).toContain('one either side');
    expect(campaignTowerWhat('haunted3')).toContain('deals 4 hits');
  });

  it("puts the level just cleared over the next one's intro", () => {
    let cleared = recordLevel(config, save, { ...outcome(true, 100), scores: [100, 80] }, NOW);
    // Its minor offers chosen (CAMPAIGN §10.2), so the room goes on to the next level.
    for (const [player, offer] of cleared.offers.entries()) {
      if (offer?.[0] !== undefined) cleared = chooseUpgrade(config, cleared, player, offer[0], NOW);
    }
    const html = campaignRoomMarkup(
      config,
      view({ save: cleared, level: levelSetup(config, cleared), justCleared: true }),
      [],
    );
    expect(html).toContain('Level 1 cleared!');
  });
});

describe("the campaign's graph (CAMPAIGN §14.1)", () => {
  it('shows every level and an upgrade badge wherever the difficulty offers one', () => {
    const count = (html: string, cls: string): number =>
      html.match(new RegExp(`class="${cls}`, 'g'))?.length ?? 0;
    // A badge after every level but the last: major or minor (CAMPAIGN §10.2).
    for (const [difficulty, minor] of [
      ['easy', 2],
      ['normal', 3],
      ['veteran', 3],
      ['legend', 4],
    ] as const) {
      const html = campaignGraphMarkup(config, campaign(difficulty, 'g'));
      expect(count(html, 'path-stage')).toBe(6);
      expect(count(html, 'path-link upgrade')).toBe(5);
      expect(count(html, 'path-link upgrade minor')).toBe(minor);
      expect(html).toContain('aria-current="step"');
      expect(html).toContain('Final battle');
    }
  });

  it('gives each upgrade link one tip, whether chosen or not, alone or in co-op', () => {
    // Tips open on hover, and a mark is inside its link: two tips there would open together.
    const tips = (html: string): number[] =>
      [...html.matchAll(/<li class="path-link upgrade[^]*?<\/li>/g)].map(
        (m) => m[0].match(/data-tip=/g)?.length ?? 0,
      );
    const base = campaign('normal', 'tips');
    expect(tips(campaignGraphMarkup(config, base))).toEqual([1, 1, 1, 1, 1]);
    const alone = { ...base, carry: { ...base.carry, upgrades: [['shotSpeed' as UpgradeKind]] } };
    const aloneHtml = campaignGraphMarkup(config, alone);
    expect(tips(aloneHtml)).toEqual([1, 1, 1, 1, 1]);
    expect(aloneHtml).toMatch(/class="path-upgrade"[^>]*data-tip=/);
    const team = {
      ...alone,
      players: [{ name: 'Ada' }, { name: 'Bo' }],
      carry: { ...alone.carry, upgrades: [['shotSpeed' as UpgradeKind], []] },
    };
    const teamHtml = campaignGraphMarkup(config, team);
    expect(tips(teamHtml)).toEqual([1, 1, 1, 1, 1]);
    expect(teamHtml).toContain('Ada: ');
    expect(teamHtml).toContain('Bo: …');
    // A player a line, the tip's lines kept (co-op session, 2026-12-05).
    expect(teamHtml).toMatch(/data-tip="Ada: [^"]*\nBo: …" data-tip-lines/);
  });

  it("marks each player's upgrade in the colour they chose, not their number's", () => {
    const base = campaign('normal', 'colours');
    const team = {
      ...base,
      players: [{ name: 'Ada', colour: 5 }, { name: 'Bo' }],
      carry: {
        ...base.carry,
        upgrades: [['shotSpeed' as UpgradeKind], ['firstHit' as UpgradeKind]],
      },
    };
    const art = defaultArtConfig.players;
    const marks = (html: string): string[] =>
      [...html.matchAll(/class="path-upgrade" style="color:([^"]+)"/g)].map((m) => m[1]!);
    // The save's colour where it has one, the number's where it has none.
    expect(marks(campaignGraphMarkup(config, team)).slice(0, 2)).toEqual([
      art[5]!.base,
      art[1]!.base,
    ]);
    // The room's seats over the save's.
    expect(marks(campaignGraphMarkup(config, team, [2, 7])).slice(0, 2)).toEqual([
      art[2]!.base,
      art[7]!.base,
    ]);
  });
});
