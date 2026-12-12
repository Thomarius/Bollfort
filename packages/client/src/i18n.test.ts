import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  detectLanguage,
  formatNumber,
  isLanguage,
  language,
  languageOptions,
  listOf,
  onLanguageChange,
  ordinal,
  setLanguage,
  startingLanguage,
  t,
} from './i18n.js';

describe('the texts', () => {
  it('speaks English until told otherwise', () => {
    expect(language()).toBe('en');
    expect(t('menu.play')).toBe('Play');
  });

  it('fills placeholders, numbers as the language writes them', () => {
    expect(t('pause.by', { name: 'Ada' })).toBe('Ada paused the match');
    expect(t('round.labelOf', { round: 3, cap: 10 })).toBe('round 3 / 10');
  });

  it('takes the form a count asks for', () => {
    expect(t('banner.livesLeft', { name: 'Ada', n: 1 })).toBe('Ada — 1 life left');
    expect(t('banner.livesLeft', { name: 'Ada', n: 2 })).toBe('Ada — 2 lives left');
    expect(t('banner.livesLeft', { name: 'Ada', n: 0 })).toBe('Ada — 0 lives left');
  });

  // PLAN L9: a sentence with several counts gives each noun its own count's form.
  it('takes each count’s own form in a sentence', () => {
    expect(t('tower.lightningWhat', { n: 1, r: 4 })).toMatch(/jumps once to walls within 4 blocks/);
    expect(t('tower.lightningWhat', { n: 3, r: 1 })).toMatch(
      /jumps 3 times to walls within 1 block /,
    );
    expect(t('hud.accuracyTip', { hits: 1, shots: 1 })).toBe('1 of 1 shot hit');
    expect(t('tower.biggestWhat', { s: 1.5, n: 13 })).toMatch(/flies 1.5 seconds/);
  });

  it('writes places, lists and decimals in English', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
    ]);
    expect(listOf(['Ada', 'Bo', 'Cy'])).toBe('Ada, Bo and Cy');
    expect(listOf(['Ada', 'Bo'])).toBe('Ada and Bo');
    expect(formatNumber(18.6, 1)).toBe('18.6');
    expect(formatNumber(19, 1)).toBe('19.0');
    expect(formatNumber(1203)).toBe('1203');
  });

  it('leaves a placeholder it was not given, rather than inventing one', () => {
    expect(t('pause.by')).toBe('{name} paused the match');
  });

  it('starts in the browser’s language if it speaks it, else English', () => {
    expect(detectLanguage(['xx-YY', 'en-GB'])).toBe('en');
    expect(detectLanguage(['EN'])).toBe('en');
    expect(detectLanguage(['de-AT', 'en'])).toBe('de');
    expect(detectLanguage(['fr-FR', 'de'])).toBe('fr');
    // Arabic is never to be spoken (PLAN §11 item 19), so it stays the language not known.
    expect(detectLanguage(['ar-EG', 'de'])).toBe('de');
    expect(detectLanguage(['xx'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });

  it('tells the Chinese apart by script, never handing Traditional readers Simplified', () => {
    for (const tag of ['zh', 'zh-CN', 'zh-Hans', 'zh-Hans-CN', 'zh-SG']) {
      expect(detectLanguage([tag, 'en']), tag).toBe('zh-cn');
    }
    for (const tag of ['zh-TW', 'zh-Hant', 'zh-Hant-HK', 'zh-HK', 'zh-MO']) {
      expect(detectLanguage([tag, 'en']), tag).not.toBe('zh-cn');
    }
  });

  // Until European Portuguese is spoken, Portugal's reader gets Brazil's rather than English.
  it('takes another region’s variant of a language before English', () => {
    for (const tag of ['pt-BR', 'pt', 'pt-PT', 'pt-AO']) {
      expect(detectLanguage([tag, 'en']), tag).toBe('pt-br');
    }
  });

  it('takes a language asked for by the address only if it speaks it', () => {
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('xx')).toBe(false);
    expect(isLanguage(null)).toBe(false);
    expect(startingLanguage('en')).toBe('en');
    expect(startingLanguage('de')).toBe('de');
  });

  it('offers every language in its own name, marked as written in it, the current one chosen', () => {
    expect(languageOptions()).toContain('<option value="en" lang="en" selected>English</option>');
    expect(languageOptions()).toContain('<option value="de" lang="de">Deutsch</option>');
    // Hessian is German to the browser, its lettering and its hyphenation.
    expect(languageOptions()).toContain('<option value="hes" lang="de">Hessisch</option>');
  });

  describe('in German', () => {
    beforeEach(() => setLanguage('de'));
    afterEach(() => setLanguage('en'));

    it('speaks German, with its own plurals, places, lists and decimals', () => {
      expect(t('menu.play')).toBe('Spielen');
      expect(t('banner.gainGuns', { n: 1 })).toBe('+1 Kanone');
      expect(t('banner.gainGuns', { n: 2 })).toBe('+2 Kanonen');
      expect(ordinal(3)).toBe('3.');
      expect(listOf(['Ada', 'Bo', 'Cy'])).toBe('Ada, Bo und Cy');
      expect(t('hud.seconds', { seconds: formatNumber(18.6, 1) })).toBe('18,6 s');
    });

    it('tells whoever listens that the language changed', () => {
      const heard: string[] = [];
      const stop = onLanguageChange((language) => heard.push(language));
      setLanguage('en');
      setLanguage('en');
      stop();
      setLanguage('de');
      expect(heard).toEqual(['en']);
    });
  });
});
