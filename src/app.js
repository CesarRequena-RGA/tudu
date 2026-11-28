// Entry point: wires the store, the view state and the UI together.

import { todayISO } from './dates.js';
import { addView, defaultViewConfig, normalizeViewConfig, updateView } from './model.js';
import { BUILTIN_VIEWS } from './query.js';
import { createStore } from './store.js';
import { fill, icon } from './ui/dom.js';
import { openFieldsDialog } from './ui/fields-dialog.js';
import { setupDrag } from './ui/drag.js';
import { setupQuickAdd } from './ui/quick-add.js';
import { renderBanner, renderSidebar } from './ui/sidebar.js';
import { openTaskPanel, refreshTaskPanel } from './ui/task-panel.js';
import { renderTasks } from './ui/task-list.js';
import { renderFilters, renderGroupControl, renderLayoutSwitch, renderViewActions } from './ui/toolbar.js';

const UI_KEY = 'simple-todo:ui';
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const store = createStore();

/** View state is a per-browser convenience, so it lives in localStorage, not in the data file. */
const ui = loadUi();

function loadUi() {
  try {
    const saved = JSON.parse(localStorage.getItem(UI_KEY) ?? 'null');
    if (saved?.config) return { viewId: saved.viewId ?? 'all', config: { ...normalizeViewConfig(saved.config), search: '' } };
  } catch {
    /* ignore */
  }
  return { viewId: 'all', config: defaultViewConfig() };
}

function saveUi() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(ui));
  } catch {
    /* ignore */
  }
}

/** Everything the UI modules need, in one place. */
const ctx = {
  store,
  ui,
  today: () => todayISO(),

  /** @param {Partial<import('./model.js').ViewConfig>} patch */
  setConfig(patch) {
    Object.assign(ui.config, patch);
    saveUi();
    render();
  },

  /** @param {string} viewId */
  selectView(viewId) {
    const view = [...BUILTIN_VIEWS, ...store.data.views].find((v) => v.id === viewId) ?? BUILTIN_VIEWS[0];
    ui.viewId = view.id;
    // Search and "Show completed tasks" carry over between views.
    ui.config = { ...normalizeViewConfig(structuredClone(view.config)), search: ui.config.search, showCompleted: ui.config.showCompleted };
    saveUi();
    closeSidebar();
    render();
  },

  /** The selected view (built-in or saved). */
  activeView() {
    return [...BUILTIN_VIEWS, ...store.data.views].find((v) => v.id === ui.viewId) ?? BUILTIN_VIEWS[0];
  },

  /** Saves the current filters/grouping/layout as a new view and switches to it. @param {string} name */
  saveAsView(name) {
    let id = '';
    store.update((data) => (id = addView(data, name, { ...ui.config, search: '', showCompleted: false }).id));
    ctx.selectView(id);
    toast(`Saved view “${name.trim()}”`);
  },

  /** Overwrites the selected saved view with the current settings. */
  updateCurrentView() {
    const view = ctx.activeView();
    if (view.id === 'all') return;
    store.update((data) => updateView(data, view.id, ui.config));
    toast(`Updated “${view.name}”`);
  },

  /** @param {string} taskId */
  openTask(taskId) {
    openTaskPanel($('task-dialog'), ctx, taskId);
  },

  openFields() {
    openFieldsDialog($('fields-dialog'), ctx);
  },

  toast,
  render,
};


function render() {
  const name = ctx.activeView().name;
  document.title = `${name} · Simple Todo`;
  $('view-title').textContent = name;
  renderSidebar($('sidebar'), ctx);
  renderViewActions($('view-actions'), ctx);
  renderLayoutSwitch($('layout-switch'), ctx);
  renderFilters($('filters'), ctx);
  renderGroupControl($('group-control'), ctx);
  renderBanner($('banner'), ctx);
  renderTasks($('tasks'), ctx);
}

let toastTimer = 0;
/**
 * Shows a short message, optionally with one action such as Undo.
 * @param {string} message @param {{ label: string, onClick: () => void }} [action]
 */
function toast(message, action) {
  const el = $('toast');
  const hide = () => el.classList.remove('show');
  fill(el, message);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      action.onClick();
      hide();
    });
    el.append(button);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 5000 : 2500);
}

// ---- Quick add -------------------------------------------------------------

setupQuickAdd(/** @type {HTMLFormElement} */ ($('quick-add')), /** @type {HTMLInputElement} */ ($('quick-add-input')), ctx);

setupDrag($('tasks'), ctx);

// ---- Search ----------------------------------------------------------------

const search = /** @type {HTMLInputElement} */ ($('search'));
search.value = ui.config.search;
search.addEventListener('input', () => {
  ui.config.search = search.value;
  renderTasks($('tasks'), ctx);
});

// ---- Mobile sidebar -------------------------------------------------------

const menuBtn = $('menu-btn');
menuBtn.append(icon('menu'));
function closeSidebar() {
  document.body.classList.remove('sidebar-open');
  menuBtn.setAttribute('aria-expanded', 'false');
  $('scrim').hidden = true;
}
menuBtn.addEventListener('click', () => {
  document.body.classList.add('sidebar-open');
  menuBtn.setAttribute('aria-expanded', 'true');
  $('scrim').hidden = false;
});
$('scrim').addEventListener('click', closeSidebar);

// ---- Keyboard shortcuts ---------------------------------------------------

document.addEventListener('keydown', (event) => {
  const target = /** @type {HTMLElement} */ (event.target);
  const typing = target.closest('input, textarea, select, [contenteditable="true"]');
  if (event.key === 'Escape' && typing === search && search.value) {
    search.value = '';
    search.dispatchEvent(new Event('input'));
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
  if (event.key === 'q' || event.key === 'n') {
    event.preventDefault();
    $('quick-add-input').focus();
  } else if (event.key === '/') {
    event.preventDefault();
    search.focus();
  }
});

// ---- Store events ---------------------------------------------------------

store.subscribe((reason) => {
  if (reason === 'status') {
    renderSidebar($('sidebar'), ctx);
    renderBanner($('banner'), ctx);
    return;
  }
  render();
  refreshTaskPanel($('task-dialog'), ctx);
});

// Shadow under the fixed top area once the tasks start scrolling beneath it.
const main = /** @type {HTMLElement} */ (document.querySelector('.main'));
main.addEventListener('scroll', () => main.classList.toggle('scrolled', main.scrollTop > 0), { passive: true });

// Write immediately when the tab is hidden or closed.
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && store.flush());
window.addEventListener('pagehide', () => store.flush());

// Re-render at midnight-ish so "Today" stays correct when the app stays open.
let lastDay = ctx.today();
setInterval(() => {
  if (ctx.today() !== lastDay) {
    lastDay = ctx.today();
    render();
  }
}, 60_000);

// ---- Start ------------------------------------------------------------------

render();
store.init();

if ('serviceWorker' in navigator && location.protocol.startsWith('http') && location.hostname !== 'localhost') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
