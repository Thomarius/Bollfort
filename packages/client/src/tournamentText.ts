import { stepsOf, type Save, type Step, type TournamentSettings } from '@bollfort/tournament';

import {
  applySettings,
  defaultConfigBundle,
  playableMutators,
  TOURNAMENT_LENGTHS,
} from '@bollfort/config';

import { MARKS, playersIcon, UPGRADE_ICONS } from './campaignIcons.js';
import { language, t } from './i18n.js';
import { ICONS } from './icons.js';
import { mutatorSummaryChip } from './mutators.js';
import { chip, rankPips } from './menuParts.js';

/** A tournament in words, for the resume list, the standings and the end. */

/**
 * A step's name as people say it: the knockout's last rounds by their names, Final,
 * Semi-final, Quarter-final, counted back from the final whatever their match sizes, and
 * the rest by number.
 */
export function stageName(save: Save, step: number): string {
  const steps = stepsOf(save);
  const at = steps[step] as Step;
  switch (at.kind) {
    case 'league':
      return t('tournament.stage.league', {
        n: at.matchday + 1,
        of: save.plan.matchdays.length,
      });
    case 'knockout': {
      const fromEnd = save.plan.rounds.length - 1 - at.round;
      if (save.settings.knockout === 'double') {
        if (fromEnd === 0) return t('tournament.stage.winnersFinal');
        if (fromEnd === 1) return t('tournament.stage.winnersSemi');
        return t('tournament.stage.winnersRound', { n: at.round + 1 });
      }
      if (fromEnd === 0) return t('tournament.stage.final');
      if (fromEnd === 1) return t('tournament.stage.semi');
      if (fromEnd === 2) return t('tournament.stage.quarter');
      return t('tournament.stage.round', { n: at.round + 1 });
    }
    case 'losers':
      return at.round === save.plan.losers.length - 1
        ? t('tournament.stage.losersFinal')
        : t('tournament.stage.losersRound', { n: at.round + 1 });
    case 'final':
      return t('tournament.stage.final');
  }
}

/** Whether a step is the tournament's last: its final, the match that decides it. */
export function isLastStep(save: Save, step: number): boolean {
  return step === stepsOf(save).length - 1;
}

/** A step's name, a trophy before it when it is the last (the test session of 2026-10-08). */
export function stageLabel(save: Save, step: number): string {
  return `${isLastStep(save, step) ? '🏆 ' : ''}${stageName(save, step)}`;
}

/** The settings that shape a tournament, in a line: "Medium · League · Double elimination". */
export function settingsLine(settings: TournamentSettings): string {
  const parts = [
    t(`tournament.length.${settings.length}`),
    settings.teamSize === 1 ? t('tournament.alone') : t('lobby.teamsOf', { n: settings.teamSize }),
  ];
  if (settings.league) parts.push(t('tournament.withLeague'));
  parts.push(settings.knockout === 'double' ? t('tournament.double') : t('tournament.single'));
  return parts.join(' · ');
}

/**
 * When a tournament was last played, as the reader says it: today's and yesterday's by the time
 * alone, this year's without the year, older ones in full (the menus' polish, 2026-11-23).
 */
/**
 * The day something was played, without its time: "12 Nov.", the year only when not this one —
 * for a table, where the time is more than its column needs (a campaign's leaderboard).
 */
export function playedOn(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = language() === 'en' ? 'en-GB' : 'de-DE';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(date);
}

export function playedWhen(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = language() === 'en' ? 'en-GB' : 'de-DE';
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date);
  const day = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const daysAgo = Math.round((day(now) - day(date)) / 86_400_000);
  if (daysAgo === 0) return t('tournament.today', { time });
  if (daysAgo === 1) return t('tournament.yesterday', { time });
  const sameYear = date.getFullYear() === now.getFullYear();
  const when = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
  return `${when}, ${time}`;
}

/**
 * The settings that shape a tournament as pills beside its title (the menus' polish, 2026-11-30),
 * as the campaign's screens say where they stand: its length by its pips, the team size, the
 * league, the knockout, the rounds a match, the towers where they are played, and its mutators —
 * every one reviewable on hover, here and in the lobby between its matches, which shows these
 * pills (the user's, 2026-12-03). The rounds as a match plays them: Sprint's over the settings'.
 */
export function settingsChips(settings: TournamentSettings): string {
  const length = TOURNAMENT_LENGTHS.indexOf(settings.length);
  const { ruleset, mutators: config } = defaultConfigBundle;
  const rules = applySettings(
    ruleset,
    {
      maxRounds: settings.maxRounds,
      teamSize: settings.teamSize,
      continues: settings.continues ?? ruleset.elimination.continues,
      specials: settings.specials ?? false,
      mutators: playableMutators(config, settings.mutators ?? []),
    },
    config,
  );
  const chips = [
    chip(rankPips(length, TOURNAMENT_LENGTHS.length), t(`tournament.length.${settings.length}`)),
    chip(
      playersIcon(Math.min(3, settings.teamSize)),
      settings.teamSize === 1
        ? t('lobby.freeForAll')
        : t('lobby.teamsOf', { n: settings.teamSize }),
    ),
    ...(settings.league ? [chip(ICONS.table, t('tournament.withLeague'))] : []),
    chip(
      ICONS.bracket,
      settings.knockout === 'double' ? t('tournament.double') : t('tournament.single'),
    ),
    chip(
      MARKS.rounds,
      t('tournament.roundsChip', { n: rules.scoring.maxRounds ?? settings.maxRounds }),
    ),
    ...(settings.specials ? [chip(UPGRADE_ICONS.tower, t('lobby.specials'))] : []),
    ...mutatorSummaryChip(rules.mutators),
  ];
  return `<div class="chips tournament-chips">${chips.join('')}</div>`;
}
