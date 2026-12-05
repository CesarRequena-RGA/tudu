// The top bar and the view title: Tasks | Notes switch, the views menu ("All tasks ▾"), Fields &
// tags, the light/dark switch, the ☰ menu (Show completed, where data is saved, backup, connecting
// an AI assistant) and the folder banner.

import { removeView } from '../model.js';
import { countTasks, viewsOf } from '../query.js';
import { exportFile, folderSupported, importFile } from '../storage.js';
import { fill, h, icon } from './dom.js';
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

// ---- Top bar actions: Fields & tags, theme, menu ----------------------------------

/** Where the data is saved, in a few words (the menu button's name and tooltip). */
function storageLabel(store) {
  return {
    local: folderSupported ? 'Saved in this browser only' : 'Saved in this browser',
    connected: `Saved to “${store.folderName}”`,
    saving: 'Saving…',
    'needs-permission': `“${store.folderName}” needs access`,
    error: `Not saved: ${store.errorMessage}`,
  }[store.status];
}

/** ok: saved to the folder · warn: only in the browser, or the folder needs a click · error. */
function storageTone(store) {
  if (store.status === 'connected' || store.status === 'saving') return 'ok';
  if (store.status === 'error') return 'error';
  if (store.status === 'local' && !folderSupported) return 'ok';
  return 'warn';
}

/** One hidden file picker for Import, outside the menu so closing the menu can't remove it. */
let importInput = /** @type {HTMLInputElement | null} */ (null);
function importPicker(ctx) {
  if (importInput) return importInput;
  importInput = /** @type {HTMLInputElement} */ (
    h('input', {
      type: 'file',
      accept: 'application/json,.json',
      hidden: true,
      onchange: async (event) => {
        const input = /** @type {HTMLInputElement} */ (event.target);
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        if (!confirm('Replace all current tasks (and notes, if the file has them) with the imported file?')) return;
        try {
          ctx.store.replace(await importFile(file));
          ctx.toast('Imported');
        } catch {
          ctx.toast('That file could not be read');
        }
      },
    })
  );
  document.body.append(importInput);
  return importInput;
}

/**
 * Fields & tags, the light/dark switch and the ☰ menu (a dot on it shows where data is saved).
 * Built once, then updated in place so keyboard focus stays put while saving flips the status.
 * @param {HTMLElement} el
 */
export function renderAppbarActions(el, ctx) {
  const { store } = ctx;
  if (!el.firstChild) {
    fill(el,
      h(
        'button',
        { type: 'button', class: 'icon-btn appbar-btn', 'aria-label': 'Fields & tags', 'data-tip': 'Fields & tags', onclick: () => ctx.openFields() },
        icon('tag', 19),
      ),
      h('button', { type: 'button', class: 'icon-btn appbar-btn theme-btn', onclick: () => toggleTheme() }),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn appbar-btn app-menu-btn',
          ...menuButtonAttrs('app-menu'),
          onclick: (event) => openAppMenu(event.currentTarget, ctx),
        },
        icon('menu', 20),
        h('span', { class: 'status-dot', 'aria-hidden': 'true' }),
      ),
    );
    // Follow the system's light/dark changes while no theme is forced.
    onThemeChange(() => updateThemeButton(el));
  }
  const menu = /** @type {HTMLElement} */ (el.querySelector('.app-menu-btn'));
  menu.setAttribute('aria-label', `Menu. ${storageLabel(store)}`);
  menu.setAttribute('data-tip', storageLabel(store));
  /** @type {HTMLElement} */ (menu.querySelector('.status-dot')).className = `status-dot status-${storageTone(store)}`;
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

/** The ☰ menu: Show completed, where data is saved, backup, and connecting an AI assistant (MCP). */
function openAppMenu(anchor, ctx) {
  const { store } = ctx;
  const item = (iconName, label, onClick) =>
    h('li', { role: 'none' }, h('button', { type: 'button', role: 'menuitem', onclick: onClick }, icon(iconName, 18), h('span', null, label)));
  const close = (fn) => () => {
    closePopover();
    fn();
  };

  openPopover(
    anchor,
    'app-menu',
    [
      h(
        'div',
        { class: 'app-menu' },
        // Applies to tasks; listed on the Notes side too, so the menu is always the same.
        h(
          'label',
          { class: 'switch menu-switch' },
          h('input', { type: 'checkbox', role: 'switch', checked: ctx.showCompleted(), onchange: (e) => ctx.setShowCompleted(e.target.checked) }),
          h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
          h('span', null, 'Show completed tasks'),
        ),
        h('div', { class: 'menu-sep', role: 'separator' }),
        storageRow(ctx),
        h(
          'div',
          { class: 'menu-row backup-row', role: 'group', 'aria-label': 'Backup' },
          h('button', { type: 'button', class: 'menu-chip', onclick: close(() => exportFile(store.exportData())) }, icon('download', 16), 'Export'),
          h('button', { type: 'button', class: 'menu-chip', onclick: close(() => importPicker(ctx).click()) }, icon('upload', 16), 'Import…'),
        ),
        h('div', { class: 'menu-sep', role: 'separator' }),
        h('ul', { class: 'menu', role: 'menu', 'aria-label': 'Connections' }, item('sparkle', 'Connect an AI assistant (MCP)…', close(() => ctx.openMcp()))),
        signature(),
      ),
    ],
    'right',
  );
  /** @type {HTMLElement | null} */ (document.querySelector('#popover input[role="switch"]'))?.focus();
}

// The author's signature at the foot of the ☰ menu.
const REPO_URL = 'https://github.com/CesarRequena-RGA/tudu';
const AUTHOR = 'Cesar Requena';
const AUTHOR_URL = 'https://www.linkedin.com/in/cesar-requena-dalessio/';

function signature() {
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  return h(
    'footer',
    { class: 'menu-footer' },
    'TuDú is an ',
    link(REPO_URL, 'open source'),
    ', local tool made by ',
    AUTHOR_URL ? link(AUTHOR_URL, AUTHOR) : AUTHOR,
    '.',
  );
}

/** One line: the folder (or this browser), its state, and the one thing to do about it. */
function storageRow(ctx) {
  const { store } = ctx;
  const name = store.folderName ? `“${store.folderName}”` : 'This browser';
  const detail = {
    connected: 'Saved',
    saving: 'Saving…',
    'needs-permission': 'Needs one click to keep saving',
    error: 'Not saved',
    local: folderSupported ? 'Only here: choose a folder to keep them safe' : 'Use Export for backups',
  }[store.status];
  const act = (label, fn) =>
    h('button', { type: 'button', class: 'link-btn', onclick: () => { closePopover(); fn(); } }, label);
  const action =
    store.status === 'needs-permission'
      ? act('Reconnect', () => store.reconnect())
      : folderSupported && act(store.folderName ? 'Change' : 'Choose', () => store.chooseFolder());
  return h(
    'div',
    { class: `menu-row storage-row storage-${storageTone(store)}` },
    icon(store.status === 'connected' || store.status === 'saving' ? 'check' : 'folder', 18),
    h('div', { class: 'storage-text' }, h('span', { class: 'storage-name' }, name), h('span', { class: 'storage-detail' }, detail)),
    action,
  );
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
      ctx.toast(folderSupported ? 'You can choose a folder anytime from the ☰ menu.' : 'Use Export in the ☰ menu to back up your tasks.');
    };
    return fill(el,
      h(
        'div',
        { class: 'banner' },
        folderSupported
          ? h('p', null, h('strong', null, 'Keep your tasks and notes safe. '), 'Pick a folder on your Mac (e.g. Documents/Todos): tasks save there as todos.json, notes as Markdown files in notes/.')
          : h('p', null, 'This browser can’t save to a folder. Tasks and notes are kept in the browser; use ', h('strong', null, 'Export'), ' in the ☰ menu for backups, or open the app in Chrome, Edge, Arc or Brave.'),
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
