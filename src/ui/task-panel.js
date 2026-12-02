// The task detail drawer: title, description, fields and subtasks.

import { addComment, addSubtask, ensureOption, getTask, removeComment, removeSubtask, removeTask, setDone, setValue, toggleValue, valuesOf } from '../model.js';
import { findLinks, shortUrl } from '../links.js';
import { fill, h, icon, linkText } from './dom.js';

const NEW_OPTION = '__new__';
/** True while the panel itself is saving, so it doesn't rebuild under the user's cursor. */
let selfEdit = false;

/** @param {HTMLDialogElement} dialog @param {string} taskId */
export function openTaskPanel(dialog, ctx, taskId) {
  dialog.dataset.taskId = taskId;
  build(dialog, ctx);
  if (!dialog.open) {
    dialog.showModal();
    // Close when clicking the dimmed backdrop.
    dialog.onclick = (event) => {
      // (Block body on purpose: an on-handler that returns false would cancel every click inside.)
      if (event.target === dialog) dialog.close();
    };
    dialog.onclose = () => delete dialog.dataset.taskId;
  }
  /** @type {HTMLElement | null} */ (dialog.querySelector('.panel-title'))?.focus();
}

/** Called after any data change: rebuild unless the change came from typing in the panel. */
export function refreshTaskPanel(dialog, ctx) {
  if (!dialog.open || selfEdit) return;
  if (!getTask(ctx.store.data, dialog.dataset.taskId ?? '')) return dialog.close();
  build(dialog, ctx);
}

function build(dialog, ctx) {
  const { store } = ctx;
  const task = getTask(store.data, dialog.dataset.taskId ?? '');
  if (!task) return;

  /** Saves a change. Pass rebuild=true when the panel layout must change. */
  const edit = (mutate, rebuild = false) => {
    selfEdit = !rebuild;
    try {
      store.update(mutate);
    } finally {
      selfEdit = false;
    }
  };

  // A text box can't hold links, so the addresses in the description are listed under it.
  const descLinks = h('div', { class: 'panel-links' }, descriptionLinks(task.description));

  fill(dialog,
    h(
      'header',
      { class: 'panel-header' },
      h(
        'button',
        { type: 'button', class: 'btn', onclick: () => edit(() => setDone(task, !task.done), true) },
        icon('check', 16),
        task.done ? 'Mark not done' : 'Complete',
      ),
      h(
        'div',
        { class: 'panel-header-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn',
            'aria-label': 'Delete task',
            onclick: () => {
              if (!confirm(`Delete “${task.title}” and its subtasks?`)) return;
              dialog.close();
              store.update((data) => removeTask(data, task.id));
            },
          },
          icon('trash'),
        ),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')),
      ),
    ),
    h('h2', { id: 'task-dialog-title', class: 'visually-hidden' }, 'Task details'),
    h('label', { class: 'visually-hidden', for: 'panel-title' }, 'Title'),
    autoGrow(
      h('textarea', {
        id: 'panel-title',
        class: 'panel-title',
        rows: 1,
        value: task.title,
        placeholder: 'Task name',
        oninput: (e) => edit(() => (task.title = e.target.value)),
        onkeydown: (e) => {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          dialog.close();
        },
      }),
    ),
    h('label', { class: 'visually-hidden', for: 'panel-desc' }, 'Description'),
    autoGrow(
      h('textarea', {
        id: 'panel-desc',
        class: 'panel-desc',
        rows: 2,
        value: task.description,
        placeholder: 'Description',
        oninput: (e) => {
          edit(() => (task.description = e.target.value));
          fill(descLinks, descriptionLinks(e.target.value));
        },
      }),
    ),
    descLinks,
    h('section', { class: 'panel-fields', 'aria-label': 'Fields' }, store.data.fields.map((field) => fieldRow(field, task, edit, ctx))),
    subtaskSection(task, edit),
    commentSection(task, edit),
    h('p', { class: 'muted small panel-foot' }, `Created ${new Date(task.createdAt).toLocaleDateString()}`),
  );
}

export function fieldRow(field, task, edit, ctx) {
  const id = `field-${field.id}`;
  const value = task.values[field.id] ?? '';
  let control;

  if (field.type === 'select' && field.multiple) {
    const chosen = valuesOf(task, field.id)
      .map((optionId) => field.options.find((o) => o.id === optionId))
      .filter(Boolean);
    control = h(
      'div',
      { class: 'multi-control' },
      chosen.map((o) =>
        h(
          'span',
          { class: 'multi-chip', style: { '--chip': o.color } },
          o.label,
          h(
            'button',
            { type: 'button', class: 'icon-btn', 'aria-label': `Remove ${o.label}`, onclick: () => edit((data) => toggleValue(data, task, field.id, o.id, false), true) },
            icon('x', 12),
          ),
        ),
      ),
      optionPicker({
        id,
        field,
        options: field.options.filter((o) => !chosen.includes(o)),
        emptyLabel: chosen.length ? '+ Add…' : '+ Add',
        onPick: (optionId) => edit((data) => toggleValue(data, task, field.id, optionId, true), true),
        onCreate: (label) =>
          edit((data) => {
            const option = ensureOption(data, field.id, label);
            if (option) toggleValue(data, task, field.id, option.id, true);
          }, true),
      }),
    );
  } else if (field.type === 'select') {
    const current = field.options.find((o) => o.id === value);
    control = optionPicker({
      id,
      field,
      options: field.options,
      selectedId: current?.id,
      color: current?.color,
      emptyLabel: '—',
      onPick: (optionId) => edit((data) => setValue(data, task, field.id, optionId), true),
      onCreate: (label) =>
        edit((data) => {
          const option = ensureOption(data, field.id, label);
          if (option) setValue(data, task, field.id, option.id);
        }, true),
    });
  } else if (field.type === 'date') {
    control = h(
      'div',
      { class: 'date-control' },
      h('input', { id, type: 'date', value, onchange: (e) => edit((data) => setValue(data, task, field.id, e.target.value), true) }),
      h(
        'button',
        { type: 'button', class: 'link-btn', onclick: () => edit((data) => setValue(data, task, field.id, ctx.today()), true) },
        'Today',
      ),
      value && h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Clear ${field.name}`, onclick: () => edit((data) => setValue(data, task, field.id, ''), true) }, icon('x', 14)),
    );
  } else {
    control = h('input', { id, value, placeholder: 'Empty', oninput: (e) => edit((data) => setValue(data, task, field.id, e.target.value)) });
  }

  return h('div', { class: 'field-row' }, h('label', { for: id }, field.name), control);
}

/**
 * A dropdown of a field's values with a "+ New…" entry that turns into a text box.
 * @param {{ id: string, field: import('../model.js').Field, options: import('../model.js').Option[],
 *   selectedId?: string, color?: string, emptyLabel: string,
 *   onPick: (optionId: string) => void, onCreate: (label: string) => void }} props
 */
function optionPicker({ id, field, options, selectedId, color, emptyLabel, onPick, onCreate }) {
  return h(
    'select',
    {
      id,
      style: color ? { '--chip': color } : null,
      class: color ? 'has-value' : '',
      onchange: (e) => {
        if (e.target.value !== NEW_OPTION) return onPick(e.target.value);
        // Swap the dropdown for a text box to name the new value.
        const input = h('input', {
          id,
          placeholder: `New ${field.name.toLowerCase()}…`,
          onkeydown: (ev) => {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              input.blur();
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              ev.stopPropagation();
              input.value = '';
              input.blur();
            }
          },
          onblur: () => {
            const label = input.value.trim();
            onCreate(label);
            document.getElementById(id)?.focus();
          },
        });
        e.target.replaceWith(input);
        input.focus();
      },
    },
    h('option', { value: '' }, emptyLabel),
    options.map((o) => h('option', { value: o.id, selected: o.id === selectedId }, o.label)),
    h('option', { value: NEW_OPTION }, `+ New ${field.name.toLowerCase()}…`),
  );
}

function subtaskSection(task, edit) {
  const done = task.subtasks.filter((s) => s.done).length;
  const addInput = h('input', {
    id: 'new-subtask',
    placeholder: '+ Add subtask',
    autocomplete: 'off',
    onkeydown: (e) => {
      if (e.key !== 'Enter' || !e.target.value.trim()) return;
      e.preventDefault();
      edit(() => addSubtask(task, e.target.value), true);
      document.getElementById('new-subtask')?.focus();
    },
  });

  return h(
    'section',
    { class: 'panel-subtasks', 'aria-label': 'Subtasks' },
    h('h3', null, 'Subtasks', task.subtasks.length > 0 && h('span', { class: 'count' }, `${done}/${task.subtasks.length}`)),
    h(
      'ul',
      null,
      task.subtasks.map((sub) => {
        const note = autoGrow(
          h('textarea', {
            class: 'subtask-desc',
            rows: 1,
            value: sub.description,
            placeholder: 'Description',
            'aria-label': `Description for ${sub.title}`,
            hidden: !sub.description,
            oninput: (e) => edit(() => (sub.description = e.target.value)),
          }),
        );
        return h(
          'li',
          { class: `panel-subtask${sub.done ? ' done' : ''}` },
          h(
            'div',
            { class: 'panel-subtask-row' },
            h(
              'button',
              {
                type: 'button',
                role: 'checkbox',
                class: 'check small',
                'aria-checked': String(sub.done),
                'aria-label': `${sub.done ? 'Mark not done' : 'Mark done'}: ${sub.title}`,
                onclick: () => edit(() => (sub.done = !sub.done), true),
              },
              icon('check', 10),
            ),
            h('input', { class: 'subtask-title', value: sub.title, 'aria-label': 'Subtask title', oninput: (e) => edit(() => (sub.title = e.target.value)) }),
            h(
              'button',
              {
                type: 'button',
                class: 'icon-btn',
                'aria-label': `Add description to ${sub.title}`,
                onclick: () => {
                  note.hidden = false;
                  note.focus();
                },
              },
              icon('note', 14),
            ),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Delete subtask ${sub.title}`, onclick: () => edit(() => removeSubtask(task, sub.id), true) }, icon('x', 14)),
          ),
          note,
        );
      }),
    ),
    h('label', { class: 'visually-hidden', for: 'new-subtask' }, 'Add subtask'),
    addInput,
  );
}

function commentSection(task, edit) {
  const addInput = autoGrow(
    h('textarea', {
      id: 'new-comment',
      rows: 1,
      placeholder: '+ Add comment',
      onkeydown: (e) => {
        // Enter posts; Shift+Enter starts a new line.
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        if (!e.target.value.trim()) return;
        edit(() => addComment(task, e.target.value), true);
        document.getElementById('new-comment')?.focus();
      },
    }),
  );

  return h(
    'section',
    { class: 'panel-comments', 'aria-label': 'Comments' },
    h('h3', null, 'Comments', task.comments.length > 0 && h('span', { class: 'count' }, String(task.comments.length))),
    task.comments.length > 0 &&
      h(
        'ul',
        null,
        task.comments.map((c) =>
          h(
            'li',
            { class: 'panel-comment' },
            h(
              'div',
              { class: 'panel-comment-meta' },
              h('time', { class: 'muted small', datetime: c.createdAt }, formatCommentDate(c.createdAt)),
              h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Delete comment from ${formatCommentDate(c.createdAt)}`, onclick: () => edit(() => removeComment(task, c.id), true) }, icon('x', 14)),
            ),
            h('p', { class: 'panel-comment-text' }, linkText(c.text)),
          ),
        ),
      ),
    h('label', { class: 'visually-hidden', for: 'new-comment' }, 'Add comment'),
    addInput,
    h('p', { class: 'muted small panel-comment-hint' }, 'Enter to post, Shift+Enter for a new line'),
  );
}

/** The web addresses in a description as compact links, or nothing. @param {string} text */
function descriptionLinks(text) {
  const links = findLinks(text);
  return links.length
    ? h(
        'ul',
        { 'aria-label': 'Links in the description' },
        links.map((l) =>
          h('li', null, h('a', { class: 'panel-link', href: l.href, target: '_blank', rel: 'noopener noreferrer', title: l.href }, icon('link', 14), h('span', null, shortUrl(l.href)))),
        ),
      )
    : null;
}

/** "Dec 2, 14:05", with the year when it isn't this year. @param {string} iso */
export function formatCommentDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${day}, ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** Makes a textarea grow with its content. @param {HTMLElement} textarea */
export function autoGrow(textarea) {
  const resize = () => {
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  };
  textarea.addEventListener('input', resize);
  requestAnimationFrame(resize);
  return textarea;
}
