// "Fields & tags": a two-pane settings screen. Left: every field. Right: the selected field's
// name, type, "multiple values" setting and its values (color, name, task count, shortcut).
// "+ New field" opens a short form in the right pane.

import {
  SHORTCUT_EMOJIS, SHORTCUT_MAX_LENGTH, addField, canBeMultiple, cleanShortcut, ensureOption, isEmojiShortcut, removeField,
  removeOption, setFieldMultiple, setOptionShortcut, valuesOf,
} from '../model.js';
import { fill, h, icon } from './dom.js';
import { searchEmojis } from '../emoji-search.js';
import { closePopover, menuButtonAttrs, openPopover } from './popover.js';

/** Types offered when creating a field ("multi" is a pick-list that allows several values). */
const NEW_FIELD_TYPES = [
  { value: 'select', icon: 'tag', label: 'Pick-list', hint: 'One value from a list, like Status' },
  { value: 'multi', icon: 'tag', label: 'Multi pick-list', hint: 'Several values, like Labels' },
  { value: 'date', icon: 'calendar', label: 'Date', hint: 'A day, like Start date' },
  { value: 'text', icon: 'note', label: 'Text', hint: 'Free text, like Link or Notes' },
];
const TYPE_ICON = { select: 'tag', date: 'calendar', text: 'note' };

const typeLabel = (field) => (field.type === 'select' ? (field.multiple ? 'Multi pick-list' : 'Pick-list') : field.type === 'date' ? 'Date' : 'Text');

/** Which field is shown on the right ('' = first field; '__new__' = the new-field form). Kept while the app is open. */
let selected = '';
const NEW = '__new__';

/** @param {HTMLDialogElement} dialog */
export function openFieldsDialog(dialog, ctx) {
  build(dialog, ctx);
  if (!dialog.open) {
    dialog.showModal();
    dialog.onclick = (event) => {
      // (Block body on purpose: an on-handler that returns false would cancel every click inside.)
      if (event.target === dialog) dialog.close();
    };
  }
}

function build(dialog, ctx) {
  const { store } = ctx;
  const fields = store.data.fields;
  if (selected !== NEW && !fields.some((f) => f.id === selected)) selected = fields[0]?.id ?? NEW;

  /** Saves; rebuilds only for structural changes so typing isn't interrupted. */
  const edit = (mutate, rebuild = false) => {
    store.update(mutate);
    if (rebuild) {
      const focusId = document.activeElement?.id;
      build(dialog, ctx);
      if (focusId) document.getElementById(focusId)?.focus();
    }
  };
  const select = (id) => {
    selected = id;
    build(dialog, ctx);
    /** @type {HTMLElement | null} */ (dialog.querySelector(id === NEW ? '#new-field-name' : '.fields-nav [aria-current="true"]'))?.focus();
  };

  const nav = h(
    'nav',
    { class: 'fields-nav', 'aria-label': 'Fields' },
    h(
      'ul',
      null,
      fields.map((field) =>
        h(
          'li',
          null,
          h(
            'button',
            { type: 'button', class: 'fields-nav-item', 'aria-current': String(field.id === selected), onclick: () => select(field.id) },
            icon(TYPE_ICON[field.type], 15),
            h('span', { class: 'nav-label' }, field.name),
            field.type === 'select' && h('span', { class: 'count' }, field.options.length || ''),
          ),
        ),
      ),
    ),
    h(
      'button',
      { type: 'button', class: 'fields-nav-item new', 'aria-current': String(selected === NEW), onclick: () => select(NEW) },
      icon('plus', 15),
      h('span', { class: 'nav-label' }, 'New field'),
    ),
  );

  const field = fields.find((f) => f.id === selected);
  fill(dialog,
    h(
      'header',
      { class: 'fields-header' },
      h('div', null, h('h2', { id: 'fields-dialog-title' }, 'Fields & tags'), h('p', { class: 'muted small' }, 'Describe tasks with fields. Pick-list values work as tags for filters and groups.')),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')),
    ),
    h('div', { class: 'fields-body' }, nav, h('section', { class: 'fields-detail', 'aria-live': 'polite' }, field ? fieldDetail(field, edit, ctx) : newFieldForm(edit, select, ctx))),
  );
}

/** Right pane for one field. */
function fieldDetail(field, edit, ctx) {
  const tasksWith = (optionId) => ctx.store.data.tasks.filter((t) => valuesOf(t, field.id).includes(optionId)).length;
  const addId = `add-option-${field.id}`;

  return [
    h(
      'div',
      { class: 'detail-head' },
      h('label', { class: 'visually-hidden', for: 'field-title' }, 'Field name'),
      h('input', {
        id: 'field-title',
        class: 'field-title-input',
        value: field.name,
        autocomplete: 'off',
        oninput: (e) => {
          edit(() => (field.name = e.target.value || field.name));
          // Keep the left list in sync without re-rendering under the cursor.
          const label = document.querySelector('.fields-nav [aria-current="true"] .nav-label');
          if (label) label.textContent = field.name;
        },
      }),
      h('div', { class: 'detail-meta' }, h('span', { class: 'meta-chip' }, icon(TYPE_ICON[field.type], 13), typeLabel(field)), field.builtin && h('span', { class: 'meta-chip' }, 'Built-in')),
    ),

    canBeMultiple(field) &&
      h(
        'label',
        { class: 'setting-row' },
        h('span', { class: 'setting-text' }, h('strong', null, 'Multiple values'), h('span', { class: 'muted small' }, `A task can have more than one ${field.name.toLowerCase()}`)),
        h(
          'span',
          { class: 'switch' },
          h('input', {
            type: 'checkbox',
            role: 'switch',
            checked: Boolean(field.multiple),
            onchange: (e) => {
              const on = e.target.checked;
              if (!on && !confirm(`Allow only one ${field.name.toLowerCase()} per task? Tasks with several keep only the first.`)) {
                e.target.checked = true;
                return;
              }
              edit((data) => setFieldMultiple(data, field.id, on), true);
            },
          }),
          h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
        ),
      ),

    field.type === 'select'
      ? h(
          'div',
          { class: 'values' },
          h('h3', { class: 'section-label' }, 'Values', h('span', { class: 'count' }, field.options.length || '')),
          h(
            'ul',
            { class: 'value-list' },
            field.options.map((option) => {
              const used = tasksWith(option.id);
              return h(
                'li',
                { class: 'value-row' },
                h(
                  'label',
                  { class: 'swatch', style: { '--c': option.color }, title: 'Change color' },
                  h('input', {
                    type: 'color',
                    class: 'visually-hidden',
                    value: option.color,
                    'aria-label': `Color for ${option.label}`,
                    oninput: (e) => {
                      e.target.parentElement.style.setProperty('--c', e.target.value);
                      edit(() => (option.color = e.target.value));
                    },
                  }),
                ),
                h('input', {
                  class: 'value-name',
                  value: option.label,
                  'aria-label': `Name of ${option.label}`,
                  autocomplete: 'off',
                  oninput: (e) => edit(() => (option.label = e.target.value || option.label)),
                }),
                h('span', { class: 'value-usage' }, used ? `${used} task${used === 1 ? '' : 's'}` : ''),
                shortcutButton(field, option, edit),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'icon-btn value-delete',
                    'aria-label': `Delete ${option.label}`,
                    onclick: () =>
                      (!used || confirm(`Delete “${option.label}”? ${used} task${used === 1 ? '' : 's'} will lose this value.`)) &&
                      edit((data) => removeOption(data, field.id, option.id), true),
                  },
                  icon('x', 14),
                ),
              );
            }),
          ),
          h(
            'div',
            { class: 'value-add' },
            icon('plus', 15),
            h('label', { class: 'visually-hidden', for: addId }, `Add a ${field.name} value`),
            h('input', {
              id: addId,
              placeholder: `Add ${field.name.toLowerCase()}…`,
              autocomplete: 'off',
              onkeydown: (e) => {
                if (e.key !== 'Enter' || !e.target.value.trim()) return;
                e.preventDefault();
                edit((data) => ensureOption(data, field.id, e.target.value), true);
              },
            }),
          ),
          h('p', { class: 'muted small values-hint' }, 'Click a color to change it. ', icon('shortcut', 12), ' adds a one-click shortcut to every task.'),
        )
      : h(
          'p',
          { class: 'muted detail-note' },
          field.type === 'date' ? 'Each task can have one date. Filter and group by it with Overdue, Today, Next 7 days…' : 'Each task can have free text here. It’s included in search.',
        ),

    !field.builtin &&
      h(
        'div',
        { class: 'detail-footer' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm ghost danger',
            onclick: () => confirm(`Delete the field “${field.name}”? Its values are removed from all tasks.`) && edit((data) => removeField(data, field.id), true),
          },
          icon('trash', 14),
          'Delete field',
        ),
      ),
  ];
}

/** Right pane: create a field. */
function newFieldForm(edit, select, ctx) {
  let type = 'select';
  const cards = NEW_FIELD_TYPES.map((t) =>
    h(
      'label',
      { class: 'type-card' },
      h('input', { type: 'radio', name: 'new-field-type', value: t.value, checked: t.value === type, onchange: () => (type = t.value) }),
      h('span', { class: 'type-card-title' }, icon(t.icon, 15), t.label),
      h('span', { class: 'muted small' }, t.hint),
    ),
  );
  return h(
    'form',
    {
      class: 'new-field',
      onsubmit: (event) => {
        event.preventDefault();
        const name = event.currentTarget.elements['new-field-name'].value.trim();
        if (!name) return;
        let id = '';
        const multiple = type === 'multi';
        edit((data) => (id = addField(data, name, multiple ? 'select' : type, { multiple }).id));
        ctx.toast(`Added field “${name}”`);
        select(id);
      },
    },
    h('h3', { class: 'detail-title' }, 'New field'),
    h('label', { class: 'form-label', for: 'new-field-name' }, 'Name'),
    h('input', { id: 'new-field-name', name: 'new-field-name', placeholder: 'e.g. Client, Effort, Status', required: true, autocomplete: 'off' }),
    h('fieldset', { class: 'type-cards' }, h('legend', { class: 'form-label' }, 'Type'), cards),
    h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn primary' }, 'Create field')),
  );
}

/**
 * Lets a value become a one-click shortcut on every task: pick from suggestions, search or browse
 * every Unicode emoji, or type any emoji or short text (e.g. 🚩 or "P1" for High).
 */
function shortcutButton(field, option, edit) {
  const key = `shortcut:${field.id}:${option.id}`;
  const choose = (value) => {
    closePopover();
    edit((data) => setOptionShortcut(data, field.id, option.id, value), true);
  };

  return h(
    'button',
    {
      type: 'button',
      class: `icon-btn shortcut-pick${option.shortcut ? ' set' : ''}${option.shortcut && !isEmojiShortcut(option.shortcut) ? ' text' : ''}`,
      style: { '--shortcut': option.color },
      ...menuButtonAttrs(key),
      'aria-label': option.shortcut ? `${option.label} shortcut: ${option.shortcut}. Change` : `Add a shortcut for ${option.label}`,
      title: option.shortcut ? 'Change shortcut' : 'Add a one-click shortcut on tasks',
      onclick: (event) => openPopover(event.currentTarget, key, [emojiPicker(option, choose)], 'right'),
    },
    !option.shortcut
      ? icon('shortcut', 16)
      : h('span', { class: isEmojiShortcut(option.shortcut) ? 'emoji' : 'shortcut-text on', 'aria-hidden': 'true' }, option.shortcut),
  );
}

/** The full emoji list loads on first use (it's ~50 KB), then stays in memory. */
let emojiData = null;
const loadEmojis = () => (emojiData ??= import('../emoji-data.js').then((m) => m.EMOJI_GROUPS));

/**
 * Picker: search box, category tabs (Suggested + every Unicode group), a scrollable grid,
 * and a free-text box for any emoji or short text.
 */
function emojiPicker(option, choose) {
  const state = { tab: -1, query: '', groups: /** @type {any[] | null} */ (null) };
  const grid = h('div', { class: 'emoji-grid', role: 'listbox', 'aria-label': 'Emojis' });
  const tabs = h('div', { class: 'emoji-tabs', role: 'tablist', 'aria-label': 'Emoji categories' });

  const emojiButton = ([emoji, name]) =>
    h(
      'button',
      {
        type: 'button',
        role: 'option',
        class: 'emoji-choice',
        'aria-selected': String(option.shortcut === emoji),
        'aria-label': name,
        title: name,
        onclick: () => choose(emoji),
      },
      emoji,
    );

  function renderGrid() {
    grid.scrollTop = 0;
    if (state.query) {
      if (!state.groups) return fill(grid, h('p', { class: 'muted small emoji-empty' }, 'Loading…'));
      const found = searchEmojis(state.groups, state.query);
      return fill(grid, ...(found.length ? found.map(emojiButton) : [h('p', { class: 'muted small emoji-empty' }, 'No emojis found')]));
    }
    if (state.tab < 0) return fill(grid, ...SHORTCUT_EMOJIS.map((e) => emojiButton([e, e])));
    fill(grid, ...state.groups[state.tab].emojis.map(emojiButton));
  }

  function renderTabs() {
    const tab = (index, label, symbol) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'emoji-tab',
          'aria-selected': String(!state.query && state.tab === index),
          'aria-label': label,
          title: label,
          disabled: index >= 0 && !state.groups,
          onclick: () => {
            state.tab = index;
            state.query = '';
            search.value = '';
            renderTabs();
            renderGrid();
          },
        },
        symbol,
      );
    fill(tabs, tab(-1, 'Suggested', '★'), ...(state.groups ?? []).map((g, i) => tab(i, g.name, g.emojis[0][0])));
  }

  const search = h('input', {
    type: 'search',
    class: 'emoji-search',
    placeholder: 'Search all emojis (e.g. fire, rocket)',
    'aria-label': 'Search all emojis',
    autocomplete: 'off',
    oninput: (e) => {
      state.query = e.target.value.trim();
      renderTabs();
      renderGrid();
    },
    onkeydown: (e) => {
      // Enter picks the first result.
      if (e.key !== 'Enter') return;
      e.preventDefault();
      /** @type {HTMLElement | null} */ (grid.querySelector('.emoji-choice'))?.click();
    },
  });

  const customId = `shortcut-custom-${option.id}`;
  const custom = h('input', {
    id: customId,
    class: 'emoji-input',
    placeholder: `Or type any emoji or text (max ${SHORTCUT_MAX_LENGTH})`,
    value: option.shortcut && !SHORTCUT_EMOJIS.includes(option.shortcut) ? option.shortcut : '',
    autocomplete: 'off',
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (cleanShortcut(e.target.value)) choose(e.target.value);
      else e.target.setAttribute('aria-invalid', 'true');
    },
    oninput: (e) => e.target.removeAttribute('aria-invalid'),
  });

  renderTabs();
  renderGrid();
  loadEmojis().then((groups) => {
    state.groups = groups;
    renderTabs();
    renderGrid();
  });

  return h(
    'div',
    { class: 'emoji-picker' },
    h('p', { class: 'popover-title' }, `Shortcut for “${option.label}”`),
    search,
    tabs,
    grid,
    h('label', { class: 'visually-hidden', for: customId }, `Any emoji or text, up to ${SHORTCUT_MAX_LENGTH} characters`),
    custom,
    h('p', { class: 'muted small emoji-hint' }, 'Tip: ', h('kbd', null, '⌃⌘Space'), ' opens your Mac’s emoji picker in this box.'),
    option.shortcut && h('button', { type: 'button', class: 'btn btn-sm ghost no-shortcut', onclick: () => choose(null) }, 'Remove shortcut'),
  );
}
