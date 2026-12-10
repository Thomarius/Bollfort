import { t } from './i18n.js';
import { withIcon } from './icons.js';

/**
 * Choices in sight (PLAN §11 item 4, MS2): a `<select>` of a few options shown as what it is —
 * a row of buttons (`data-ui="seg"`), a number stepped either way (`"step"`) or a switch
 * (`"switch"`, its first option off and its second on) — one click where a list took two. A
 * choice of too many for a row (`"pick"`, the languages, PLAN §11 item 19 L4) is one button
 * showing the option chosen, opening every option as a grid in a window over the rest.
 *
 * The select stays, hidden, and is still the choice: a click sets it and fires its `change`, so
 * everything that reads or listens to it is as it was, the room's messages and the tests among
 * it.
 * A step shows the option's `data-short` where it has one, as the bots' levels show their
 * number beside their pips rather than "Level 5".
 */

type Kind = 'seg' | 'step' | 'switch' | 'pick';

/** Builds the controls for every select under `root` that asks for one and has none yet. */
export function enhanceChoices(root: ParentNode): void {
  for (const select of root.querySelectorAll<HTMLSelectElement>('select[data-ui]')) {
    if (select.dataset.enhanced === '1') continue;
    select.dataset.enhanced = '1';
    const kind = select.dataset.ui as Kind;
    const control = document.createElement('span');
    control.className = `ui-choice ${kind}`;
    control.setAttribute('role', 'group');
    const label = select.getAttribute('aria-label');
    if (label !== null) control.setAttribute('aria-label', label);
    select.classList.add('replaced');
    select.after(control);
    build(select, control, kind);
    show(select, control, kind);
    select.addEventListener('change', () => show(select, control, kind));
  }
}

/** Chooses the option at `index`, as a person choosing in the list would. */
function pick(select: HTMLSelectElement, index: number): void {
  if (select.disabled || index < 0 || index >= select.options.length) return;
  if (index === select.selectedIndex) return;
  select.selectedIndex = index;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

const shortText = (option: HTMLOptionElement | undefined): string =>
  option === undefined ? '' : (option.dataset.short ?? option.text);

function button(text: string, onClick: () => void, aria?: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (aria !== undefined) b.setAttribute('aria-label', aria);
  b.addEventListener('click', (event) => {
    // Not the label's own: a click inside a label would also go to the hidden select.
    event.preventDefault();
    onClick();
  });
  return b;
}

function build(select: HTMLSelectElement, control: HTMLElement, kind: Kind): void {
  if (kind === 'seg') {
    [...select.options].forEach((option, i) => {
      control.append(button(shortText(option), () => pick(select, i)));
    });
  } else if (kind === 'pick') {
    control.append(button('', () => openPicker(select)));
  } else if (kind === 'step') {
    const out = document.createElement('output');
    control.append(
      button('−', () => pick(select, select.selectedIndex - 1), '−'),
      out,
      button('+', () => pick(select, select.selectedIndex + 1), '+'),
    );
  } else {
    const toggle = button('', () => pick(select, select.selectedIndex === 1 ? 0 : 1));
    toggle.setAttribute('role', 'switch');
    control.append(toggle);
  }
}

function show(select: HTMLSelectElement, control: HTMLElement, kind: Kind): void {
  const at = select.selectedIndex;
  const buttons = [...control.querySelectorAll('button')];
  control.classList.toggle('disabled', select.disabled);
  if (kind === 'seg') {
    buttons.forEach((b, i) => {
      b.classList.toggle('on', i === at);
      b.setAttribute('aria-pressed', String(i === at));
      b.disabled = select.disabled;
    });
  } else if (kind === 'pick') {
    const opener = buttons[0];
    if (opener === undefined) return;
    const option = select.options[at];
    opener.textContent = shortText(option);
    opener.lang = option?.lang ?? '';
    opener.setAttribute('aria-haspopup', 'dialog');
    opener.disabled = select.disabled;
  } else if (kind === 'step') {
    const out = control.querySelector('output');
    if (out !== null) out.textContent = shortText(select.options[at]);
    const [less, more] = buttons;
    if (less !== undefined) less.disabled = select.disabled || at <= 0;
    if (more !== undefined) more.disabled = select.disabled || at >= select.options.length - 1;
  } else {
    const toggle = buttons[0];
    if (toggle === undefined) return;
    toggle.classList.toggle('on', at === 1);
    toggle.setAttribute('aria-checked', String(at === 1));
    toggle.setAttribute('aria-label', select.options[at]?.text ?? '');
    toggle.disabled = select.disabled;
  }
}

/**
 * The window of a choice of many: every option a button in a grid, the chosen one marked and
 * where a controller's focus starts (`data-main`), Close for the way back (`data-back`), and a
 * click on the dimmed page around it closing it too, as the Options' own does. In the Options'
 * overlay and panel, over them. An option's `lang` goes to its button, so each language's name
 * is drawn in its own script's lettering — Chinese and Japanese share characters, drawn apart.
 */
function openPicker(select: HTMLSelectElement): void {
  if (select.disabled) return;
  const root = document.createElement('div');
  root.className = 'how-to-play choice-picker';
  root.setAttribute('role', 'dialog');
  const panel = document.createElement('div');
  panel.className = 'panel';
  const title = select.getAttribute('aria-label');
  if (title !== null) {
    const heading = document.createElement('h2');
    heading.textContent = title;
    panel.append(heading);
    root.setAttribute('aria-label', title);
  }
  let open = true;
  const close = (): void => {
    open = false;
    root.remove();
    removeEventListener('keydown', onKey, true);
  };
  // Gone with the window that holds the choice, as the pause menu takes the Options with it.
  const watch = (): void => {
    if (!open) return;
    if (!select.isConnected) close();
    else requestAnimationFrame(watch);
  };
  // Esc closes this window first, not the pause menu or the Options beneath.
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.stopImmediatePropagation();
    event.preventDefault();
    close();
  };
  const grid = document.createElement('div');
  grid.className = 'choice-grid';
  [...select.options].forEach((option, i) => {
    const choose = button(option.text, () => {
      close();
      pick(select, i);
    });
    if (option.lang !== '') choose.lang = option.lang;
    if (i === select.selectedIndex) {
      choose.classList.add('on');
      choose.setAttribute('aria-pressed', 'true');
      choose.dataset.main = '';
    }
    grid.append(choose);
  });
  const done = button('', close);
  done.innerHTML = withIcon('close', t('credits.close'));
  done.className = 'close quiet';
  done.dataset.back = '';
  panel.append(grid, done);
  root.append(panel);
  root.addEventListener('click', (event) => {
    if (event.target === root) close();
  });
  addEventListener('keydown', onKey, true);
  document.body.append(root);
  requestAnimationFrame(watch);
}
