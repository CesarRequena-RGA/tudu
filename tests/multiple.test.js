import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addField, addTask, createDefaultData, ensureOption, normalizeData, removeOption, replaceValue,
  setFieldMultiple, setValue, toggleValue, valuesOf,
} from '../src/model.js';
import { buildGroups, countTasks } from '../src/query.js';
import { defaultViewConfig } from '../src/model.js';

const today = '2026-11-27';

function fixture() {
  const data = createDefaultData();
  setFieldMultiple(data, 'project', true);
  const [work, home, gym] = ['Work', 'Home', 'Gym'].map((p) => ensureOption(data, 'project', p));
  const none = addTask(data, { title: 'None' });
  const one = addTask(data, { title: 'One', values: { project: work.id } });
  const both = addTask(data, { title: 'Both', values: { project: [work.id, home.id] } });
  return { data, work, home, gym, both, one, none };
}

test('a multiple field stores a de-duplicated list of valid ids', () => {
  const { data, work, both, one } = fixture();
  assert.equal(valuesOf(both, 'project').length, 2);
  assert.deepEqual(one.values.project, [work.id], 'a single id becomes a list');
  setValue(data, one, 'project', [work.id, work.id, 'missing']);
  assert.deepEqual(one.values.project, [work.id]);
});

test('toggleValue adds and removes, clearing when empty', () => {
  const { data, home, gym, both } = fixture();
  toggleValue(data, both, 'project', gym.id, true);
  assert.equal(valuesOf(both, 'project').length, 3);
  toggleValue(data, both, 'project', home.id, false);
  assert.ok(!valuesOf(both, 'project').includes(home.id));
  for (const id of [...valuesOf(both, 'project')]) toggleValue(data, both, 'project', id, false);
  assert.equal(both.values.project, undefined);
});

test('replaceValue swaps only the dragged value', () => {
  const { data, work, home, gym, both } = fixture();
  replaceValue(data, both, 'project', work.id, gym.id);
  assert.deepEqual(both.values.project, [home.id, gym.id]);
  replaceValue(data, both, 'project', home.id, null);
  assert.equal(both.values.project, undefined, 'dropping on "No project" clears all');
});

test('switching to single keeps the first value, and back again', () => {
  const { data, work, both } = fixture();
  setFieldMultiple(data, 'project', false);
  assert.equal(both.values.project, work.id);
  setFieldMultiple(data, 'project', true);
  assert.deepEqual(both.values.project, [work.id]);
  setFieldMultiple(data, 'importance', true);
  assert.equal(data.fields.find((f) => f.id === 'importance').multiple, undefined, 'importance stays single');
});

test('removing an option removes it from lists', () => {
  const { data, work, home, both } = fixture();
  removeOption(data, 'project', work.id);
  assert.deepEqual(both.values.project, [home.id]);
});

test('filters match any value; grouping puts a task in each of its groups', () => {
  const { data, home, work } = fixture();
  const titles = (config) => buildGroups(data, { ...defaultViewConfig(), ...config }, today).map((g) => [g.label, g.tasks.map((t) => t.title)]);
  assert.deepEqual(titles({ filters: { project: [home.id] } }), [['', ['Both']]]);
  assert.deepEqual(titles({ groupBy: 'project' }), [['Work', ['Both', 'One']], ['Home', ['Both']], ['No project', ['None']]]);
  assert.equal(countTasks(data, { ...defaultViewConfig(), groupBy: 'project', filters: { project: [home.id, work.id] } }, today), 2);
});

test('normalizeData converts values to match each field', () => {
  const data = normalizeData({
    fields: [{ id: 'tags', name: 'Tags', type: 'select', multiple: true, options: [{ id: 'a' }, { id: 'b' }] }, { id: 'importance', type: 'select', multiple: true }],
    tasks: [{ id: 't', values: { tags: 'a', project: ['x', 'y'], junk: [1, 2] } }],
  });
  assert.deepEqual(data.tasks[0].values, { tags: ['a'], project: 'x' });
  assert.equal(data.fields.find((f) => f.id === 'importance').multiple, undefined);
  assert.equal(addField(data, 'Labels', 'select', { multiple: true }).multiple, true);
});
