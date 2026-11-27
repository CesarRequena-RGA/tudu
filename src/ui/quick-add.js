// The quick-add box: creates tasks from one line, with suggestions while typing shortcuts.

import { applySuggestion, suggestionsFor, tokenAtCaret } from '../autocomplete.js';
import { addTask, ensureOption, getField } from '../model.js';
import { NONE } from '../query.js';
import { parseQuickAdd } from '../quickadd.js';
import { h } from './dom.js';

/**
 * @param {HTMLFormElement} form
 * @param {HTMLInputElement} input
 */
export function setupQuickAdd(form, input, ctx) {
  const list = h('ul', { id: 'quick-add-suggestions', class: 'suggestions', role: 'listbox', 'aria-label': 'Suggestions', hidden: true });
  input.after(list);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');

  /** @type {import('../autocomplete.js').Suggestion[]} */
  let items = [];
  /** @type {import('../autocomplete.js').Token | null} */
  let token = null;
  let active = 0;

  function close() {
    items = [];
    token = null;
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function update() {
    const caret = input.selectionStart ?? input.value.length;
    token = input.selectionStart === input.selectionEnd ? tokenAtCaret(input.value, caret) : null;
    items = token ? suggestionsFor(token, ctx.store.data, ctx.today()) : [];
    if (!items.length) return close();
    active = Math.min(active, items.length - 1);
    renderList();
  }

  function renderList() {
    list.replaceChildren(
      ...items.map((item, i) =>
        h(
          'li',
          {
            id: `suggestion-${i}`,
            role: 'option',
            class: `suggestion${item.create ? ' create' : ''}`,
            'aria-selected': String(i === active),
            // mousedown (not click) so the input keeps focus.
            onmousedown: (event) => {
              event.preventDefault();
              accept(i);
            },
            onmousemove: () => {
              if (active !== i) {
                active = i;
                renderList();
              }
            },
          },
          item.color ? h('span', { class: 'dot', style: { background: item.color } }) : h('span', { class: 'sigil' }, token?.sigil),
          h('span', { class: 'suggestion-label' }, item.label),
          item.hint && h('span', { class: 'suggestion-hint' }, item.hint),
        ),
      ),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-activedescendant', `suggestion-${active}`);
  }

  /** @param {number} index */
  function accept(index) {
    const item = items[index];
    if (!item || !token) return;
    const next = applySuggestion(input.value, token, item);
    input.value = next.text;
    input.setSelectionRange(next.caret, next.caret);
    close();
  }

  input.addEventListener('input', () => {
    active = 0;
    update();
  });
  input.addEventListener('click', update);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (list.hidden) {
      // Moving the caret back into a shortcut word reopens suggestions.
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') requestAnimationFrame(update);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      renderList();
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      accept(active);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      requestAnimationFrame(update);
    }
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    close();
    createTask(input.value, ctx);
    input.value = '';
  });
}

/**
 * Creates a task from quick-add text. `preset` values (e.g. the group it was added in) come first;
 * shortcuts typed in the text add to them, or replace them for single-value fields.
 * @param {string} text @param {Record<string, string>} [preset]
 */
export function createTask(text, ctx, preset = {}) {
  const { store, ui } = ctx;
  const parsed = parseQuickAdd(text, ctx.today());
  if (!parsed.title) return;
  store.update((data) => {
    /** @type {Record<string, string | string[]>} */
    const values = { ...preset };
    for (const [fieldId, labels] of [['project', parsed.projects], ['owner', parsed.owners]]) {
      const ids = labels.map((label) => ensureOption(data, fieldId, label)?.id).filter(Boolean);
      // A single-value field keeps the last one typed.
      if (!ids.length) continue;
      const multiple = getField(data, fieldId)?.multiple;
      values[fieldId] = multiple ? [...new Set([...(preset[fieldId] ? [preset[fieldId]] : []), ...ids])] : ids[ids.length - 1];
    }
    if (parsed.importance && getField(data, 'importance')?.options.some((o) => o.id === parsed.importance)) values.importance = parsed.importance;
    if (parsed.deadline) values.deadline = parsed.deadline;
    // New tasks pick up the values the current view filters on, so they don't vanish from view.
    for (const [fieldId, selected] of Object.entries(ui.config.filters)) {
      const field = getField(data, fieldId);
      if (ui.config.exclude?.includes(fieldId)) continue;
      if (field?.type === 'select' && selected.length === 1 && !values[fieldId] && selected[0] !== NONE) values[fieldId] = selected[0];
    }
    if (ui.config.filters.deadline?.includes('today') && !ui.config.exclude?.includes('deadline') && !values.deadline) values.deadline = ctx.today();
    addTask(data, { title: parsed.title, values });
  });
}
