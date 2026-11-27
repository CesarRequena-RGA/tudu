import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTask, createDefaultData, defaultViewConfig, ensureOption, setDone } from '../src/model.js';
import { NONE, buildGroups, valueForGroup } from '../src/query.js';

const today = '2026-11-27';

// Tasks are added oldest first; new tasks go on top, so the list shows them newest first.
function fixture() {
  const data = createDefaultData();
  const work = ensureOption(data, 'project', 'Work');
  const home = ensureOption(data, 'project', 'Home');
  const ana = ensureOption(data, 'owner', 'Ana');
  const tasks = {
    old: addTask(data, { title: 'Old thing', values: { project: work.id } }),
    plan: addTask(data, { title: 'Plan trip', values: { deadline: '2026-12-20' } }),
    milk: addTask(data, { title: 'Buy milk', description: 'oat milk', values: { project: home.id, importance: 'high', deadline: today } }),
    report: addTask(data, { title: 'Write report', values: { project: work.id, owner: ana.id, importance: 'low', deadline: '2026-11-26' } }),
  };
  setDone(tasks.old, true);
  return { data, work, home, ana, tasks };
}

const titles = (groups) => groups.flatMap((g) => g.tasks.map((t) => t.title));
const view = (overrides) => ({ ...defaultViewConfig(), ...overrides });

test('new tasks come first; completed tasks are hidden unless requested', () => {
  const { data } = fixture();
  assert.deepEqual(titles(buildGroups(data, view(), today)), ['Write report', 'Buy milk', 'Plan trip']);
  assert.equal(titles(buildGroups(data, view({ showCompleted: true }), today)).at(-1), 'Old thing', 'completed go last');
});

test('filters OR within a field and AND across fields', () => {
  const { data, work, home, ana } = fixture();
  assert.deepEqual(titles(buildGroups(data, view({ filters: { project: [work.id, home.id] } }), today)), ['Write report', 'Buy milk']);
  assert.deepEqual(titles(buildGroups(data, view({ filters: { project: [work.id, home.id], owner: [ana.id] } }), today)), ['Write report']);
  assert.deepEqual(titles(buildGroups(data, view({ filters: { project: [NONE] } }), today)), ['Plan trip']);
  assert.deepEqual(titles(buildGroups(data, view({ filters: { deadline: ['overdue', 'today'] } }), today)), ['Write report', 'Buy milk']);
});

test('exclude filters hide matching tasks', () => {
  const { data, work, ana } = fixture();
  assert.deepEqual(titles(buildGroups(data, view({ filters: { project: [work.id] }, exclude: ['project'] }), today)), ['Buy milk', 'Plan trip']);
  assert.deepEqual(titles(buildGroups(data, view({ filters: { project: [NONE] }, exclude: ['project'] }), today)), ['Write report', 'Buy milk']);
  // Exclude one field, include another.
  assert.deepEqual(
    titles(buildGroups(data, view({ filters: { owner: [ana.id], deadline: ['today', 'overdue'] }, exclude: ['owner'] }), today)),
    ['Buy milk'],
  );
});

test('search matches description and option labels', () => {
  const { data } = fixture();
  assert.deepEqual(titles(buildGroups(data, view({ search: 'OAT' }), today)), ['Buy milk']);
  assert.deepEqual(titles(buildGroups(data, view({ search: 'ana' }), today)), ['Write report']);
});

test('grouping by a pick-list keeps option order and a "No value" group', () => {
  const { data } = fixture();
  const groups = buildGroups(data, view({ groupBy: 'project' }), today);
  assert.deepEqual(groups.map((g) => g.label), ['Work', 'Home', 'No project']);
  const board = buildGroups(data, view({ groupBy: 'owner' }), today, { keepEmpty: true });
  assert.deepEqual(board.map((g) => [g.label, g.tasks.length]), [['Ana', 1], ['No owner', 2]]);
});

test('grouping by deadline uses buckets', () => {
  const { data } = fixture();
  const groups = buildGroups(data, view({ groupBy: 'deadline' }), today);
  assert.deepEqual(groups.map((g) => g.key), ['overdue', 'today', 'later']);
});

test('valueForGroup maps a drop target to a field value', () => {
  const { data, work } = fixture();
  assert.deepEqual(valueForGroup(data, 'project', work.id, today), { fieldId: 'project', value: work.id });
  assert.deepEqual(valueForGroup(data, 'project', NONE, today), { fieldId: 'project', value: null });
  assert.deepEqual(valueForGroup(data, 'deadline', 'tomorrow', today), { fieldId: 'deadline', value: '2026-11-28' });
  assert.equal(valueForGroup(data, 'deadline', 'overdue', today), undefined);
  assert.equal(valueForGroup(data, 'none', 'all', today), undefined);
});
