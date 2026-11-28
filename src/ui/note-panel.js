// The note drawer: title, fields, formatting toolbar and the rich-text body.
// The editor (vendor/editor.js, ~540 KB) is loaded the first time a note opens. If it can't load,
// the body is shown as Markdown in a plain text box that still saves.

import { suggestionsFor } from '../autocomplete.js';
import { ensureOption, getField, toggleValue, valuesOf } from '../model.js';
import { getNote, noteFields } from '../notes.js';
import { fill, h, icon } from './dom.js';
import { deleteNote, formatEdited } from './note-list.js';
import { createTasks } from './quick-add.js';
import { autoGrow, fieldRow } from './task-panel.js';

/** True while the panel itself is saving, so it doesn't rebuild under the user's cursor. */
let selfEdit = false;
/** The open note's editor (one at a time). */
let current = /** @type {{ noteId: string, api: any } | null} */ (null);
/** @type {Promise<any> | null} */
let editorModule = null;

const loadEditor = () => (editorModule ??= import('../../vendor/editor.js').catch((error) => ((editorModule = null), Promise.reject(error))));

/** @param {HTMLDialogElement} dialog */
export function openNoteId(dialog) {
  return dialog.open ? dialog.dataset.noteId ?? null : null;
}

/** Sends the open editor's last keystrokes to the store (before the tab hides or closes). */
export function flushNotePanel() {
  current?.api?.flush();
}

/**
 * @param {HTMLDialogElement} dialog @param {string} noteId
 * @param {{ focusBody?: boolean }} [options] focusBody: put the cursor in the text (new notes)
 */
export function openNotePanel(dialog, ctx, noteId, { focusBody = false } = {}) {
  if (dialog.dataset.noteId !== noteId) forget(dialog);
  dialog.dataset.noteId = noteId;
  build(dialog, ctx, { focusBody });
  if (!dialog.open) {
    dialog.showModal();
    dialog.onclick = (event) => {
      if (event.target === dialog) dialog.close();
    };
    dialog.onclose = () => {
      const id = dialog.dataset.noteId ?? '';
      forget(dialog);
      delete dialog.dataset.noteId;
      // The list re-rendered while the note was open: return focus to its row (or to quick add).
      const row = document.querySelector(`#tasks li[data-id="${CSS.escape(id)}"] .note-title`);
      /** @type {HTMLElement | null} */ (row ?? document.getElementById('quick-add-input'))?.focus();
    };
  }
  if (!focusBody) /** @type {HTMLElement | null} */ (dialog.querySelector('.panel-title'))?.focus();
}

function teardown() {
  current?.api?.destroy();
  current = null;
}

/** @param {HTMLDialogElement} dialog */
function forget(dialog) {
  teardown();
  delete /** @type {any} */ (dialog)._parts;
}

/** After any data change: refresh the header and fields, never the editor the user is typing in. */
export function refreshNotePanel(dialog, ctx) {
  if (!dialog.open || selfEdit) return;
  if (!getNote(ctx.store.data, dialog.dataset.noteId ?? '')) return dialog.close();
  build(dialog, ctx, {});
}

function build(dialog, ctx, { focusBody = false }) {
  const { store } = ctx;
  const note = getNote(store.data, dialog.dataset.noteId ?? '');
  if (!note) return;

  /**
   * Saves a change and marks the note edited. The note is looked up by id each time: loading the
   * folder or an import can replace the note object while the editor stays open.
   * Pass rebuild=true when the panel layout must change.
   * @param {(data: import('../model.js').Data, note: import('../notes.js').Note) => void} mutate
   */
  const noteId = note.id;
  const edit = (mutate, rebuild = false) => {
    selfEdit = !rebuild;
    try {
      store.update((data) => {
        const live = getNote(data, noteId);
        if (!live) return;
        mutate(data, live);
        live.updated = new Date().toISOString();
      });
    } finally {
      selfEdit = false;
    }
  };

  // Fixed sections: refreshes rebuild header, fields and footer, never the editor (moving it would
  // take the focus away while typing).
  let parts = /** @type {{ head: HTMLElement, fields: HTMLElement, body: HTMLElement, foot: HTMLElement } | undefined} */ (/** @type {any} */ (dialog)._parts);
  if (!parts || parts.body.dataset.noteId !== note.id) {
    parts = {
      head: h('div', { class: 'note-head' }),
      fields: h('section', { class: 'panel-fields', 'aria-label': 'Fields' }),
      body: h('section', { class: 'note-editor', 'aria-label': 'Note text', dataset: { noteId: note.id } }),
      foot: h('p', { class: 'muted small panel-foot' }),
    };
    /** @type {any} */ (dialog)._parts = parts;
    fill(dialog, h('h2', { id: 'note-dialog-title', class: 'visually-hidden' }), parts.head, parts.fields, parts.body, parts.foot);
    mountEditor(parts.body, note, dialog, ctx, edit, focusBody);
  }
  /** @type {HTMLElement} */ (dialog.querySelector('#note-dialog-title')).textContent = `Note: ${note.title || 'Untitled'}`;
  const oldTitle = /** @type {HTMLTextAreaElement | null} */ (parts.head.querySelector('.panel-title'));
  const titleHasFocus = Boolean(oldTitle) && document.activeElement === oldTitle;

  fill(parts.head,
    h(
      'header',
      { class: 'panel-header' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn pin-btn',
          'aria-pressed': String(note.pinned), // the state; the name stays "Pin"
          onclick: () => store.update(() => (note.pinned = !note.pinned)),
        },
        icon('pin', 16),
        'Pin',
      ),
      h(
        'div',
        { class: 'panel-header-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn',
            'aria-label': 'Delete note',
            onclick: () => {
              dialog.close();
              deleteNote(note, ctx);
            },
          },
          icon('trash'),
        ),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')),
      ),
    ),
    h('label', { class: 'visually-hidden', for: 'note-title' }, 'Title'),
    autoGrow(
      h('textarea', {
        id: 'note-title',
        class: 'panel-title',
        rows: 1,
        value: note.title,
        placeholder: 'Note title',
        oninput: (e) => edit((_data, live) => (live.title = e.target.value)),
        onkeydown: (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          current?.api?.focus('start');
        },
      }),
    ),
  );
  fill(parts.fields, noteFields(store.data).map((field) => fieldRow(field, note, edit, ctx)));
  fill(parts.foot,
    `Edited ${formatEdited(note.updated, ctx.today())}`,
    note.file && store.notesInFolder ? ` · ${store.folderName}/notes/${note.file}` : store.notesInFolder ? '' : ' · saved in this browser',
  );
  if (titleHasFocus) {
    const next = /** @type {HTMLTextAreaElement} */ (parts.head.querySelector('.panel-title'));
    next.focus();
    next.setSelectionRange(next.value.length, next.value.length);
  }
}

/** Puts the toolbar and editor (or the plain-text fallback) into the body section. */
function mountEditor(section, note, dialog, ctx, edit, focusBody) {
  const { store } = ctx;
  teardown();
  const host = h('div', { class: 'note-editor-host' });
  const loading = h('p', { class: 'muted small note-loading', role: 'status' });
  fill(section, loading, host);
  // Text added after the status element exists, so screen readers announce it.
  requestAnimationFrame(() => loading.isConnected && (loading.textContent = 'Loading editor…'));

  loadEditor()
    .then(({ createNoteEditor }) => {
      // The user may have closed this note (or opened another) while the editor loaded.
      if (!dialog.open || dialog.dataset.noteId !== note.id || !section.isConnected) return;
      const fieldFor = (char) => (char === '@' ? 'owner' : 'project');
      const api = createNoteEditor({
        element: host,
        markdown: note.body,
        placeholder: 'Write here. Type # for a heading, #word for a project, @name for an owner, - [ ] for a checklist.',
        onChange: (markdown) => edit((_data, live) => (live.body = markdown)),
        suggest: (char, query) => suggestionsFor({ sigil: char, query, start: 0, end: 0 }, store.data, ctx.today()),
        onTag: (char, item) =>
          edit((data, live) => {
            const fieldId = fieldFor(char);
            const current = valuesOf(live, fieldId);
            const option = ensureOption(data, fieldId, item.insert.replace(/_/g, ' '));
            // A field that holds one value is only filled when empty: a mention never replaces it.
            if (current.length && !getField(data, fieldId)?.multiple) return;
            if (option && !current.includes(option.id)) toggleValue(data, live, fieldId, option.id, true);
          }, true),
        tagColor: (char, label) => {
          const wanted = label.replace(/_/g, ' ').toLowerCase();
          return getField(store.data, fieldFor(char))?.options.find((o) => o.label.toLowerCase() === wanted)?.color ?? null;
        },
        resolveImage: (src) => store.imageUrl(src),
        saveImages: async (files) => {
          try {
            return await Promise.all(files.map((file) => store.saveImage(note, file)));
          } catch (error) {
            ctx.toast(`Couldn’t save the image: ${error?.message ?? 'unknown error'}`);
            return [];
          }
        },
        askLink: (currentHref) => window.prompt('Link address (leave empty to remove the link)', currentHref),
        onEscape: () => dialog.close(),
      });
      current = { noteId: note.id, api };
      loading.remove();
      section.prepend(toolbar(api, note, ctx));
      if (focusBody) api.focus('end');
    })
    .catch(() => {
      // Offline on first use, or the file is missing: edit the Markdown directly.
      fill(section,
        h('p', { class: 'banner banner-error small', role: 'alert' }, 'The editor couldn’t load, so this note is shown as plain Markdown. Changes still save.'),
        h('label', { class: 'visually-hidden', for: 'note-markdown' }, 'Note text (Markdown)'),
        autoGrow(h('textarea', { id: 'note-markdown', class: 'note-markdown', value: note.body, oninput: (e) => edit((_data, live) => (live.body = e.target.value)) })),
      );
    });
}

/** The formatting toolbar. Buttons show whether the format is on where the cursor is. */
function toolbar(api, note, ctx) {
  const button = (name, label, content, shortcut) =>
    h(
      'button',
      {
        type: 'button',
        class: 'tool-btn',
        dataset: { cmd: name },
        'aria-label': label,
        'aria-pressed': 'false',
        title: shortcut ? `${label} (${shortcut})` : label,
        // mousedown keeps the editor's selection; click runs the command.
        onmousedown: (e) => e.preventDefault(),
        onclick: () => api.run(name),
      },
      content,
    );
  const fileInput = h('input', {
    type: 'file',
    accept: 'image/*',
    multiple: true,
    hidden: true,
    onchange: (e) => {
      void api.addImages([...e.target.files]);
      e.target.value = '';
    },
  });
  const bar = h(
    'div',
    { class: 'note-toolbar', role: 'toolbar', 'aria-label': 'Formatting' },
    button('heading', 'Heading', h('span', { class: 'tool-text', 'aria-hidden': 'true' }, 'H1')),
    button('subheading', 'Subheading', h('span', { class: 'tool-text', 'aria-hidden': 'true' }, 'H2')),
    h('span', { class: 'tool-sep', 'aria-hidden': 'true' }),
    button('bold', 'Bold', h('b', { 'aria-hidden': 'true' }, 'B'), '⌘B'),
    button('italic', 'Italic', h('i', { 'aria-hidden': 'true' }, 'I'), '⌘I'),
    button('strike', 'Strikethrough', h('s', { 'aria-hidden': 'true' }, 'S'), '⌘⇧S'),
    button('link', 'Link', icon('link', 16), '⌘K'),
    h('span', { class: 'tool-sep', 'aria-hidden': 'true' }),
    button('bullet', 'Bulleted list', icon('bullet', 16)),
    button('ordered', 'Numbered list', icon('numbered', 16)),
    button('check', 'Checklist', icon('checklist', 16)),
    button('quote', 'Quote', icon('quote', 16)),
    h('span', { class: 'tool-sep', 'aria-hidden': 'true' }),
    h(
      'button',
      { type: 'button', class: 'tool-btn', 'aria-label': 'Add image', title: 'Add image (or paste / drop one)', onmousedown: (e) => e.preventDefault(), onclick: () => fileInput.click() },
      icon('image', 16),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'tool-btn tool-wide',
        'aria-label': 'Make task',
        title: 'Turn the checklist items in the selection (or the current line) into tasks',
        onmousedown: (e) => e.preventDefault(),
        onclick: () => makeTasks(api, note, ctx),
      },
      icon('totask', 16),
      h('span', null, 'Make task'),
    ),
    fileInput,
  );
  const refresh = () => bar.querySelectorAll('[data-cmd]').forEach((b) => b.setAttribute('aria-pressed', String(api.isActive(/** @type {HTMLElement} */ (b).dataset.cmd))));
  api.onState(refresh);
  refresh();
  rovingFocus(bar);
  return bar;
}

/**
 * One Tab stop for the whole toolbar; arrow keys, Home and End move between its buttons
 * (the toolbar pattern screen readers announce).
 * @param {HTMLElement} bar
 */
function rovingFocus(bar) {
  const buttons = () => /** @type {HTMLElement[]} */ ([...bar.querySelectorAll('button')]);
  const focusAt = (index) => {
    const list = buttons();
    const next = list[(index + list.length) % list.length];
    list.forEach((b) => b.setAttribute('tabindex', b === next ? '0' : '-1'));
    next.focus();
  };
  buttons().forEach((b, i) => b.setAttribute('tabindex', i === 0 ? '0' : '-1'));
  bar.addEventListener('keydown', (event) => {
    const index = buttons().indexOf(/** @type {HTMLElement} */ (document.activeElement));
    if (index < 0) return;
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: -1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    focusAt(moves[event.key]);
  });
  bar.addEventListener('focusin', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.tagName === 'BUTTON') buttons().forEach((b) => b.setAttribute('tabindex', b === target ? '0' : '-1'));
  });
}

/** Creates one task per selected checklist item (or the current line), with the note's values. */
function makeTasks(api, note, ctx) {
  const lines = api.selectedLines();
  if (!lines.length) return ctx.toast('Put the cursor on a checklist item (or select several) first');
  const data = ctx.store.data;
  /** @type {Record<string, string | string[]>} */
  const preset = {};
  for (const field of noteFields(data)) if (field.type === 'select' && note.values[field.id]) preset[field.id] = note.values[field.id];
  const ids = createTasks(lines, ctx, preset, { description: `From note “${note.title || 'Untitled'}”`, fromView: false });
  ctx.toast(ids.length === 1 ? 'Created 1 task' : `Created ${ids.length} tasks`, {
    label: 'Undo',
    onClick: () => ctx.store.update((d) => (d.tasks = d.tasks.filter((t) => !ids.includes(t.id)))),
  });
}
