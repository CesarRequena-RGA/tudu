// The quick-add box: creates tasks (or, on the Notes side, notes) from one line, with suggestions
// while typing shortcuts. Pasting several lines offers to create one task per line.

import { applySuggestion, suggestionsFor, tokenAtCaret } from '../autocomplete.js';
import { addTask, ensureOption, getField, removeTask } from '../model.js';
import { splitPastedLines } from '../paste.js';
import { NONE } from '../query.js';
import { parseQuickAdd } from '../quickadd.js';
import { fill, h } from './dom.js';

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
    fill(list,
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
  input.addEventListener('click', () => {
    // On the Notes side, clicking the empty box starts a note and puts the cursor in its text.
    if (ctx.ui.side === 'notes' && !input.value) {
      input.blur();
      ctx.createNote();
      return;
    }
    update();
  });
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
    if (ctx.ui.side === 'notes') {
      const text = input.value;
      input.value = '';
      input.blur();
      ctx.createNote(text);
      return;
    }
    createTask(input.value, ctx);
    input.value = '';
  });

  setupPaste(form, input, ctx);
}

/**
 * Pasting text with several lines shows a small prompt: create one task per line (Enter),
 * or paste it as a single line (Esc).
 */
function setupPaste(form, input, ctx) {
  const prompt = h('div', { class: 'paste-prompt', role: 'dialog', 'aria-label': 'Create several tasks', hidden: true });
  form.querySelector('.quick-add-field')?.append(prompt);
  /** lines: tasks to create (typed text merged in); pasted: just the pasted lines. */
  /** @type {{ lines: string[], pasted: string[], start: number, end: number } | null} */
  let pending = null;

  const close = () => {
    pending = null;
    prompt.hidden = true;
    document.removeEventListener('keydown', onKey, true);
  };

  const createAll = () => {
    const { lines } = pending;
    close();
    const ids = createTasks(lines, ctx);
    input.value = '';
    input.focus();
    if (ids.length) {
      ctx.toast(`Created ${ids.length} tasks`, {
        label: 'Undo',
        onClick: () => ctx.store.update((data) => ids.forEach((id) => removeTask(data, id))),
      });
    }
  };

  const pasteAsOne = () => {
    const { pasted, start, end } = pending;
    close();
    input.setRangeText(pasted.join(' '), start, end, 'end');
    input.focus();
    input.dispatchEvent(new Event('input'));
  };

  // While the prompt is open, Enter creates and Esc pastes as one line.
  function onKey(event) {
    if (!pending) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      createAll();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      pasteAsOne();
    }
  }

  input.addEventListener('paste', (event) => {
    if (ctx.ui.side === 'notes') return; // a note's title is one line: paste normally
    const text = event.clipboardData?.getData('text/plain') ?? '';
    const lines = splitPastedLines(text);
    if (lines.length < 2) return; // a single line pastes normally
    event.preventDefault();
    // Whatever was already typed becomes the first task.
    const before = input.value.slice(0, input.selectionStart ?? 0).trim();
    const after = input.value.slice(input.selectionEnd ?? input.value.length).trim();
    const all = [before && `${before} ${lines[0]}`.trim(), ...(before ? lines.slice(1) : lines)].filter(Boolean);
    if (after) all[all.length - 1] = `${all[all.length - 1]} ${after}`;
    pending = { lines: all, pasted: lines, start: input.selectionStart ?? 0, end: input.selectionEnd ?? 0 };

    const shown = all.slice(0, 5);
    fill(prompt,
      h('p', { class: 'paste-title' }, `Paste ${all.length} lines as separate tasks?`),
      h(
        'ul',
        { class: 'paste-preview' },
        shown.map((line) => h('li', null, line)),
        all.length > shown.length && h('li', { class: 'muted' }, `+${all.length - shown.length} more`),
      ),
      h(
        'div',
        { class: 'paste-actions' },
        h('button', { type: 'button', class: 'btn btn-sm ghost', onclick: pasteAsOne }, 'Paste as one', h('kbd', null, 'Esc')),
        h('button', { type: 'button', class: 'btn btn-sm primary', onclick: createAll }, `Create ${all.length} tasks`, h('kbd', null, '↵')),
      ),
    );
    prompt.hidden = false;
    document.addEventListener('keydown', onKey, true);
  });

  // Typing or clicking elsewhere dismisses the prompt (nothing is pasted).
  input.addEventListener('input', () => pending && close());
  document.addEventListener('pointerdown', (event) => {
    if (pending && !prompt.contains(/** @type {Node} */ (event.target))) close();
  });
}

/**
 * Creates a task from quick-add text. `preset` values (e.g. the group it was added in) come first;
 * shortcuts typed in the text add to them, or replace them for single-value fields.
 * @param {string} text @param {Record<string, string>} [preset]
 */
export function createTask(text, ctx, preset = {}) {
  let id = null;
  ctx.store.update((data) => (id = addParsedTask(data, text, ctx, preset)));
  return id;
}

/**
 * Creates several tasks in one save, keeping their order (the first line ends up on top).
 * @param {string[]} texts
 * @param {Record<string, string | string[]>} [preset]
 * @param {{ description?: string, fromView?: boolean }} [options] fromView: also take the current view's filter values
 * @returns {string[]} ids of the created tasks
 */
export function createTasks(texts, ctx, preset = {}, options = {}) {
  const ids = [];
  ctx.store.update((data) => {
    // New tasks go on top, so add from the last line up.
    for (const text of [...texts].reverse()) {
      const id = addParsedTask(data, text, ctx, preset, options);
      if (id) ids.push(id);
    }
  });
  return ids;
}

/** Parses one line of quick-add text and adds it. @returns {string | null} the new task id */
function addParsedTask(data, text, ctx, preset, { description = '', fromView = true } = {}) {
  const parsed = quickAddValues(data, text, ctx, preset, fromView);
  if (!parsed.title) return null;
  return addTask(data, { title: parsed.title, description, values: parsed.values }).id;
}

/**
 * The title and field values of a line of quick-add text (#project @owner !importance ^deadline).
 * Shortcuts add to `preset` values (or replace them for single-value fields); unknown project and
 * owner names are created. With fromView, the current view's single filter values are added too,
 * so a new item doesn't vanish from the view it was added in.
 * @param {import('../model.js').Data} data @param {string} text
 * @param {Record<string, string | string[]>} preset @param {boolean} fromView
 */
export function quickAddValues(data, text, ctx, preset = {}, fromView = true) {
  const { ui } = ctx;
  const parsed = parseQuickAdd(text, ctx.today());
  /** @type {Record<string, string | string[]>} */
  const values = { ...preset };
  for (const [fieldId, labels] of [['project', parsed.projects], ['owner', parsed.owners]]) {
    const ids = labels.map((label) => ensureOption(data, fieldId, label)?.id).filter(Boolean);
    // A single-value field keeps the last one typed.
    if (!ids.length) continue;
    const multiple = getField(data, fieldId)?.multiple;
    values[fieldId] = multiple ? [...new Set([...[preset[fieldId] ?? []].flat(), ...ids])] : ids[ids.length - 1];
  }
  if (parsed.importance && getField(data, 'importance')?.options.some((o) => o.id === parsed.importance)) values.importance = parsed.importance;
  if (parsed.deadline) values.deadline = parsed.deadline;
  if (fromView) {
    for (const [fieldId, selected] of Object.entries(ui.config.filters)) {
      const field = getField(data, fieldId);
      if (ui.config.exclude?.includes(fieldId)) continue;
      if (field?.type === 'select' && selected.length === 1 && !values[fieldId] && selected[0] !== NONE) values[fieldId] = selected[0];
    }
    if (ui.config.filters.deadline?.includes('today') && !ui.config.exclude?.includes('deadline') && !values.deadline) values.deadline = ctx.today();
  }
  return { title: parsed.title, values };
}
