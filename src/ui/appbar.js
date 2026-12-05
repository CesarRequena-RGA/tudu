// The top bar and the view title: Tasks | Notes switch, the views menu ("All tasks ▾"), the saving
// status chip, the light/dark switch, Settings, and the folder banner.

import { removeView } from '../model.js';
import { countTasks, viewsOf } from '../query.js';
import { folderSupported } from '../storage.js';
import { fill, h, icon } from './dom.js';
import { storageLabel, storageTone } from './settings-dialog.js';
import { closePopover, menuButtonAttrs, openPopover } from './popover.js';
import { effectiveTheme, onThemeChange, toggleTheme } from './theme.js';

/** Tasks | Notes: each side keeps its own view, filters and layout. @param {HTMLElement} el */
export function renderSideSwitch(el, ctx) {
  const { store, ui } = ctx;
  const today = ctx.today();
  const button = (side, label, iconName, total) =>
    h(
      'button',
      { type: 'button', class: 'seg-btn', 'aria-pressed': String(ui.side === side), onclick: () => ctx.setSide(side) },
      icon(iconName, 16),
      h('span', { class: 'side-label' }, label),
      total > 0 && h('span', { class: 'count' }, total, h('span', { class: 'visually-hidden' }, side === 'tasks' ? ' open tasks' : ' notes')),
    );
  const all = (side) => viewsOf(store.data, side)[0].config;
  fill(el,
    h(
      'div',
      { class: 'seg side-switch', role: 'group', 'aria-label': 'Tasks or notes' },
      button('tasks', 'Tasks', 'check', countTasks(store.data, all('tasks'), today)),
      button('notes', 'Notes', 'note', store.data.notes.length),
    ),
  );
}

/** The view's name as a button that opens the list of views. @param {HTMLElement} el */
export function renderViewTitle(el, ctx) {
  const name = ctx.activeView().name;
  fill(el,
    h(
      'button',
      {
        type: 'button',
        class: 'view-picker',
        ...menuButtonAttrs('views'),
        'aria-label': `${name}. Change view`,
        onclick: (event) => openViews(event.currentTarget, ctx),
      },
      h('span', { class: 'view-name' }, name),
      icon('chevron', 18),
    ),
  );
}

/** Built-in view, then "My views", each with its count; saved views can be deleted. */
function openViews(anchor, ctx) {
  const { store, ui } = ctx;
  const today = ctx.today();
  const notes = ui.side === 'notes';
  const count = (config) => countTasks(store.data, config, today, notes ? store.data.notes : store.data.tasks);
  const [builtin, ...saved] = viewsOf(store.data, ui.side);
  const pick = (id) => {
    closePopover();
    ctx.selectView(id);
    /** @type {HTMLElement | null} */ (document.querySelector('#view-title .view-picker'))?.focus();
  };

  const row = (view, iconName, removable) =>
    h(
      'li',
      { class: 'nav-item' },
      h(
        'button',
        { type: 'button', class: 'nav-link', 'aria-current': ui.viewId === view.id ? 'page' : null, onclick: () => pick(view.id) },
        icon(iconName, 16),
        h('span', { class: 'nav-label' }, view.name),
        h('span', { class: 'count' }, count(view.config) || ''),
      ),
      removable &&
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn nav-remove',
            'aria-label': `Delete view ${view.name}`,
            onclick: () => {
              if (!confirm(`Delete the view “${view.name}”? Your ${notes ? 'notes' : 'tasks'} are not affected.`)) return;
              store.update((data) => removeView(data, view.id));
              if (ui.viewId === view.id) ctx.selectView(builtin.id);
              closePopover();
              /** @type {HTMLElement | null} */ (document.querySelector('#view-title .view-picker'))?.focus();
            },
          },
          icon('x', 14),
        ),
    );

  openPopover(anchor, 'views', [
    h(
      'nav',
      { class: 'views-menu', 'aria-label': notes ? 'Note views' : 'Task views' },
      h('ul', { class: 'nav' }, row(builtin, builtin.icon, false)),
      h('p', { class: 'popover-title views-heading' }, 'My views'),
      saved.length
        ? h('ul', { class: 'nav' }, saved.map((v) => row(v, 'view', true)))
        : h('p', { class: 'muted small popover-note' }, 'Set filters, grouping or layout, then “Save view”.'),
    ),
  ]);
  /** @type {HTMLElement | null} */ (document.querySelector('#popover .nav-link[aria-current="page"]'))?.focus();
}

// ---- Top bar actions: status, theme, Settings ---------------------------------------

/**
 * The saving status chip (opens Settings › Storage), the light/dark switch and Settings.
 * Built once, then updated in place so keyboard focus stays put while saving flips the status.
 * @param {HTMLElement} el
 */
export function renderAppbarActions(el, ctx) {
  const { store } = ctx;
  if (!el.firstChild) {
    fill(el,
      h(
        'button',
        { type: 'button', class: 'status-chip', onclick: () => ctx.openSettings('storage') },
        h('span', { class: 'status-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'status-name' }),
      ),
      h('button', { type: 'button', class: 'icon-btn appbar-btn theme-btn', onclick: () => toggleTheme() }),
      h(
        'button',
        { type: 'button', class: 'icon-btn appbar-btn', 'aria-label': 'Settings', 'data-tip': 'Settings', onclick: () => ctx.openSettings() },
        icon('settings', 19),
      ),
    );
    // Follow the system's light/dark changes while no theme is forced.
    onThemeChange(() => updateThemeButton(el));
  }
  const chip = /** @type {HTMLElement} */ (el.querySelector('.status-chip'));
  const label = storageLabel(store);
  chip.setAttribute('aria-label', `${label}. Storage settings`);
  chip.setAttribute('data-tip', label);
  /** @type {HTMLElement} */ (chip.querySelector('.status-dot')).className = `status-dot status-${storageTone(store)}`;
  /** @type {HTMLElement} */ (chip.querySelector('.status-name')).textContent =
    store.status === 'error' ? 'Not saved' : store.folderName || (folderSupported ? 'Browser only' : 'This browser');
  updateThemeButton(el);
}

/** Moon in light mode (switch to dark), sun in dark mode. */
function updateThemeButton(el) {
  const button = /** @type {HTMLElement | null} */ (el.querySelector('.theme-btn'));
  if (!button) return;
  const dark = effectiveTheme() === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  button.setAttribute('aria-label', label);
  button.setAttribute('data-tip', label);
  fill(button, icon(dark ? 'sun' : 'moon', 19));
}

// ---- Banner -----------------------------------------------------------------

/** Top-of-page prompt to connect a folder, shown until the data is safely in one. */
export function renderBanner(el, ctx) {
  const { store } = ctx;
  if (store.status === 'needs-permission') {
    return fill(el,
      h(
        'div',
        { class: 'banner' },
        h('p', null, h('strong', null, 'Reconnect your folder. '), `Your browser needs one click to keep saving to “${store.folderName}”.`),
        h('button', { type: 'button', class: 'btn primary', onclick: () => store.reconnect() }, 'Reconnect'),
      ),
    );
  }
  if (store.status === 'error') {
    return fill(el,
      h(
        'div',
        { class: 'banner banner-error', role: 'alert' },
        h('p', null, h('strong', null, 'Couldn’t save to your folder. '), store.errorMessage, ' Your changes are kept in this browser for now.'),
        h('button', { type: 'button', class: 'btn', onclick: () => store.chooseFolder() }, 'Choose folder'),
      ),
    );
  }
  if (store.status === 'local' && !isDismissed(FOLDER_TIP)) {
    const dismiss = () => {
      dismissForGood(FOLDER_TIP);
      el.replaceChildren();
      ctx.toast(folderSupported ? 'You can choose a folder anytime in Settings.' : 'Use Export in Settings to back up your tasks.');
    };
    return fill(el,
      h(
        'div',
        { class: 'banner' },
        folderSupported
          ? h('p', null, h('strong', null, 'Keep your tasks and notes safe. '), 'Pick a folder on your Mac (e.g. Documents/Todos): tasks save there as todos.json, notes as Markdown files in notes/.')
          : h('p', null, 'This browser can’t save to a folder. Tasks and notes are kept in the browser; use ', h('strong', null, 'Export'), ' in Settings for backups, or open the app in Chrome, Edge, Arc or Brave.'),
        h(
          'div',
          { class: 'banner-actions' },
          h('button', { type: 'button', class: 'btn ghost', onclick: dismiss }, 'Dismiss'),
          folderSupported && h('button', { type: 'button', class: 'btn primary', onclick: () => store.chooseFolder() }, icon('folder', 16), 'Choose folder'),
        ),
      ),
    );
  }
  el.replaceChildren();
}

// Dismissed tips are remembered in this browser (a per-browser preference, not task data).
const FOLDER_TIP = 'simple-todo:dismissed:folder-tip';

/** @param {string} key */
function isDismissed(key) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** @param {string} key */
function dismissForGood(key) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // Storage blocked: the tip just comes back next time.
  }
}
