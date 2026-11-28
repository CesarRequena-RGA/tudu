// "Fields & tags": add custom fields, rename them, and manage pick-list values and colors.

import { SHORTCUT_EMOJIS, SHORTCUT_MAX_LENGTH, addField, canBeMultiple, cleanShortcut, isEmojiShortcut, ensureOption, removeField, removeOption, setFieldMultiple, setOptionShortcut } from '../model.js';
import { fill, h, icon } from './dom.js';
import { searchEmojis } from '../emoji-search.js';
import { closePopover, menuButtonAttrs, openPopover } from './popover.js';

const TYPE_LABELS = { select: 'Pick-list (tags)', date: 'Date', text: 'Text' };
/** Choices when creating a field; "multi" is a pick-list that allows several values. */
const NEW_FIELD_TYPES = { select: 'Pick-list (one value)', multi: 'Pick-list (multiple values)', date: 'Date', text: 'Text' };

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
  /** Saves; rebuilds the dialog only for structural changes so typing isn't interrupted. */
  const edit = (mutate, rebuild = false) => {
    store.update(mutate);
    if (rebuild) {
      const focusId = document.activeElement?.id;
      build(dialog, ctx);
      if (focusId) document.getElementById(focusId)?.focus();
    }
  };

  const nameInput = h('input', { id: 'new-field-name', placeholder: 'e.g. Client, Effort, Status', required: true, autocomplete: 'off' });
  const typeSelect = h(
    'select',
    { id: 'new-field-type' },
    Object.entries(NEW_FIELD_TYPES).map(([value, label]) => h('option', { value }, label)),
  );

  fill(dialog,
    h(
      'header',
      { class: 'panel-header' },
      h('h2', { id: 'fields-dialog-title' }, 'Fields & tags'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')),
    ),
    h('p', { class: 'muted small' }, 'Pick-list values work as tags: filter and group tasks by them.'),
    h(
      'div',
      { class: 'fields-list' },
      store.data.fields.map((field) => fieldCard(field, edit)),
    ),
    h(
      'form',
      {
        class: 'add-field',
        onsubmit: (event) => {
          event.preventDefault();
          if (!nameInput.value.trim()) return;
          const multiple = typeSelect.value === 'multi';
          edit((data) => addField(data, nameInput.value, multiple ? 'select' : typeSelect.value, { multiple }), true);
          ctx.toast(`Added field “${nameInput.value.trim()}”`);
        },
      },
      h('h3', null, 'New field'),
      h('label', { for: 'new-field-name' }, 'Name'),
      nameInput,
      h('label', { for: 'new-field-type' }, 'Type'),
      typeSelect,
      h('button', { type: 'submit', class: 'btn primary' }, icon('plus', 16), 'Add field'),
    ),
  );
}

function fieldCard(field, edit) {
  const addOptionId = `add-option-${field.id}`;
  return h(
    'section',
    { class: 'field-card' },
    h(
      'div',
      { class: 'field-card-head' },
      h('input', {
        class: 'field-name',
        value: field.name,
        'aria-label': 'Field name',
        oninput: (e) => edit(() => (field.name = e.target.value || field.name)),
      }),
      h('span', { class: 'muted small' }, TYPE_LABELS[field.type]),
      field.builtin
        ? h('span', { class: 'badge' }, 'Built-in')
        : h(
            'button',
            {
              type: 'button',
              class: 'icon-btn',
              'aria-label': `Delete field ${field.name}`,
              onclick: () => confirm(`Delete “${field.name}”? Its values are removed from all tasks.`) && edit((data) => removeField(data, field.id), true),
            },
            icon('trash', 16),
          ),
    ),
    canBeMultiple(field) &&
      h(
        'label',
        { class: 'switch multiple-switch' },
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
        h('span', null, 'Allow multiple values per task'),
      ),
    field.type === 'select' &&
      h(
        'div',
        { class: 'options' },
        h(
          'ul',
          null,
          field.options.map((option) =>
            h(
              'li',
              { class: 'option-row' },
              h('input', {
                type: 'color',
                value: option.color,
                'aria-label': `Color for ${option.label}`,
                oninput: (e) => edit(() => (option.color = e.target.value)),
              }),
              h('input', {
                value: option.label,
                'aria-label': `Name of ${option.label}`,
                oninput: (e) => edit(() => (option.label = e.target.value || option.label)),
              }),
              shortcutButton(field, option, edit),
              h(
                'button',
                {
                  type: 'button',
                  class: 'icon-btn',
                  'aria-label': `Delete ${option.label}`,
                  onclick: () => confirm(`Delete “${option.label}”? Tasks using it will lose this value.`) && edit((data) => removeOption(data, field.id, option.id), true),
                },
                icon('x', 14),
              ),
            ),
          ),
        ),
        h('label', { class: 'visually-hidden', for: addOptionId }, `Add a ${field.name} value`),
        h('input', {
          id: addOptionId,
          placeholder: `+ Add ${field.name.toLowerCase()}`,
          autocomplete: 'off',
          onkeydown: (e) => {
            if (e.key !== 'Enter' || !e.target.value.trim()) return;
            e.preventDefault();
            edit((data) => ensureOption(data, field.id, e.target.value), true);
          },
        }),
      ),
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
