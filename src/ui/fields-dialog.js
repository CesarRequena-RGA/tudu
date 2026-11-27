// "Fields & tags": add custom fields, rename them, and manage pick-list values and colors.

import { addField, canBeMultiple, ensureOption, removeField, removeOption, setFieldMultiple } from '../model.js';
import { h, icon } from './dom.js';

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

  dialog.replaceChildren(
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
