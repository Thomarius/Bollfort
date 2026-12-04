import { t } from './i18n.js';

/**
 * The mark of a seat a bot plays (ARCHIVE 17b, the user's): a robot's head before its name in
 * the lobby's seat cards, the HUD's scores and the end screen's table, so nobody takes a bot for
 * a person whatever it is called. Drawn from the seat's own flag, never the name, so a person
 * who calls themselves BOTram online carries none. Before the name, where an ellipsis never cuts
 * it off; in the text's colour, as the menus' icons are.
 */
export function botBadge(): string {
  return (
    `<svg class="bot-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${t('player.bot')}">` +
    '<path d="M12 3.5V7M3 11.5v3M21 11.5v3M9 12h.01M15 12h.01M9.5 15.5h5"/>' +
    '<rect x="5" y="7" width="14" height="11" rx="3"/></svg>'
  );
}
