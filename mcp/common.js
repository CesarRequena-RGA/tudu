// Shared by the MCP server's read tools and changes: fields by name, values by label, and how
// tasks and notes are shown to the assistant. Pure functions, no file access.

import { BUCKETS, bucketOf, isISODate, parseDateWord } from '../src/dates.js';
import { getField, valuesOf } from '../src/model.js';
import { parseImportance } from '../src/quickadd.js';
import { normalize } from '../src/search.js';

/** @typedef {import('../src/model.js').Data} Data */
/** @typedef {import('../src/model.js').Field} Field */

/** An error the assistant should see as the tool's answer (bad input, not found…). */
export class UserError extends Error {}

/** @param {Data} data @param {string} name a field's name (any case or accents) or id */
export function fieldByName(data, name) {
  const wanted = normalize(String(name ?? '').trim());
  const field = data.fields.find((f) => normalize(f.name) === wanted) ?? data.fields.find((f) => f.id === name);
  if (!field) throw new UserError(`There is no field “${name}”. Fields: ${data.fields.map((f) => f.name).join(', ')}.`);
  return field;
}

/** The option of a pick-list with this label (or importance word: high, !1…), or undefined. @param {Field} field @param {string} label */
export function optionByLabel(field, label) {
  const wanted = normalize(String(label).trim().replace(/^[#@!]/, '').replace(/_/g, ' '));
  const option = field.options.find((o) => normalize(o.label) === wanted);
  if (option || field.id !== 'importance') return option;
  const id = parseImportance(wanted);
  return field.options.find((o) => o.id === id);
}

/** A date from a word (today, friday, 2026-12-24); throws if it isn't one. @param {string} word @param {string} today */
export function dateFrom(word, today) {
  const date = parseDateWord(String(word).trim().replace(/^\^/, ''), today);
  if (!date) throw new UserError(`“${word}” isn’t a date. Use YYYY-MM-DD, today, tomorrow or a weekday.`);
  return date;
}

/**
 * An item's values by field name: { Project: "ClientX", Owner: ["Ana", "Cesar"], Deadline: "2026-12-08" }.
 * Empty fields are left out.
 * @param {Data} data @param {{ values: Record<string, string | string[]> }} item
 */
export function valuesOut(data, item) {
  /** @type {Record<string, string | string[]>} */
  const out = {};
  for (const field of data.fields) {
    const ids = valuesOf(item, field.id);
    if (!ids.length) continue;
    if (field.type !== 'select') out[field.name] = ids[0];
    else {
      const labels = ids.map((id) => field.options.find((o) => o.id === id)?.label).filter((l) => l !== undefined);
      if (labels.length) out[field.name] = field.multiple ? /** @type {string[]} */ (labels) : /** @type {string} */ (labels[0]);
    }
  }
  return out;
}

/** "Project: ClientX, Deadline: 2026-12-08", or "" when nothing is set. @param {Data} data @param {any} item */
export function valuesText(data, item) {
  return Object.entries(valuesOut(data, item))
    .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(', ') : value}`)
    .join(', ');
}

/**
 * A filter on field values, as given to list_tasks / search_notes: { "Project": ["ClientX", "Home"],
 * "Deadline": ["overdue", "today"] }. Values within a field are OR-ed, fields are AND-ed.
 * Pick-lists match labels; dates match a bucket (overdue, today, tomorrow, week, later, none) or a
 * date; text fields match a part of the text.
 * @param {Data} data @param {Record<string, string | string[]> | undefined} filters @param {string} today
 * @returns {(item: any) => boolean}
 */
export function fieldFilter(data, filters, today) {
  const checks = Object.entries(filters ?? {}).map(([name, raw]) => {
    const field = fieldByName(data, name);
    const wanted = (Array.isArray(raw) ? raw : [raw]).map(String);
    if (field.type === 'select') {
      const ids = wanted.map((label) => {
        const option = optionByLabel(field, label);
        if (!option) throw new UserError(`“${label}” isn’t a value of ${field.name}. Values: ${field.options.map((o) => o.label).join(', ') || 'none yet'}.`);
        return option.id;
      });
      return (item) => valuesOf(item, field.id).some((id) => ids.includes(id));
    }
    if (field.type === 'date') {
      const buckets = BUCKETS.map((b) => b.key);
      const keys = wanted.map((w) => w.toLowerCase().replace(/^\^/, ''));
      return (item) => {
        const date = /** @type {string | undefined} */ (item.values[field.id]);
        return keys.some((key) => (buckets.includes(key) ? bucketOf(date, today) === key : date === dateFrom(key, today)));
      };
    }
    const parts = wanted.map(normalize);
    return (item) => parts.some((p) => normalize(String(item.values[field.id] ?? '')).includes(p));
  });
  return (item) => checks.every((check) => check(item));
}

/** Items with none of these fields set. @param {Data} data @param {string[] | undefined} names */
export function missingFilter(data, names) {
  const fields = (names ?? []).map((name) => fieldByName(data, name));
  return (item) => fields.every((field) => valuesOf(item, field.id).length === 0);
}

/** A task as listed: short by default; with `detail`, description, subtasks and comments too. @param {Data} data @param {import('../src/model.js').Task} task @param {boolean} detail */
export function taskOut(data, task, detail) {
  /** @type {Record<string, unknown>} */
  const out = { id: task.id, title: task.title, fields: valuesOut(data, task) };
  if (task.done) out.completed = task.completedAt ?? true;
  if (detail) {
    out.description = task.description;
    out.subtasks = task.subtasks.map((s) => ({ id: s.id, title: s.title, done: s.done }));
    out.comments = task.comments.map((c) => ({ date: c.createdAt, text: c.text }));
    out.created = task.createdAt;
  } else {
    if (task.subtasks.length) out.subtasks = `${task.subtasks.filter((s) => s.done).length}/${task.subtasks.length} done`;
    if (task.comments.length) out.comments = task.comments.length;
    if (task.description) out.hasDescription = true;
  }
  return out;
}

/** Rough token count of a text (about 4 characters per token). @param {string} text */
export function tokens(text) {
  return Math.ceil(text.length / 4);
}

/** Text cut to `max` characters, with … when cut. @param {string} text @param {number} max */
export function clip(text, max) {
  const clean = String(text ?? '');
  return clean.length <= max ? clean : `${clean.slice(0, max).trimEnd()}…`;
}

export { isISODate };
