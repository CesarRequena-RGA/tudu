// The view header and toolbar:
//   Row 1  Title · unsaved-changes actions ............. Group by · List | Board   (how to show)
//   Row 2  Search · filter chips · Clear                                       (what to show)
// Every control in row 2 is the same "chip" so the bar reads as one system.

import { BUCKETS } from '../dates.js';
import { sameViewConfig } from '../model.js';
import { NONE, activeFilterCount, groupableFields } from '../query.js';
import { fill, h, icon } from './dom.js';

const popover = () => /** @type {HTMLElement} */ (document.getElementById('popover'));

/** List / Board switch. @param {HTMLElement} el */
export function renderLayoutSwitch(el, ctx) {
  const { config } = ctx.ui;
  const button = (layout, label) =>
    h(
      'button',
      {
        type: 'button',
        class: 'seg-btn',
        'aria-pressed': String(config.layout === layout),
        onclick: () => {
          // A board needs columns: default to grouping by project.
          const groupBy = layout === 'board' && config.groupBy === 'none' ? 'project' : config.groupBy;
          ctx.setConfig({ layout, groupBy });
        },
      },
      icon(layout, 16),
      h('span', { class: 'seg-label' }, label),
    );
  fill(el, h('div', { class: 'seg', role: 'group', 'aria-label': 'Layout' }, button('list', 'List'), button('board', 'Board')));
}

/**
 * Shown next to the title only when the current filters/grouping/layout differ from the
 * selected view: offers to save (or update) the view, or to reset it.
 * @param {HTMLElement} el
 */
export function renderViewActions(el, ctx) {
  const view = ctx.activeView();
  if (sameViewConfig(ctx.ui.config, view.config)) return el.replaceChildren();
  const custom = view.id !== 'all';
  const dot = () => h('span', { class: 'sep', 'aria-hidden': 'true' }, '·');
  fill(el,
    custom && h('button', { type: 'button', class: 'quiet-link', onclick: () => ctx.updateCurrentView() }, 'Save'),
    custom && dot(),
    h(
      'button',
      { type: 'button', class: 'quiet-link', ...menuButtonAttrs('save-view'), onclick: (e) => openSaveView(e.currentTarget, ctx) },
      custom ? 'Save as new' : 'Save view',
    ),
    dot(),
    h('button', { type: 'button', class: 'quiet-link', onclick: () => ctx.selectView(view.id) }, 'Reset'),
  );
}

/** Filter chips plus "Clear". @param {HTMLElement} el */
export function renderFilters(el, ctx) {
  const { ui, store } = ctx;

  const chips = groupableFields(store.data).map((field) => {
    const selected = ui.config.filters[field.id] ?? [];
    const choices =
      field.type === 'date'
        ? BUCKETS.map((b) => ({ value: b.key, label: b.label, color: '' }))
        : [...field.options.map((o) => ({ value: o.id, label: o.label, color: o.color })), { value: NONE, label: `No ${field.name.toLowerCase()}`, color: '' }];
    const exclude = ui.config.exclude?.includes(field.id);
    const summary =
      selected.length === 1 ? choices.find((c) => c.value === selected[0])?.label : selected.length > 1 ? `${selected.length} selected` : '';

    return h(
      'button',
      {
        type: 'button',
        class: `chip-btn${selected.length ? ' active' : ''}${selected.length && exclude ? ' exclude' : ''}`,
        ...menuButtonAttrs(`filter:${field.id}`),
        'aria-label': `Filter by ${field.name}${summary ? `: ${exclude ? 'not ' : ''}${summary}` : ''}`,
        onclick: (event) => openFilter(event.currentTarget, field, choices, ctx),
      },
      h('span', null, field.name),
      summary && h('span', { class: 'chip-value' }, exclude ? `≠ ${summary}` : summary),
      icon('chevron', 14),
    );
  });

  fill(el,
    ...chips,
    ...(activeFilterCount(ui.config) > 0
      ? [h('button', { type: 'button', class: 'btn btn-sm ghost', onclick: () => ctx.setConfig({ filters: {}, exclude: [] }) }, 'Clear')]
      : []),
  );
}

/** "Group: X" chip with a menu. @param {HTMLElement} el */
export function renderGroupControl(el, ctx) {
  const { ui, store } = ctx;
  const fields = groupableFields(store.data);
  const current = fields.find((f) => f.id === ui.config.groupBy);
  const options = [...(ui.config.layout === 'board' ? [] : [{ value: 'none', label: 'None' }]), ...fields.map((f) => ({ value: f.id, label: f.name }))];

  fill(el,
    h(
      'button',
      {
        type: 'button',
        class: `quiet-btn${current ? ' active' : ''}`,
        ...menuButtonAttrs('group'),
        'aria-label': `Group by: ${current?.name ?? 'None'}`,
        onclick: (event) =>
          openPopover(event.currentTarget, 'group', [
            h('p', { class: 'popover-title' }, 'Group by'),
            h(
              'ul',
              { class: 'menu', role: 'menu' },
              options.map((o) =>
                h(
                  'li',
                  { role: 'none' },
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'menuitemradio',
                      'aria-checked': String(o.value === ui.config.groupBy),
                      onclick: () => {
                        popover().hidePopover();
                        ctx.setConfig({ groupBy: o.value });
                      },
                    },
                    h('span', { class: 'menu-check' }, o.value === ui.config.groupBy ? icon('check', 14) : null),
                    o.label,
                  ),
                ),
              ),
            ),
          ]),
      },
      icon('board', 14),
      h('span', null, current ? 'Grouped by' : 'Group'),
      current && h('span', { class: 'quiet-value' }, current.name),
      icon('chevron', 14),
    ),
  );
}

// ---- Popovers ---------------------------------------------------------------

// One shared popover. Each button that opens it has a key, so clicking the same button again
// closes it (a toggle), and its aria-expanded stays right even when the toolbar re-renders.
let openKey = '';
let lastClosed = { key: '', at: 0 };
let listening = false;

/** Attributes for a button that opens a popover menu. @param {string} key */
function menuButtonAttrs(key) {
  return { 'aria-haspopup': 'true', 'aria-expanded': String(openKey === key), dataset: { popover: key } };
}

function setExpanded(key, open) {
  document.querySelectorAll(`[data-popover="${CSS.escape(key)}"]`).forEach((b) => b.setAttribute('aria-expanded', String(open)));
}

/**
 * Opens the shared popover under an anchor, or closes it if this anchor's popover is already open.
 * @param {HTMLElement} anchor @param {string} key @param {Array<Node | null | false>} children
 */
function openPopover(anchor, key, children, align = 'left') {
  const el = popover();
  if (!listening) {
    listening = true;
    // beforetoggle fires synchronously (toggle is queued), so state never lags behind.
    el.addEventListener('beforetoggle', (event) => {
      if (/** @type {ToggleEvent} */ (event).newState !== 'closed') return;
      lastClosed = { key: openKey, at: performance.now() };
      setExpanded(openKey, false);
      openKey = '';
    });
  }
  // Clicking the open popover's own button: the browser's light dismiss already closed it on
  // pointerdown (or, with the keyboard, it's still open). Either way, this click means "close".
  if (openKey === key && el.matches(':popover-open')) return el.hidePopover();
  if (lastClosed.key === key && performance.now() - lastClosed.at < 400) {
    lastClosed = { key: '', at: 0 };
    return;
  }

  fill(el, ...children);
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
  openKey = key;
  setExpanded(key, true);
  const rect = anchor.getBoundingClientRect();
  const width = el.offsetWidth;
  const left = align === 'right' ? rect.right - width : rect.left;
  el.style.top = `${rect.bottom + 6}px`;
  el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
  /** @type {HTMLElement | null} */ (el.querySelector('input, button[aria-checked="true"], button'))?.focus();
}

/** Checkbox list for one field, with Show only / Hide. */
function openFilter(anchor, field, choices, ctx) {
  const selected = () => ctx.ui.config.filters[field.id] ?? [];
  const isExclude = () => ctx.ui.config.exclude?.includes(field.id) ?? false;
  const toggle = (value, on) => {
    const current = new Set(selected());
    if (on) current.add(value);
    else current.delete(value);
    ctx.setConfig({ filters: { ...ctx.ui.config.filters, [field.id]: [...current] } });
  };
  const modeButton = (exclude, label) =>
    h(
      'button',
      {
        type: 'button',
        class: 'seg-btn',
        'aria-pressed': String(isExclude() === exclude),
        onclick: (event) => {
          const others = (ctx.ui.config.exclude ?? []).filter((id) => id !== field.id);
          ctx.setConfig({ exclude: exclude ? [...others, field.id] : others });
          event.currentTarget.parentElement.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === event.currentTarget)));
        },
      },
      label,
    );

  openPopover(anchor, `filter:${field.id}`, [
    h('p', { class: 'popover-title' }, field.name),
    h('div', { class: 'seg filter-mode', role: 'group', 'aria-label': 'Filter mode' }, modeButton(false, 'Show only'), modeButton(true, 'Hide')),
    choices.length === 1 && field.type === 'select' && h('p', { class: 'muted small popover-note' }, 'No values yet. Add them from a task or in Fields & tags.'),
    h(
      'ul',
      { class: 'check-list' },
      choices.map((c) =>
        h(
          'li',
          null,
          h(
            'label',
            null,
            h('input', { type: 'checkbox', checked: selected().includes(c.value), onchange: (e) => toggle(c.value, e.target.checked) }),
            c.color ? h('span', { class: 'dot', style: { background: c.color } }) : null,
            c.label,
          ),
        ),
      ),
    ),
  ]);
}

/** Small form to name a new view. */
function openSaveView(anchor, ctx) {
  const input = h('input', { id: 'view-name', placeholder: 'e.g. ClientX board', autocomplete: 'off', required: true });
  openPopover(anchor, 'save-view', [
    h(
      'form',
      {
        class: 'save-view-form',
        onsubmit: (event) => {
          event.preventDefault();
          if (!input.value.trim()) return;
          popover().hidePopover();
          ctx.saveAsView(input.value);
        },
      },
      h('label', { for: 'view-name', class: 'popover-title' }, 'Name this view'),
      input,
      h('button', { type: 'submit', class: 'btn btn-sm primary' }, 'Save view'),
    ),
  ]);
}
