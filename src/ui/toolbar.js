// View controls (layout, grouping, sorting, completed toggle) and the filter chips.

import { BUCKETS } from '../dates.js';
import { NONE, SORTS, activeFilterCount, groupableFields } from '../query.js';
import { h, icon } from './dom.js';

/** @param {HTMLElement} el */
export function renderViewControls(el, ctx) {
  const { ui, store } = ctx;
  const config = ui.config;
  const groupable = groupableFields(store.data);

  const layoutButton = (layout, label) =>
    h(
      'button',
      {
        type: 'button',
        class: 'seg-btn',
        'aria-pressed': String(config.layout === layout),
        title: `${label} layout`,
        onclick: () => {
          // A board needs columns: default to grouping by project.
          const groupBy = layout === 'board' && config.groupBy === 'none' ? 'project' : config.groupBy;
          ctx.setConfig({ layout, groupBy });
        },
      },
      icon(layout),
      h('span', { class: 'seg-label' }, label),
    );

  const select = (label, value, options, onChange) =>
    h(
      'label',
      { class: 'select-label' },
      h('span', null, label),
      h(
        'select',
        { onchange: (e) => onChange(e.target.value) },
        options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)),
      ),
    );

  el.replaceChildren(
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Layout' }, layoutButton('list', 'List'), layoutButton('board', 'Board')),
    select(
      'Group',
      config.groupBy,
      [...(config.layout === 'board' ? [] : [{ value: 'none', label: 'None' }]), ...groupable.map((f) => ({ value: f.id, label: f.name }))],
      (groupBy) => ctx.setConfig({ groupBy }),
    ),
    select(
      'Sort',
      config.sortBy,
      SORTS.map((s) => ({ value: s.key, label: s.label })),
      (sortBy) => ctx.setConfig({ sortBy }),
    ),
    h(
      'label',
      { class: 'switch' },
      h('input', { type: 'checkbox', role: 'switch', checked: config.showCompleted, onchange: (e) => ctx.setConfig({ showCompleted: e.target.checked }) }),
      h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
      h('span', null, 'Completed'),
    ),
    h('button', { type: 'button', class: 'btn', onclick: () => ctx.saveCurrentView() }, 'Save view'),
  );
}

/** @param {HTMLElement} el */
export function renderFilters(el, ctx) {
  const { ui, store } = ctx;
  const filters = ui.config.filters;
  const popover = /** @type {HTMLElement} */ (document.getElementById('popover'));

  const chips = groupableFields(store.data).map((field) => {
    const selected = filters[field.id] ?? [];
    const choices =
      field.type === 'date'
        ? BUCKETS.map((b) => ({ value: b.key, label: b.label, color: '' }))
        : [...field.options.map((o) => ({ value: o.id, label: o.label, color: o.color })), { value: NONE, label: `No ${field.name.toLowerCase()}`, color: '' }];
    const summary =
      selected.length === 1 ? choices.find((c) => c.value === selected[0])?.label : selected.length > 1 ? `${selected.length} selected` : '';

    const button = h(
      'button',
      {
        type: 'button',
        class: `filter-chip${selected.length ? ' active' : ''}`,
        'aria-haspopup': 'true',
        'aria-label': `Filter by ${field.name}${summary ? `: ${summary}` : ''}`,
        onclick: (event) => openChoices(popover, event.currentTarget, field, choices, ctx),
      },
      h('span', null, field.name),
      summary && h('span', { class: 'filter-value' }, summary),
      icon('chevron', 14),
    );
    return button;
  });

  const active = activeFilterCount(ui.config);
  el.replaceChildren(
    ...chips,
    ...(active > 0 ? [h('button', { type: 'button', class: 'link-btn', onclick: () => ctx.setConfig({ filters: {} }) }, 'Clear filters')] : []),
  );
}

/** Shows a checkbox list for one field next to its chip. */
function openChoices(popover, anchor, field, choices, ctx) {
  const toggle = (value, on) => {
    const current = new Set(ctx.ui.config.filters[field.id] ?? []);
    if (on) current.add(value);
    else current.delete(value);
    ctx.setConfig({ filters: { ...ctx.ui.config.filters, [field.id]: [...current] } });
  };

  const selected = () => ctx.ui.config.filters[field.id] ?? [];
  popover.replaceChildren(
    h('p', { class: 'popover-title' }, field.name),
    choices.length === 1 && field.type === 'select'
      ? h('p', { class: 'muted small' }, 'No values yet. Add them from a task or in Fields & tags.')
      : null,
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
  );

  if (popover.matches(':popover-open')) popover.hidePopover();
  popover.showPopover();
  const rect = anchor.getBoundingClientRect();
  const width = popover.offsetWidth;
  popover.style.top = `${rect.bottom + 6}px`;
  popover.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
  popover.querySelector('input')?.focus();
}
