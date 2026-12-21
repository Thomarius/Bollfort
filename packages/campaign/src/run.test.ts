import { describe, expect, it } from 'vitest';
import {
  defaultCampaignConfig as config,
  defaultRuleset,
  isMinorUpgrade,
  variantCost,
  variantKind,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';

import {
  abandonLevel,
  continueLevel,
  continuesLeft,
  finalStage,
  freeRetry,
  levelSeed,
  levelSetup,
  levelUnderway,
  newCampaign,
  nextLevel,
  recordLevel,
  recordingTag,
  won,
  type LevelOutcome,
} from './run.js';
import { campaignPath } from './path.js';
import { parseCampaignSave } from './save.js';
import {
  awaitingUpgrades,
  chooseTower,
  chooseUpgrade,
  drawMinorOffer,
  drawOffer,
  drawTowerOffer,
  upgradeRules,
} from './upgrades.js';
import { campaignRuleset, levelShape } from './ruleset.js';
import type { CampaignSave } from './save.js';

/** The upgrades the offers draw from: CA18's candidates are not among them yet (§10.1). */
const OFFERED = config.upgrades.offeredKinds;
/** Cards an offer holds: three of six (the user's, 2026-12-01). */
const CARDS = config.upgrades.offered;

const NOW = '2026-11-25T12:00:00.000Z';

/** Every player's offer taken by its first card, and their tower by the first offered. */
function settle(save: CampaignSave): CampaignSave {
  let out = save;
  for (let p = 0; p < out.players.length; p++) {
    const card = out.offers[p]?.[0];
    if (card !== undefined) out = chooseUpgrade(config, out, p, card, NOW);
    const tower = out.towerOffers[p]?.[0];
    if (tower !== undefined) out = chooseTower(out, p, tower, NOW);
  }
  return out;
}

function campaign(difficulty: 'easy' | 'normal' | 'veteran' | 'legend' = 'normal') {
  return newCampaign(config, { id: 'c-1', difficulty, names: ['Ada'], seed: 9, now: NOW });
}

function outcome(cleared: boolean, scores: number[], rounds = 3): LevelOutcome {
  return { cleared, scores, rounds, shape: 'coast', sunk: [4, 1, 0], grunts: 2 };
}

describe('a campaign run', () => {
  it('starts at the first level of its difficulty, saved as the schema has it', () => {
    const normal = campaign();
    expect(nextLevel(config, normal)).toBe(0);
    expect(normal.carry).toEqual({
      scores: [0],
      roundsPlayed: 0,
      continuesUsed: 0,
      upgrades: [[]],
      towers: [null],
    });
    expect(normal.offers).toEqual([null]);
    // Veteran skips level 1, with 500 points for it.
    const veteran = campaign('veteran');
    expect(nextLevel(config, veteran)).toBe(1);
    expect(veteran.carry.scores).toEqual([500]);
    expect(parseCampaignSave(JSON.parse(JSON.stringify(normal)))).toEqual({
      ok: true,
      save: normal,
    });
    expect(parseCampaignSave({ ...normal, version: 1 })).toEqual({ ok: false, reason: 'version' });
    expect(parseCampaignSave({ ...normal, stage: 'x' })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('carries a cleared level on: its bonus and the rounds', () => {
    const save = campaign();
    const after = recordLevel(config, save, outcome(true, [400]), NOW);
    expect(after.stage).toBe(1);
    // 250 for level 1 on top of the 400 scored.
    expect(after.carry).toEqual({
      scores: [650],
      roundsPlayed: 3,
      continuesUsed: 0,
      upgrades: [[]],
      towers: [null],
    });
    expect(after.history).toEqual([
      {
        level: 0,
        shape: 'coast',
        rounds: 3,
        points: [650],
        result: 'cleared',
        sunk: [4, 1, 0],
        grunts: 2,
      },
    ]);
    // The given save is left as it was.
    expect(save.stage).toBe(0);
  });

  it('plays a lost level again from its start, on the same map, a continue doing nothing else', () => {
    const save = recordLevel(config, campaign(), outcome(true, [900]), NOW);
    const lost = recordLevel(config, save, outcome(false, [1100]), NOW);
    expect(lost.defeated).toBe(true);
    expect(lost.finished).toBe(false);
    expect(freeRetry(lost)).toBe(false);
    // The score back to the level's start.
    expect(lost.carry).toEqual(save.carry);
    expect(levelSeed(lost)).toBe(levelSeed(save));
    expect(continuesLeft(config, lost)).toBe(2);
    const again = continueLevel(lost, NOW);
    expect(again.defeated).toBe(false);
    expect(continuesLeft(config, again)).toBe(1);
    expect(levelSetup(config, again)).toEqual(levelSetup(config, save));
  });

  it('names each try at a level for its recording, a level cleared starting the count again', () => {
    const save = campaign();
    expect(recordingTag(save)).toEqual({ id: 'c-1', stage: 0, attempt: 1 });
    const lost = recordLevel(config, save, outcome(false, [0], 1), NOW);
    expect(recordingTag(continueLevel(lost, NOW))).toEqual({
      id: 'c-1',
      stage: 0,
      attempt: 2,
    });
    const lostAgain = recordLevel(config, continueLevel(lost, NOW), outcome(false, [0]), NOW);
    expect(recordingTag(continueLevel(lostAgain, NOW)).attempt).toBe(3);
    const cleared = recordLevel(config, continueLevel(lostAgain, NOW), outcome(true, [500]), NOW);
    expect(recordingTag(cleared)).toEqual({ id: 'c-1', stage: 1, attempt: 1 });
  });

  it('counts a level left before its end as lost, free only in its first round', () => {
    const save = recordLevel(config, campaign(), outcome(true, [900]), NOW);
    expect(save.underway).toBeNull();
    // Nothing underway: nothing to lose.
    expect(abandonLevel(config, save, NOW)).toBe(save);
    const begun = levelUnderway(save, 0, NOW);
    expect(begun.underway).toEqual({ rounds: 0 });
    // Saved as the schema has it, and a save from before the marker reads as between levels.
    expect(parseCampaignSave(JSON.parse(JSON.stringify(begun)))).toEqual({ ok: true, save: begun });
    const { underway: _, ...older } = save;
    expect(parseCampaignSave(older)).toEqual({ ok: true, save });
    // Left in its first round: lost, its retry free.
    const early = abandonLevel(config, levelUnderway(begun, 1, NOW), NOW);
    expect(early.defeated).toBe(true);
    expect(early.underway).toBeNull();
    expect(freeRetry(early)).toBe(true);
    expect(early.history.at(-1)).toEqual({
      level: nextLevel(config, save),
      shape: levelShape(config, nextLevel(config, save), levelSeed(save)),
      rounds: 1,
      points: [0],
      result: 'lost',
      sunk: [0, 0, 0],
      grunts: 0,
      left: true,
    });
    expect(continuesLeft(config, continueLevel(early, NOW))).toBe(2);
    // Left later: a continue, the score back to the level's start.
    const late = abandonLevel(config, levelUnderway(begun, 4, NOW), NOW);
    expect(freeRetry(late)).toBe(false);
    expect(late.carry).toEqual(save.carry);
    expect(continuesLeft(config, continueLevel(late, NOW))).toBe(1);
    expect(recordingTag(continueLevel(late, NOW)).attempt).toBe(2);
    // The rounds never go back, for a page coming back into the level.
    expect(levelUnderway(levelUnderway(begun, 4, NOW), 0, NOW).underway).toEqual({ rounds: 4 });
    // A level ended in the match clears the mark.
    expect(
      recordLevel(config, levelUnderway(begun, 4, NOW), outcome(false, [900]), NOW).underway,
    ).toBeNull();
  });

  it('ends the campaign for a level left with no continue left', () => {
    const save = levelUnderway(campaign('legend'), 2, NOW);
    const left = abandonLevel(config, save, NOW);
    expect(left.finished).toBe(true);
    // In its first round, even Legend plays it again.
    expect(abandonLevel(config, levelUnderway(campaign('legend'), 1, NOW), NOW).finished).toBe(
      false,
    );
  });

  it('forgives a level lost in its first round: no continue spent', () => {
    const save = campaign('legend');
    const lost = recordLevel(config, save, outcome(false, [0], 1), NOW);
    expect(freeRetry(lost)).toBe(true);
    // Legend has no continue, and still plays it again.
    expect(lost.finished).toBe(false);
    const again = continueLevel(lost, NOW);
    expect(again.carry).toEqual(save.carry);
    expect(again.defeated).toBe(false);
  });

  it('ends the campaign at a loss with no continue left, its save kept as the record', () => {
    let save = campaign('veteran');
    save = continueLevel(recordLevel(config, save, outcome(false, [0]), NOW), NOW);
    expect(continuesLeft(config, save)).toBe(0);
    const over = recordLevel(config, save, outcome(false, [0]), NOW);
    expect(over.finished).toBe(true);
    expect(over.defeated).toBe(true);
    expect(won(config, over)).toBe(false);
    // Legend has none at all; Easy's are unlimited.
    expect(recordLevel(config, campaign('legend'), outcome(false, [0]), NOW).finished).toBe(true);
    expect(continuesLeft(config, campaign('easy'))).toBeNull();
  });

  it("offers each player upgrades after the difficulty's levels, saved and chosen once", () => {
    const two = newCampaign(config, {
      id: 'c-2',
      difficulty: 'easy',
      names: ['Ada', 'Bo'],
      seed: 9,
      now: NOW,
    });
    // Easy: after the 1st, 3rd and 5th level played.
    let save = recordLevel(config, two, outcome(true, [0, 0]), NOW);
    expect(awaitingUpgrades(save)).toBe(true);
    const [ada, bo] = save.offers;
    const first = save.offers;
    expect(ada).toHaveLength(CARDS);
    expect(bo).toHaveLength(CARDS);
    // The same campaign offers the same again: drawn from its seed, never at random.
    expect(recordLevel(config, two, outcome(true, [5, 5]), NOW).offers).toEqual(save.offers);
    // A choice not on the offer changes nothing; one on it is the player's, their offer gone.
    const other = OFFERED.find((k) => !(ada as string[]).includes(k)) as UpgradeKind;
    expect(chooseUpgrade(config, save, 0, other, NOW)).toBe(save);
    // A stat card each, so nothing is left to choose: the Special tower card opens a choice of its own.
    const stat = (offer: UpgradeKind[] | null | undefined): UpgradeKind =>
      (offer ?? []).find((k) => k !== 'tower') as UpgradeKind;
    save = chooseUpgrade(config, save, 0, stat(ada), NOW);
    expect(save.carry.upgrades[0]).toEqual([stat(ada)]);
    expect(save.offers[0]).toBeNull();
    expect(awaitingUpgrades(save)).toBe(true);
    save = chooseUpgrade(config, save, 1, stat(bo), NOW);
    expect(awaitingUpgrades(save)).toBe(false);
    expect(parseCampaignSave(JSON.parse(JSON.stringify(save)))).toEqual({ ok: true, save });
    // The 2nd level brings a minor offer (CAMPAIGN §10.2); a level lost and played again none.
    save = recordLevel(config, save, outcome(true, [0, 0]), NOW);
    for (const offer of save.offers) {
      expect(offer).toHaveLength(config.upgrades.minor.offered);
      for (const kind of offer ?? []) expect(isMinorUpgrade(kind)).toBe(true);
    }
    save = settle(save);
    save = continueLevel(recordLevel(config, save, outcome(false, [0, 0]), NOW), NOW);
    expect(save.offers).toEqual([null, null]);
    // The 3rd brings three more, never one already taken.
    save = recordLevel(config, save, outcome(true, [0, 0]), NOW);
    for (const [player, offer] of save.offers.entries()) {
      expect(offer).toHaveLength(CARDS);
      for (const kind of offer ?? []) expect(isMinorUpgrade(kind)).toBe(false);
      for (const kind of offer ?? []) expect(save.carry.upgrades[player]).not.toContain(kind);
    }
    // The 3rd offers the three the 1st did not: every upgrade seen before any comes again.
    expect(save.offers.map((o, p) => [...(o ?? []), ...(first[p] ?? [])].sort())).toEqual([
      [...OFFERED].sort(),
      [...OFFERED].sort(),
    ]);
    save = settle(save);
    // The 4th a minor offer again; the 5th three of the four major ones not chosen.
    save = settle(recordLevel(config, save, outcome(true, [0, 0]), NOW));
    save = recordLevel(config, save, outcome(true, [0, 0]), NOW);
    for (const [player, offer] of save.offers.entries()) {
      const notTaken = OFFERED.filter((k) => !save.carry.upgrades[player]?.includes(k));
      expect(offer).toHaveLength(CARDS);
      for (const kind of offer ?? []) expect(notTaken).toContain(kind);
    }
    // Three major cards and two minor ones.
    expect(levelSetup(config, settle(save)).carry.upgrades[0]).toHaveLength(5);
    // The final battle cleared, nothing is offered: the campaign is won.
    const won6 = recordLevel(config, settle(save), outcome(true, [0, 0]), NOW);
    expect(won6.finished).toBe(true);
    expect(won6.offers).toEqual([null, null]);
  });

  it("always offers Legend's one offer the Special tower, beside two drawn", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const offer = drawOffer(config, seed, 0, 0, [], config.difficulties.legend.alwaysOffered);
      expect(offer?.[0]).toBe('tower');
      expect(offer).toHaveLength(CARDS);
      expect(new Set(offer).size).toBe(CARDS);
    }
    // Taken already, it gives its place back to the walk.
    const later = drawOffer(config, 1, 1, 0, ['tower'], ['tower']);
    expect(later).not.toContain('tower');
  });

  it('opens a choice of three towers with the Special tower card, then brings the one chosen', () => {
    let save = recordLevel(config, campaign(), outcome(true, [0]), NOW);
    save = { ...save, offers: [['tower', 'firstHit']] };
    save = chooseUpgrade(config, save, 0, 'tower', NOW);
    expect(save.offers).toEqual([null]);
    const towers = save.towerOffers[0] as TowerVariant[];
    // Three kinds, all different, never the Frost Cannon; one at cost 2, one at cost 3.
    expect(towers).toHaveLength(3);
    expect(new Set(towers.map(variantKind)).size).toBe(3);
    expect(towers.map(variantKind)).not.toContain('frost');
    expect(towers.slice(0, 2).map(variantCost)).toEqual([2, 3]);
    expect(awaitingUpgrades(save)).toBe(true);
    // Drawn from the seed: the same again.
    expect(drawTowerOffer(config, save.seed, 0, 0)).toEqual(towers);
    expect(chooseTower(save, 0, 'frost2', NOW)).toBe(save);
    save = chooseTower(save, 0, towers[1] as TowerVariant, NOW);
    expect(awaitingUpgrades(save)).toBe(false);
    expect(save.carry.towers).toEqual([towers[1]]);
    const rules = campaignRuleset(config, defaultRuleset, levelSetup(config, save));
    expect(rules.specials.enabled).toBe(true);
    expect(rules.campaign?.upgrades[0]).toMatchObject({ tower: towers[1], towerDiscount: 1 });
    // Never offered again.
    expect(drawOffer(config, save.seed, 2, 0, save.carry.upgrades[0] ?? [])).not.toContain('tower');
  });

  it('offers upgrades after the levels each difficulty names', () => {
    const offered = (difficulty: 'easy' | 'normal' | 'veteran' | 'legend') => {
      let save = campaign(difficulty);
      const after: number[] = [];
      for (let stage = 0; stage < 6; stage++) {
        save = recordLevel(config, save, outcome(true, [0]), NOW);
        if (awaitingUpgrades(save)) {
          after.push(stage + 1);
          save = settle(save);
        }
      }
      return after;
    };
    // Major cards after Easy's 1st, 3rd and 5th, Normal's and Veteran's 2nd and 4th, Legend's 3rd;
    // a minor one after every other level but the last (CAMPAIGN §10.2).
    expect(offered('easy')).toEqual([1, 2, 3, 4, 5]);
    expect(offered('normal')).toEqual([1, 2, 3, 4, 5]);
    expect(offered('veteran')).toEqual([1, 2, 3, 4, 5]);
    expect(offered('legend')).toEqual([1, 2, 3, 4, 5]);
  });

  it('is won after its final battle', () => {
    let save = campaign();
    for (let stage = 0; stage < 6; stage++) {
      expect(finalStage(config, save)).toBe(stage === 5);
      save = recordLevel(config, save, outcome(true, save.carry.scores), NOW);
    }
    expect(save.finished).toBe(true);
    expect(won(config, save)).toBe(true);
    // The bonuses of all six levels: 250 to 1250, and 2000.
    expect(save.carry.scores).toEqual([250 + 500 + 750 + 1000 + 1250 + 2000]);
  });

  it('sets the next level up from the save, the carry its start', () => {
    const save = recordLevel(config, campaign(), outcome(true, [300]), NOW);
    expect(levelSetup(config, save)).toEqual({
      difficulty: 'normal',
      level: 1,
      players: 1,
      seed: levelSeed(save),
      carry: { scores: [550], roundsPlayed: 3, upgrades: [[]], towers: [null] },
    });
  });
});

describe('campaignPath', () => {
  it('lays out every stage, what became of those played, and where the upgrades come', () => {
    let save = newCampaign(config, {
      id: 'c-p',
      difficulty: 'easy',
      names: ['Ada', 'Bo'],
      seed: 9,
      now: NOW,
    });
    let path = campaignPath(config, save);
    expect(path.map((s) => s.state)).toEqual(['next', 'ahead', 'ahead', 'ahead', 'ahead', 'ahead']);
    // Easy's major offers after the 1st, 3rd and 5th, its minor ones between; the final battle
    // brings none. A player's n-th card taken is the n-th offer's, major or minor.
    expect(path.map((s) => s.upgrade?.index ?? null)).toEqual([0, 1, 2, 3, 4, null]);
    expect(path.map((s) => s.upgrade?.minor ?? null)).toEqual([
      false,
      true,
      false,
      true,
      false,
      null,
    ]);
    expect(path.at(-1)?.final).toBe(true);
    // Lost once, then cleared: two tries, its points; the offer open until chosen.
    save = continueLevel(recordLevel(config, save, outcome(false, [0, 0]), NOW), NOW);
    save = recordLevel(config, save, outcome(true, [100, 50]), NOW);
    path = campaignPath(config, save);
    expect(path[0]).toMatchObject({ state: 'cleared', tries: 2 });
    expect(path[0]?.points).toBeGreaterThan(0);
    expect(path[0]?.upgrade?.taken).toEqual([null, null]);
    expect(path[1]?.state).toBe('next');
    const kind = (save.offers[0] ?? []).find((k) => k !== 'tower') as UpgradeKind;
    save = chooseUpgrade(config, save, 0, kind, NOW);
    expect(campaignPath(config, save)[0]?.upgrade?.taken).toEqual([{ kind, tower: null }, null]);
    // Legend's single major offer, after the 3rd, minor ones after the others.
    expect(campaignPath(config, campaign('legend')).map((s) => s.upgrade?.minor ?? null)).toEqual([
      true,
      true,
      false,
      true,
      true,
      null,
    ]);
  });
});

describe('minor upgrades (CAMPAIGN §10.2)', () => {
  it('offers different minor cards, the same for the same campaign, again however often taken', () => {
    const a = drawMinorOffer(config, 9, 0, 0);
    expect(a).toHaveLength(config.upgrades.minor.offered);
    expect(new Set(a).size).toBe(a?.length);
    expect(drawMinorOffer(config, 9, 0, 0)).toEqual(a);
    let save = recordLevel(config, campaign(), outcome(true, [0]), NOW);
    const card = save.offers[0]?.[0] as UpgradeKind;
    save = chooseUpgrade(config, save, 0, card, NOW);
    expect(save.carry.upgrades[0]).toEqual([card]);
    // Taken again where offered again: its copies add up.
    save = { ...save, offers: [[card]] };
    save = chooseUpgrade(config, save, 0, card, NOW);
    expect(save.carry.upgrades[0]).toEqual([card, card]);
  });

  it('adds every copy up in a level’s rules', () => {
    const m = config.upgrades.minor;
    const rules = upgradeRules(config, [
      'weakHull',
      'weakHull',
      'fewerGrunts',
      'sturdyMasonry',
      'steadyPowder',
      'steadyPowder',
      'lookouts',
      'spareGun',
      'chisel',
      'chisel',
      'chisel',
    ]);
    expect(rules).toMatchObject({
      weakHulls: 2 * m.weakHull,
      gruntCull: m.fewerGrunts,
      masonry: m.sturdyMasonry,
      lookouts: m.lookouts,
      openingCannons: m.spareGun,
      roundCannons: 0,
      chisel: 3 * m.chisel,
    });
    expect(rules.shotSpeed).toBeCloseTo(1 + 2 * m.steadyPowder);
    // On top of the major cards' own.
    const both = upgradeRules(config, ['shotSpeed', 'openingCannons', 'steadyPowder', 'spareGun']);
    expect(both.shotSpeed).toBeCloseTo(config.upgrades.shotSpeed + m.steadyPowder);
    expect(both.openingCannons).toBe(config.upgrades.openingCannons + m.spareGun);
  });
});
