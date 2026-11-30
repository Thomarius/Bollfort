import { variantCost, variantKind, type TowerVariant } from '@bollfort/config';

import { escape } from './html.js';
import { t } from './i18n.js';
import { cannonSvg, towerSvg } from './towerIcons.js';
import { TowerPreview } from './towerPreview.js';
import { campaignTowerWhat, towerCostText, towerName } from './towers.js';

/**
 * A campaign tower's "?" (the user's, 2026-11-30): the tower menu's window for one tower — its
 * emblem, name and cost, the preview played by the rules (`towerPreview.ts`), and the whole of
 * what it does to the fleet, which its card has only a line of. The tower menu's own dress, so the
 * two read as one; closed by Done or a click beside it (a pad's back presses Done, `data-back`).
 */
export function openTowerInfo(variant: TowerVariant, click: () => void = () => undefined): void {
  const kind = variantKind(variant);
  const name = towerName(kind);
  const root = document.createElement('div');
  root.className = 'tower-menu tower-info';
  root.innerHTML =
    `<div class="panel" role="dialog" aria-label="${escape(name)}">` +
    `<div class="info-head">${towerSvg(kind, 'currentColor')}<div><h2>${escape(name)}</h2>` +
    `<span class="card-cost">${cannonSvg('currentColor')}${escape(towerCostText(variantCost(variant)))}</span></div></div>` +
    `<p class="info-what">${escape(campaignTowerWhat(variant))}</p>` +
    `<div class="preview"><span class="label">${escape(t('campaign.towerPreview'))}</span></div>` +
    `<div class="foot"><button type="button" class="done" data-back>${escape(t('looks.done'))}</button></div></div>`;
  const preview = new TowerPreview();
  root.querySelector('.preview')!.append(preview.canvas);
  const close = (): void => {
    preview.destroy();
    root.remove();
  };
  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === root || target.closest('.done') !== null) {
      click();
      close();
    }
  });
  document.body.append(root);
  preview.play(variant);
}

/** The "?" on each tower's card under `root`, each opening its tower's window. */
export function wireTowerInfo(root: ParentNode, click: () => void): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('button.card-info')) {
    button.addEventListener('click', () => {
      click();
      openTowerInfo(button.dataset['info'] as TowerVariant, click);
    });
  }
}
