// The MCP server's write tools. Each one is an operation ({ tool, args }) that runs against the
// data: once on a copy to show the user a summary (prepare), and again on freshly read data when
// the user confirms (apply). Pure functions: no file access.

import { addComment, addField, addSubtask, addTask, ensureOption, getTask, setDone, setValue, uid, valuesOf } from '../src/model.js';
import { addNote, getNote } from '../src/notes.js';
import { splitPastedLines } from '../src/paste.js';
import { parseQuickAdd } from '../src/quickadd.js';
import { normalize } from '../src/search.js';
import { UserError, clip, dateFrom, fieldByName, optionByLabel, valuesText } from './common.js';

/** @typedef {import('../src/model.js').Data} Data */
/** @typedef {{ tool: string, args: any }} Op */
/** @typedef {{ today: string, now: string }} Ctx */
/** @typedef {{ summary: string[], notes: string[] }} Result  notes: ids of the notes whose files change */

export const CHANGE_TTL_MS = 30 * 60 * 1000;
const PREVIEW = 600; // characters of note text shown in a summary

/** The write tools and what each does to the data. */
export const OPERATIONS = {
  quick_add: quickAdd,
  update_task: updateTask,
  complete_task: completeTask,
  add_subtask: addSubtasks,
  add_comment: addTaskComment,
  create_note: createNote,
  append_to_note: appendToNote,
  update_note: updateNote,
  note_to_tasks: noteToTasks,
  add_field: addNewField,
};

/**
 * Runs one operation on `data` (changing it). Throws UserError for bad input.
 * @param {Data} data @param {Op} op @param {Ctx} ctx
 * @returns {Result}
 */
export function runOp(data, op, ctx) {
  const run = OPERATIONS[op.tool];
  if (!run) throw new UserError(`Unknown change “${op.tool}”.`);
  return run(data, op.args ?? {}, ctx);
}

/**
 * What an operation would do, without changing `data`: the summary lines, and the notes it
 * would change (whose files it depends on).
 * @param {Data} data @param {Op} op @param {Ctx} ctx
 */
export function preview(data, op, ctx) {
  return runOp(structuredClone(data), op, ctx);
}

// ---- Values -------------------------------------------------------------------

/** "ClientX", "Ana, Cesar" or "(none)". @param {Data} data @param {any} item @param {import('../src/model.js').Field} field */
function shown(data, item, field) {
  const ids = valuesOf(item, field.id);
  if (!ids.length) return '(none)';
  if (field.type !== 'select') return ids[0];
  return ids.map((id) => field.options.find((o) => o.id === id)?.label ?? '?').join(', ');
}

/**
 * Sets, adds or removes field values on a task or note, by field name and value label.
 * Unknown pick-list labels become new values (said so in the summary), except for Importance.
 * @param {Data} data @param {any} item @param {Record<string, unknown> | undefined} input
 * @param {Ctx} ctx @param {'set' | 'add' | 'remove'} [mode]
 * @returns {string[]} one line per field that changed: "Project: (none) → ClientX (new value)"
 */
function changeValues(data, item, input, ctx, mode = 'set') {
  const lines = [];
  for (const [name, raw] of Object.entries(input ?? {})) {
    const field = fieldByName(data, name);
    const before = shown(data, item, field);
    const created = [];
    const list = raw === null || raw === undefined ? [] : (Array.isArray(raw) ? raw : [raw]).map(String).filter((s) => s.trim());
    if (field.type === 'select') {
      const ids = list.map((label) => {
        const option = optionByLabel(field, label);
        if (option) return option.id;
        if (mode === 'remove') throw new UserError(`“${label}” isn’t a value of ${field.name}.`);
        if (field.id === 'importance') throw new UserError(`Importance is ${field.options.map((o) => o.label).join(', ')}.`);
        const added = /** @type {import('../src/model.js').Option} */ (ensureOption(data, field.id, label.trim().replace(/^[#@]/, '').replace(/_/g, ' ')));
        created.push(added.label);
        return added.id;
      });
      if (mode === 'add' && !field.multiple && ids.length + valuesOf(item, field.id).length > 1) {
        throw new UserError(`${field.name} holds one value: use "fields" to replace it.`);
      }
      const current = valuesOf(item, field.id);
      const next = mode === 'add' ? [...current, ...ids] : mode === 'remove' ? current.filter((id) => !ids.includes(id)) : ids;
      setValue(data, item, field.id, field.multiple ? next : (next.at(-1) ?? null));
    } else {
      if (mode !== 'set') throw new UserError(`${field.name} isn’t a pick-list: use "fields" to set it.`);
      if (field.type === 'date') setValue(data, item, field.id, list.length ? dateFrom(list[0], ctx.today) : null);
      else setValue(data, item, field.id, list.length ? list.join(', ') : null);
    }
    const after = shown(data, item, field);
    if (after !== before) lines.push(`${field.name}: ${before} → ${after}${created.length ? ` (new value${created.length > 1 ? 's' : ''}: ${created.join(', ')})` : ''}`);
  }
  return lines;
}

/** Values from quick-add shortcuts, plus `preset` ids (a note's values for Make task). */
function quickValues(data, parsed, preset = {}) {
  /** @type {Record<string, string | string[]>} */
  const values = { ...preset };
  const created = [];
  for (const [fieldId, labels] of [['project', parsed.projects], ['owner', parsed.owners]]) {
    const field = data.fields.find((f) => f.id === fieldId);
    if (!field || !labels.length) continue;
    const ids = labels.map((label) => {
      const existing = optionByLabel(field, label);
      if (existing) return existing.id;
      const added = /** @type {import('../src/model.js').Option} */ (ensureOption(data, fieldId, label));
      created.push(`${field.name} ${added.label}`);
      return added.id;
    });
    values[fieldId] = field.multiple ? [...new Set([...[preset[fieldId] ?? []].flat(), ...ids])] : ids[ids.length - 1];
  }
  if (parsed.importance && data.fields.find((f) => f.id === 'importance')?.options.some((o) => o.id === parsed.importance)) values.importance = parsed.importance;
  if (parsed.deadline) values.deadline = parsed.deadline;
  return { values, created };
}

function taskById(data, id) {
  const task = getTask(data, id);
  if (!task) throw new UserError(`No task with id ${id}. Use list_tasks to find it.`);
  return task;
}

function noteById(data, id) {
  const note = getNote(data, id);
  if (!note || note.draft) throw new UserError(`No note with id ${id}. Use search_notes to find it.`);
  return note;
}

const quote = (text) => `“${text}”`;
const withValues = (data, item) => (valuesText(data, item) ? ` — ${valuesText(data, item)}` : '');

// ---- Tasks ----------------------------------------------------------------------

/** @param {Data} data @param {{ text: string, description?: string }} args @param {Ctx} ctx */
function quickAdd(data, { text, description = '' }, ctx) {
  const lines = splitPastedLines(String(text ?? ''));
  if (!lines.length) throw new UserError('Nothing to add: give one task per line.');
  const summary = [];
  // Added last line first: new tasks go on top, so the list shows them in the order given.
  const made = [];
  for (const line of [...lines].reverse()) {
    const parsed = parseQuickAdd(line, ctx.today);
    if (!parsed.title) throw new UserError(`“${line}” has no title, only shortcuts.`);
    const { values, created } = quickValues(data, parsed);
    const task = addTask(data, { title: parsed.title, description, values });
    made.unshift({ task, created });
  }
  for (const { task, created } of made) {
    summary.push(`New task: ${quote(task.title)}${withValues(data, task)}${created.length ? ` (new value${created.length > 1 ? 's' : ''}: ${created.join(', ')})` : ''}`);
  }
  if (description) summary.push(`  Description: ${clip(description, 200)}`);
  return { summary, notes: [] };
}

/**
 * @param {Data} data
 * @param {{ id: string, title?: string, description?: string, fields?: Record<string, unknown>, add?: Record<string, unknown>, remove?: Record<string, unknown> }} args
 * @param {Ctx} ctx
 */
function updateTask(data, args, ctx) {
  const task = taskById(data, args.id);
  const name = quote(task.title);
  const lines = [];
  if (typeof args.title === 'string' && args.title.trim() && args.title.trim() !== task.title) {
    lines.push(`Title: ${quote(task.title)} → ${quote(args.title.trim())}`);
    task.title = args.title.trim();
  }
  if (typeof args.description === 'string' && args.description !== task.description) {
    lines.push(`Description: ${task.description ? quote(clip(task.description, 200)) : '(none)'} → ${args.description ? quote(clip(args.description, 200)) : '(none)'}`);
    task.description = args.description;
  }
  lines.push(...changeValues(data, task, args.fields, ctx, 'set'), ...changeValues(data, task, args.add, ctx, 'add'), ...changeValues(data, task, args.remove, ctx, 'remove'));
  if (!lines.length) throw new UserError(`Nothing would change in task ${name}.`);
  return { summary: [`Task ${name}:`, ...lines.map((l) => `  ${l}`)], notes: [] };
}

/** @param {Data} data @param {{ ids: string[], done?: boolean }} args */
function completeTask(data, { ids, done = true }) {
  if (!Array.isArray(ids) || !ids.length) throw new UserError('Give the ids of the tasks.');
  const summary = [];
  for (const id of ids) {
    const task = taskById(data, id);
    if (task.done === done) continue;
    setDone(task, done);
    summary.push(`${done ? 'Mark done' : 'Reopen'}: ${quote(task.title)}`);
  }
  if (!summary.length) throw new UserError(`Those tasks are already ${done ? 'done' : 'open'}.`);
  return { summary, notes: [] };
}

/** @param {Data} data @param {{ id: string, titles: string[] }} args */
function addSubtasks(data, { id, titles }) {
  const task = taskById(data, id);
  const clean = (Array.isArray(titles) ? titles : [titles]).map((t) => String(t ?? '').trim()).filter(Boolean);
  if (!clean.length) throw new UserError('Give the subtasks’ titles.');
  for (const title of clean) addSubtask(task, title);
  return { summary: [`Task ${quote(task.title)}:`, ...clean.map((t) => `  New subtask: ${quote(t)}`)], notes: [] };
}

/** @param {Data} data @param {{ id: string, text: string }} args */
function addTaskComment(data, { id, text }) {
  const task = taskById(data, id);
  if (!String(text ?? '').trim()) throw new UserError('The comment is empty.');
  addComment(task, String(text));
  return { summary: [`Task ${quote(task.title)}: new comment ${quote(clip(String(text).trim(), 300))}`], notes: [] };
}

// ---- Notes ----------------------------------------------------------------------

/** @param {Data} data @param {{ title: string, markdown?: string, fields?: Record<string, unknown>, pinned?: boolean }} args @param {Ctx} ctx */
function createNote(data, { title, markdown = '', fields, pinned }, ctx) {
  const clean = String(title ?? '').trim();
  if (!clean) throw new UserError('A note needs a title.');
  const note = addNote(data, { title: clean });
  note.body = String(markdown);
  note.created = note.updated = ctx.now;
  if (pinned) note.pinned = true;
  const values = changeValues(data, note, fields, ctx);
  const created = values.filter((l) => l.includes('(new value')).map((l) => `  ${l}`);
  return {
    summary: [`New note: ${quote(clean)}${withValues(data, note)}${pinned ? ' (pinned)' : ''}`, ...created, ...bodyPreview(note.body)],
    notes: [note.id],
  };
}

/** @param {string} text */
function bodyPreview(text) {
  if (!text.trim()) return ['  (no text)'];
  const lines = text.split('\n').length;
  return [`  Text (${lines} line${lines === 1 ? '' : 's'}):`, ...clip(text.trim(), PREVIEW).split('\n').map((l) => `  | ${l}`)];
}

/** @param {Data} data @param {{ id: string, markdown: string }} args @param {Ctx} ctx */
function appendToNote(data, { id, markdown }, ctx) {
  const note = noteById(data, id);
  const added = String(markdown ?? '').trim();
  if (!added) throw new UserError('Nothing to add.');
  const body = note.body.replace(/\s+$/, '');
  note.body = body ? `${body}\n\n${added}\n` : `${added}\n`;
  note.updated = ctx.now;
  return { summary: [`Note ${quote(note.title)}: add at the end`, ...bodyPreview(added)], notes: [note.id] };
}

/**
 * @param {Data} data
 * @param {{ id: string, find?: string, replace?: string, title?: string, fields?: Record<string, unknown>,
 *   add?: Record<string, unknown>, remove?: Record<string, unknown>, pinned?: boolean }} args
 * @param {Ctx} ctx
 */
function updateNote(data, args, ctx) {
  const note = noteById(data, args.id);
  const name = quote(note.title);
  const lines = [];
  if (args.find !== undefined) {
    if (typeof args.replace !== 'string') throw new UserError('"find" needs "replace" (use "" to delete the passage).');
    const find = String(args.find);
    if (!find) throw new UserError('"find" is empty.');
    const count = note.body.split(find).length - 1;
    if (count !== 1) {
      throw new UserError(
        count ? `The passage appears ${count} times in the note: include more of the text around it so it appears once.` : 'The passage isn’t in the note (it must match exactly, as returned by get_notes).',
      );
    }
    note.body = note.body.replace(find, () => /** @type {string} */ (args.replace));
    lines.push('Replace:', ...clip(find, PREVIEW).split('\n').map((l) => `  - ${l}`), 'With:', ...(args.replace ? clip(args.replace, PREVIEW).split('\n').map((l) => `  + ${l}`) : ['  (nothing: the passage is removed)']));
  }
  if (typeof args.title === 'string' && args.title.trim() && args.title.trim() !== note.title) {
    lines.push(`Title: ${quote(note.title)} → ${quote(args.title.trim())} (the file is renamed)`);
    note.title = args.title.trim();
  }
  if (typeof args.pinned === 'boolean' && args.pinned !== note.pinned) {
    lines.push(args.pinned ? 'Pin it' : 'Unpin it');
    note.pinned = args.pinned;
  }
  lines.push(...changeValues(data, note, args.fields, ctx, 'set'), ...changeValues(data, note, args.add, ctx, 'add'), ...changeValues(data, note, args.remove, ctx, 'remove'));
  if (!lines.length) throw new UserError(`Nothing would change in note ${name}.`);
  note.updated = ctx.now;
  return { summary: [`Note ${name}:`, ...lines.map((l) => `  ${l}`)], notes: [note.id] };
}

/** Unchecked checklist items of a body: "- [ ] Call Ana" → "Call Ana". @param {string} body */
export function checklistItems(body) {
  return [...body.matchAll(/^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
}

/** @param {Data} data @param {{ id: string, items?: string[] }} args @param {Ctx} ctx */
function noteToTasks(data, { id, items }, ctx) {
  const note = noteById(data, id);
  const all = checklistItems(note.body);
  if (!all.length) throw new UserError(`Note ${quote(note.title)} has no unchecked checklist items.`);
  let chosen = all;
  if (Array.isArray(items) && items.length) {
    chosen = items.map((wanted) => {
      const found = all.find((line) => normalize(line) === normalize(wanted)) ?? all.find((line) => normalize(line).includes(normalize(wanted)));
      if (!found) throw new UserError(`No checklist item ${quote(wanted)} in the note. Items: ${all.map(quote).join(', ')}.`);
      return found;
    });
  }
  /** @type {Record<string, string | string[]>} */
  const preset = {};
  for (const field of data.fields) if (field.type === 'select' && note.values[field.id]) preset[field.id] = note.values[field.id];
  const made = [];
  for (const line of [...chosen].reverse()) {
    const parsed = parseQuickAdd(line, ctx.today);
    const { values } = quickValues(data, parsed, preset);
    made.unshift(addTask(data, { title: parsed.title || line, description: `From note “${note.title || 'Untitled'}”`, values }));
  }
  return { summary: [`From note ${quote(note.title)}:`, ...made.map((t) => `  New task: ${quote(t.title)}${withValues(data, t)}`)], notes: [] };
}

// ---- Fields ---------------------------------------------------------------------

const TYPES = { 'pick-list': 'select', select: 'select', date: 'date', text: 'text' };

/** @param {Data} data @param {{ name: string, type: string, multiple?: boolean, values?: string[] }} args */
function addNewField(data, { name, type, multiple = false, values = [] }) {
  const clean = String(name ?? '').trim();
  if (!clean) throw new UserError('The field needs a name.');
  if (data.fields.some((f) => normalize(f.name) === normalize(clean))) throw new UserError(`There is already a field “${clean}”.`);
  const kind = TYPES[String(type ?? '').toLowerCase()];
  if (!kind) throw new UserError('type is pick-list, date or text.');
  if (kind !== 'select' && (multiple || values.length)) throw new UserError('Only a pick-list can have values or allow several.');
  const field = addField(data, clean, /** @type {any} */ (kind), { multiple });
  for (const label of values) ensureOption(data, field.id, String(label));
  const what = kind === 'select' ? `pick-list${field.multiple ? ', several values allowed' : ''}` : kind;
  return {
    summary: [`New field: ${quote(field.name)} (${what})${field.options.length ? ` with values ${field.options.map((o) => o.label).join(', ')}` : ''}`],
    notes: [],
  };
}

// ---- Pending changes --------------------------------------------------------------

/**
 * Changes prepared and waiting for the user's confirmation, kept in memory.
 * @typedef {{ id: string, op: Op, summary: string[], deps: Record<string, number | null>, createdAt: number }} Change
 *   deps: modified time of each file the change was prepared against (path → time, null: no file).
 */
export function createPending(now = () => Date.now()) {
  /** @type {Map<string, Change>} */
  const changes = new Map();
  const sweep = () => {
    for (const [id, change] of changes) if (now() - change.createdAt > CHANGE_TTL_MS) changes.delete(id);
  };
  return {
    /** @param {Op} op @param {string[]} summary @param {Change['deps']} deps */
    add(op, summary, deps) {
      sweep();
      const id = `chg_${uid().replace(/-/g, '').slice(0, 10)}`;
      changes.set(id, { id, op, summary, deps, createdAt: now() });
      return id;
    },
    /** The changes with these ids, and the ids that are unknown or expired. @param {string[]} ids */
    take(ids) {
      sweep();
      const found = ids.map((id) => changes.get(id)).filter((c) => c !== undefined);
      const missing = ids.filter((id) => !changes.has(id));
      return { found: /** @type {Change[]} */ (found), missing };
    },
    /** @param {string} id */
    remove(id) {
      changes.delete(id);
    },
  };
}
