// Turns data + a view configuration into the groups of tasks the UI shows.
// Pure functions only: easy to test, no DOM.

import { BUCKETS, addDays, bucketOf } from './dates.js';
import { defaultViewConfig, getField, valuesOf } from './model.js';

/** @typedef {import('./model.js').Data} Data */
/** @typedef {import('./model.js').Task} Task */
/** @typedef {import('./model.js').ViewConfig} ViewConfig */
/** @typedef {{ key: string, label: string, color?: string, tasks: Task[] }} Group */

/** Marker for "this field has no value" in filters and group keys. */
export const NONE = '__none__';

/** Views that always exist in the sidebar. */
export const BUILTIN_VIEWS = [
  { id: 'all', name: 'All tasks', icon: 'inbox', config: defaultViewConfig() },
  { id: 'today', name: 'Today', icon: 'today', config: { ...defaultViewConfig(), filters: { deadline: ['overdue', 'today'] } } },
  {
    id: 'next7',
    name: 'Next 7 days',
    icon: 'week',
    config: { ...defaultViewConfig(), groupBy: 'deadline', sortBy: 'deadline', filters: { deadline: ['today', 'tomorrow', 'week'] } },
  },
  { id: 'overdue', name: 'Overdue', icon: 'alert', config: { ...defaultViewConfig(), sortBy: 'deadline', filters: { deadline: ['overdue'] } } },
];

export const SORTS = [
  { key: 'manual', label: 'Manual' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'importance', label: 'Importance' },
  { key: 'title', label: 'Title' },
  { key: 'created', label: 'Newest first' },
];

/** Fields a view can group by: pick-lists and dates. @param {Data} data */
export function groupableFields(data) {
  return data.fields.filter((f) => f.type === 'select' || f.type === 'date');
}

/**
 * @param {Task} task @param {string} search
 * @param {Data} data
 */
function matchesSearch(task, search, data) {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const textValues = data.fields.filter((f) => f.type === 'text').map((f) => String(task.values[f.id] ?? ''));
  const optionLabels = data.fields
    .filter((f) => f.type === 'select')
    .flatMap((f) => valuesOf(task, f.id).map((id) => f.options.find((o) => o.id === id)?.label ?? ''));
  return [task.title, task.description, ...task.subtasks.map((s) => s.title), ...textValues, ...optionLabels].some((text) =>
    text.toLowerCase().includes(q),
  );
}

/**
 * True if the task passes every active filter. Within one field the selected values are OR-ed
 * (a task with several values matches if any of them is selected); across fields they are AND-ed.
 * @param {Task} task @param {ViewConfig} config @param {Data} data @param {string} today
 */
export function matchesView(task, config, data, today) {
  if (task.done && !config.showCompleted) return false;
  for (const [fieldId, selected] of Object.entries(config.filters ?? {})) {
    if (!selected?.length) continue;
    const field = getField(data, fieldId);
    if (!field) continue;
    if (!groupKeysOf(task, field, today).some((key) => selected.includes(key))) return false;
  }
  return matchesSearch(task, config.search ?? '', data);
}

/**
 * The group keys a task belongs to for a field: a date bucket, its option ids, or NONE.
 * A task with several values belongs to several groups.
 * @param {Task} task @param {import('./model.js').Field} field @param {string} today
 * @returns {string[]}
 */
export function groupKeysOf(task, field, today) {
  if (field.type === 'date') return [bucketOf(/** @type {string} */ (task.values[field.id]), today)];
  const values = valuesOf(task, field.id);
  return values.length ? values : [NONE];
}

/**
 * @param {Task[]} tasks @param {string} sortBy @param {Data} data
 * @returns {Task[]}
 */
export function sortTasks(tasks, sortBy, data) {
  const byOrder = (a, b) => a.order - b.order;
  const importance = getField(data, 'importance');
  const rank = (task) => {
    const index = importance?.options.findIndex((o) => o.id === task.values.importance) ?? -1;
    return index < 0 ? Infinity : index;
  };
  const comparators = {
    manual: byOrder,
    deadline: (a, b) => {
      const da = a.values.deadline ?? '￿';
      const db = b.values.deadline ?? '￿';
      return da < db ? -1 : da > db ? 1 : byOrder(a, b);
    },
    importance: (a, b) => rank(a) - rank(b) || byOrder(a, b),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || byOrder(a, b),
    created: (a, b) => b.createdAt.localeCompare(a.createdAt) || byOrder(a, b),
  };
  const compare = comparators[sortBy] ?? byOrder;
  // Open tasks first, completed ones at the bottom.
  return [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || compare(a, b));
}

/**
 * Empty groups for a field, in display order.
 * @param {Data} data @param {string} groupBy
 * @returns {Group[]}
 */
export function groupSkeleton(data, groupBy) {
  const field = groupBy === 'none' ? null : getField(data, groupBy);
  if (!field) return [{ key: 'all', label: '', tasks: [] }];
  if (field.type === 'date') return BUCKETS.map((b) => ({ key: b.key, label: b.label, tasks: [] }));
  return [
    ...field.options.map((o) => ({ key: o.id, label: o.label, color: o.color, tasks: [] })),
    { key: NONE, label: `No ${field.name.toLowerCase()}`, tasks: [] },
  ];
}

/**
 * The main query: filter, group and sort.
 * @param {Data} data @param {ViewConfig} config @param {string} today
 * @param {{ keepEmpty?: boolean }} [options] keepEmpty is used by the board so every column shows.
 * @returns {Group[]}
 */
export function buildGroups(data, config, today, { keepEmpty = false } = {}) {
  const groups = groupSkeleton(data, config.groupBy);
  const field = getField(data, config.groupBy);
  const visible = data.tasks.filter((t) => matchesView(t, config, data, today));
  for (const task of visible) {
    const keys = field ? groupKeysOf(task, field, today) : ['all'];
    for (const key of keys) (groups.find((g) => g.key === key) ?? groups[groups.length - 1]).tasks.push(task);
  }
  for (const group of groups) group.tasks = sortTasks(group.tasks, config.sortBy, data);
  return keepEmpty ? groups : groups.filter((g) => g.tasks.length > 0);
}

/**
 * What value a task should get when it is dropped into a group.
 * Returns undefined when the drop can't be expressed as a value (e.g. "Overdue").
 * @param {Data} data @param {string} groupBy @param {string} groupKey @param {string} today
 * @returns {{ fieldId: string, value: string | null } | undefined}
 */
export function valueForGroup(data, groupBy, groupKey, today) {
  const field = getField(data, groupBy);
  if (!field) return undefined;
  if (field.type === 'select') return { fieldId: field.id, value: groupKey === NONE ? null : groupKey };
  const dates = { today, tomorrow: addDays(today, 1), week: addDays(today, 7), later: addDays(today, 14), none: null };
  return groupKey in dates ? { fieldId: field.id, value: dates[groupKey] } : undefined;
}

/** Number of open tasks a view shows (each task once, even if it's in several groups).
 * @param {Data} data @param {ViewConfig} config @param {string} today */
export function countTasks(data, config, today) {
  const open = { ...config, showCompleted: false, search: '' };
  return data.tasks.filter((t) => matchesView(t, open, data, today)).length;
}

/** Number of filter values currently selected. @param {ViewConfig} config */
export function activeFilterCount(config) {
  return Object.values(config.filters ?? {}).reduce((n, values) => n + (values?.length ?? 0), 0);
}
