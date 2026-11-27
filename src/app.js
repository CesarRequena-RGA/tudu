// Entry point: wires the store, the view state and the UI together.

import { todayISO } from './dates.js';
import { addTask, addView, defaultViewConfig, ensureOption, getField } from './model.js';
import { BUILTIN_VIEWS } from './query.js';
import { parseQuickAdd } from './quickadd.js';
import { createStore } from './store.js';
import { icon } from './ui/dom.js';
import { openFieldsDialog } from './ui/fields-dialog.js';
import { renderBanner, renderSidebar } from './ui/sidebar.js';
import { openTaskPanel, refreshTaskPanel } from './ui/task-panel.js';
import { renderTasks } from './ui/task-list.js';
import { renderFilters, renderViewControls } from './ui/toolbar.js';

const UI_KEY = 'simple-todo:ui';
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const store = createStore();

/** View state is a per-browser convenience, so it lives in localStorage, not in the data file. */
const ui = loadUi();

function loadUi() {
  try {
    const saved = JSON.parse(localStorage.getItem(UI_KEY) ?? 'null');
    if (saved?.config) return { viewId: saved.viewId ?? 'all', config: { ...defaultViewConfig(), ...saved.config, search: '' } };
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
    ui.config = { ...defaultViewConfig(), ...structuredClone(view.config), search: ui.config.search };
    saveUi();
    closeSidebar();
    render();
  },

  saveCurrentView() {
    const name = prompt('Name this view', '');
    if (!name?.trim()) return;
    let id = '';
    store.update((data) => (id = addView(data, name, { ...ui.config, search: '' }).id));
    ctx.selectView(id);
    toast(`Saved view “${name.trim()}”`);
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

function currentViewName() {
  return [...BUILTIN_VIEWS, ...store.data.views].find((v) => v.id === ui.viewId)?.name ?? 'All tasks';
}

function render() {
  document.title = `${currentViewName()} · Simple Todo`;
  $('view-title').textContent = currentViewName();
  renderSidebar($('sidebar'), ctx);
  renderViewControls($('view-controls'), ctx);
  renderFilters($('filters'), ctx);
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
  el.replaceChildren(message);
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

$('quick-add').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = /** @type {HTMLInputElement} */ ($('quick-add-input'));
  const parsed = parseQuickAdd(input.value, ctx.today());
  if (!parsed.title) return;
  store.update((data) => {
    /** @type {Record<string, string>} */
    const values = {};
    if (parsed.project) values.project = ensureOption(data, 'project', parsed.project)?.id ?? '';
    if (parsed.owner) values.owner = ensureOption(data, 'owner', parsed.owner)?.id ?? '';
    if (parsed.importance && getField(data, 'importance')?.options.some((o) => o.id === parsed.importance)) values.importance = parsed.importance;
    if (parsed.deadline) values.deadline = parsed.deadline;
    // New tasks pick up the values the current view filters on, so they don't vanish from view.
    for (const [fieldId, selected] of Object.entries(ui.config.filters)) {
      const field = getField(data, fieldId);
      if (field?.type === 'select' && selected.length === 1 && !values[fieldId] && selected[0] !== '__none__') values[fieldId] = selected[0];
    }
    if (ui.config.filters.deadline?.includes('today') && !values.deadline) values.deadline = ctx.today();
    addTask(data, { title: parsed.title, values });
  });
  input.value = '';
});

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
