import { isTeamMatch } from './scores.js';
import type { MatchState } from '@bollfort/sim';
import { onLanguageChange, t } from './i18n.js';

/**
 * Out, and watching (PLAN 11.18 Y3): a player knocked out stays to see the match finish,
 * or goes. Their island greys and its banner says so as it happens; this strip stands at
 * the bottom of the screen from then until the end, with the way back to the menu — no
 * asking twice, since there is nothing left to lose.
 */

/** What the strip says, or null when it is not shown: not out, a spectator, or over. */
export function watchingText(state: MatchState, humanPlayer: number): string | null {
  const me = state.players[humanPlayer];
  if (me === undefined || !me.eliminated || state.phase === 'game_over') return null;
  if (!isTeamMatch(state)) return t('watching.out');
  // A member out alone while the rest of the team plays on (the user's, 2026-12-03).
  const teamIn = state.players.some((p) => p.team === me.team && !p.eliminated);
  return teamIn ? t('watching.outTeamPlays') : t('watching.outTeam');
}

export class WatchingStrip {
  private readonly node = document.createElement('div');
  private shown: string | null = null;
  private readonly stopListening: () => void;

  constructor(leave: () => void) {
    this.node.className = 'watching';
    this.node.hidden = true;
    this.node.innerHTML = `<span></span><button class="leave-watching">${t('watching.back')}</button>`;
    this.node.querySelector('button')?.addEventListener('click', leave);
    this.stopListening = onLanguageChange(() => {
      const button = this.node.querySelector('button');
      if (button !== null) button.textContent = t('watching.back');
      this.shown = null;
    });
    document.body.append(this.node);
  }

  update(state: MatchState, humanPlayer: number): void {
    const text = watchingText(state, humanPlayer);
    if (text === this.shown) return;
    this.shown = text;
    this.node.hidden = text === null;
    const line = this.node.querySelector('span');
    if (line !== null) line.textContent = text ?? '';
  }

  destroy(): void {
    this.stopListening();
    this.node.remove();
  }
}
