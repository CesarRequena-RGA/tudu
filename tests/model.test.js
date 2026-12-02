import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addComment, addField, addSubtask, addTask, createDefaultData, ensureOption, moveTask, normalizeData,
  removeComment, removeField, removeOption, removeSubtask, setDone, setValue,
} from '../src/model.js';

test('default data has the four built-in fields', () => {
  const data = createDefaultData();
  assert.deepEqual(data.fields.map((f) => f.id), ['project', 'deadline', 'owner', 'importance']);
});

test('addTask puts new tasks on top and validates values', () => {
  const data = createDefaultData();
  const a = addTask(data, { title: '  First  ' });
  const b = addTask(data, { title: 'Second', values: { importance: 'high', deadline: 'not-a-date', owner: 'missing' } });
  assert.equal(a.title, 'First');
  assert.ok(b.order < a.order, 'newer task sorts first');
  assert.deepEqual(b.values, { importance: 'high' });
});

test('setValue clears with an empty value', () => {
  const data = createDefaultData();
  const task = addTask(data, { title: 'x', values: { deadline: '2026-12-01' } });
  setValue(data, task, 'deadline', '');
  assert.deepEqual(task.values, {});
});

test('setDone records and clears the completion time', () => {
  const task = addTask(createDefaultData(), { title: 'x' });
  setDone(task, true);
  assert.ok(task.done && task.completedAt);
  setDone(task, false);
  assert.equal(task.completedAt, null);
});

test('ensureOption reuses options case-insensitively', () => {
  const data = createDefaultData();
  const a = ensureOption(data, 'project', 'Client X');
  const b = ensureOption(data, 'project', 'client x');
  assert.equal(a, b);
  assert.equal(ensureOption(data, 'deadline', 'nope'), null);
});

test('removing an option or field clears it from tasks', () => {
  const data = createDefaultData();
  const field = addField(data, 'Area', 'select');
  const option = ensureOption(data, field.id, 'Home');
  const project = ensureOption(data, 'project', 'P');
  const task = addTask(data, { title: 'x', values: { [field.id]: option.id, project: project.id } });
  removeOption(data, 'project', project.id);
  assert.equal(task.values.project, undefined);
  assert.ok(removeField(data, field.id));
  assert.deepEqual(task.values, {});
  assert.equal(removeField(data, 'project'), false, 'built-in fields cannot be removed');
});

test('moveTask reorders manually', () => {
  const data = createDefaultData();
  const [c, b, a] = ['c', 'b', 'a'].map((title) => addTask(data, { title })); // list shows a, b, c
  const order = () => [...data.tasks].sort((x, y) => x.order - y.order).map((t) => t.title);
  assert.deepEqual(order(), ['a', 'b', 'c']);
  moveTask(data, c.id, a.id);
  assert.deepEqual(order(), ['c', 'a', 'b']);
  moveTask(data, c.id, null);
  assert.deepEqual(order(), ['a', 'b', 'c']);
  assert.ok(b);
});

test('subtasks can be added and removed', () => {
  const task = addTask(createDefaultData(), { title: 'x' });
  const sub = addSubtask(task, ' step ');
  assert.equal(sub.title, 'step');
  removeSubtask(task, sub.id);
  assert.equal(task.subtasks.length, 0);
});

test('comments can be added and removed, oldest first', () => {
  const task = addTask(createDefaultData(), { title: 'x' });
  assert.deepEqual(task.comments, []);
  const first = addComment(task, ' kickoff moved to Friday ');
  addComment(task, 'deck sent');
  assert.equal(first.text, 'kickoff moved to Friday');
  assert.ok(!Number.isNaN(Date.parse(first.createdAt)));
  assert.deepEqual(task.comments.map((c) => c.text), ['kickoff moved to Friday', 'deck sent']);
  removeComment(task, first.id);
  assert.deepEqual(task.comments.map((c) => c.text), ['deck sent']);
});

test('normalizeData keeps valid comments and gives old tasks an empty list', () => {
  const data = normalizeData({
    tasks: [
      { id: 't1', title: 'Old' },
      { id: 't2', title: 'New', comments: [{ id: 'c1', text: 'hi', createdAt: '2026-12-01T10:00:00.000Z' }, { text: 'no id' }, null] },
    ],
  });
  assert.deepEqual(data.tasks[0].comments, []);
  assert.deepEqual(data.tasks[1].comments, [{ id: 'c1', text: 'hi', createdAt: '2026-12-01T10:00:00.000Z' }]);
});

test('normalizeData survives junk and restores built-in fields', () => {
  assert.equal(normalizeData(null).fields.length, 4);
  const data = normalizeData({
    fields: [{ id: 'mood', name: 'Mood', type: 'select', options: [{ id: 'o1', label: 'Happy' }] }, { id: 'bad', type: 'weird' }],
    tasks: [{ id: 't1', title: 'Hi', values: { mood: 'o1', junk: 5 }, subtasks: [{ id: 's1', title: 'Sub' }, 'nope'] }, 'garbage'],
    views: [{ id: 'v1', name: 'Mine', config: { layout: 'board', sortBy: 'deadline' } }],
  });
  assert.deepEqual(data.fields.map((f) => f.id), ['mood', 'project', 'deadline', 'owner', 'importance']);
  assert.equal(data.tasks.length, 1);
  assert.deepEqual(data.tasks[0].values, { mood: 'o1' });
  assert.equal(data.tasks[0].subtasks.length, 1);
  assert.equal(data.views[0].config.layout, 'board');
  assert.equal(data.views[0].config.sortBy, undefined, 'removed settings are dropped');
  assert.deepEqual(data.views[0].config.exclude, []);
});
