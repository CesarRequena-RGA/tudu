// Sidebar: built-in views, saved views, field settings and where data is saved.

import { removeView } from '../model.js';
import { countTasks, viewsOf } from '../query.js';
import { exportFile, folderSupported, importFile } from '../storage.js';
import { fill, h, icon } from './dom.js';

/** @param {HTMLElement} el */
export function renderSidebar(el, ctx) {
  const { store, ui } = ctx;
  const today = ctx.today();
  const notes = ui.side === 'notes';
  const count = (config) => countTasks(store.data, config, today, notes ? store.data.notes : store.data.tasks);
  const [builtin, ...saved] = viewsOf(store.data, ui.side);

  const viewLink = (view, iconName, removable) =>
    h(
      'li',
      { class: 'nav-item' },
      h(
        'button',
        { type: 'button', class: 'nav-link', 'aria-current': ui.viewId === view.id ? 'page' : null, onclick: () => ctx.selectView(view.id) },
        icon(iconName),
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
            },
          },
          icon('x', 14),
        ),
    );

  fill(el,
    h('div', { class: 'brand' }, h('img', { src: 'icons/icon.svg', alt: '', width: 40, height: 40 }), 'TuDú'),
    sideSwitch(ctx),
    h('nav', { 'aria-label': notes ? 'Note views' : 'Task views' }, h('ul', { class: 'nav' }, viewLink(builtin, builtin.icon, false))),
    h(
      'div',
      { class: 'nav-section' },
      h('h2', { class: 'nav-heading' }, 'My views'),
      saved.length
        ? h('ul', { class: 'nav' }, saved.map((v) => viewLink(v, 'view', true)))
        : h('p', { class: 'muted small' }, 'Set filters, grouping or layout, then “Save view”.'),
    ),
    h(
      'div',
      { class: 'sidebar-footer' },
      !notes && h(
        'label',
        { class: 'switch sidebar-switch' },
        h('input', { type: 'checkbox', role: 'switch', checked: ui.config.showCompleted, onchange: (e) => ctx.setConfig({ showCompleted: e.target.checked }) }),
        h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
        h('span', null, 'Show completed tasks'),
      ),
      h('button', { type: 'button', class: 'nav-link', onclick: () => ctx.openFields() }, icon('sliders'), h('span', { class: 'nav-label' }, 'Fields & tags')),
      storageBlock(ctx),
    ),
  );
}

/** Tasks | Notes: each side keeps its own view, filters and layout. */
function sideSwitch(ctx) {
  const { store, ui } = ctx;
  const today = ctx.today();
  const button = (side, label, iconName, total) =>
    h(
      'button',
      { type: 'button', class: 'seg-btn', 'aria-pressed': String(ui.side === side), onclick: () => ctx.setSide(side) },
      icon(iconName, 16),
      h('span', null, label),
      total > 0 && h('span', { class: 'count' }, total, h('span', { class: 'visually-hidden' }, side === 'tasks' ? ' open tasks' : ' notes')),
    );
  const all = (side) => viewsOf(store.data, side)[0].config;
  return h(
    'div',
    { class: 'seg side-switch', role: 'group', 'aria-label': 'Tasks or notes' },
    button('tasks', 'Tasks', 'check', countTasks(store.data, all('tasks'), today)),
    button('notes', 'Notes', 'note', store.data.notes.length),
  );
}

function storageBlock(ctx) {
  const { store } = ctx;
  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (!confirm('Replace all current tasks (and notes, if the file has them) with the imported file?')) return;
      try {
        store.replace(await importFile(file));
        ctx.toast('Imported');
      } catch {
        ctx.toast('That file could not be read');
      }
    },
  });

  const labels = {
    local: folderSupported ? 'Saved in this browser only' : 'Saved in this browser',
    connected: `Saved to “${store.folderName}”`,
    saving: 'Saving…',
    'needs-permission': `“${store.folderName}” needs access`,
    error: `Not saved: ${store.errorMessage}`,
  };

  return h(
    'div',
    { class: `storage storage-${store.status}` },
    h('p', { class: 'storage-status' }, icon(store.status === 'connected' || store.status === 'saving' ? 'check' : 'folder', 16), labels[store.status]),
    h(
      'div',
      { class: 'storage-actions' },
      folderSupported &&
        h('button', { type: 'button', class: 'link-btn', onclick: () => store.chooseFolder() }, store.folderName ? 'Change folder' : 'Choose folder'),
      h('button', { type: 'button', class: 'link-btn', onclick: () => exportFile(store.exportData()) }, 'Export'),
      h('button', { type: 'button', class: 'link-btn', onclick: () => fileInput.click() }, 'Import'),
      fileInput,
    ),
  );
}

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
      ctx.toast(folderSupported ? 'You can choose a folder anytime from the sidebar.' : 'Use Export in the sidebar to back up your tasks.');
    };
    return fill(el,
      h(
        'div',
        { class: 'banner' },
        folderSupported
          ? h('p', null, h('strong', null, 'Keep your tasks and notes safe. '), 'Pick a folder on your Mac (e.g. Documents/Todos): tasks save there as todos.json, notes as Markdown files in notes/.')
          : h('p', null, 'This browser can’t save to a folder. Tasks and notes are kept in the browser; use ', h('strong', null, 'Export'), ' for backups, or open the app in Chrome, Edge, Arc or Brave.'),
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
