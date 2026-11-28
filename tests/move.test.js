import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTask, createDefaultData, defaultViewConfig, ensureOption, setFieldMultiple, valuesOf } from '../src/model.js';
import { NONE, applyMove, buildGroups } from '../src/query.js';

const today = '2026-11-27';
const view = (o) => ({ ...defaultViewConfig(), ...o });
const titles = (data, config) => buildGroups(data, config, today, { keepEmpty: true }).map((g) => [g.label, g.tasks.map((t) => t.title)]);

function fixture() {
  const data = createDefaultData();
  const work = ensureOption(data, 'project', 'Work');
  const home = ensureOption(data, 'project', 'Home');
  const t = {};
  // Added bottom-up so the list reads a, b, c (Work) and d (Home).
  for (const [title, project] of [['d', home], ['c', work], ['b', work], ['a', work]]) t[title] = addTask(data, { title, values: { project: project.id } });
  return { data, work, home, t };
}

test('reorders within the list', () => {
  const { data, t } = fixture();
  const config = view();
  applyMove(data, config, today, { taskId: t.c.id, fromKey: 'all', toKey: 'all', beforeId: t.a.id });
  assert.deepEqual(titles(data, config), [['', ['c', 'a', 'b', 'd']]]);
  applyMove(data, config, today, { taskId: t.c.id, fromKey: 'all', toKey: 'all', beforeId: null });
  assert.deepEqual(titles(data, config), [['', ['a', 'b', 'd', 'c']]]);
});

test('moving to another group sets its value and position', () => {
  const { data, home, t } = fixture();
  const config = view({ groupBy: 'project' });
  applyMove(data, config, today, { taskId: t.b.id, fromKey: t.b.values.project, toKey: home.id, beforeId: t.d.id });
  assert.deepEqual(titles(data, config), [['Work', ['a', 'c']], ['Home', ['b', 'd']], ['No project', []]]);
  applyMove(data, config, today, { taskId: t.a.id, fromKey: t.a.values.project, toKey: home.id, beforeId: null });
  assert.deepEqual(titles(data, config)[1], ['Home', ['b', 'd', 'a']], 'end of group');
  applyMove(data, config, today, { taskId: t.c.id, fromKey: t.c.values.project, toKey: NONE, beforeId: null });
  assert.deepEqual(titles(data, config).at(-1), ['No project', ['c']], 'into an empty group');
  assert.equal(t.c.values.project, undefined);
});

test('moving to the end of its own group when already last is a no-op', () => {
  const { data, work, t } = fixture();
  const config = view({ groupBy: 'project' });
  assert.ok(applyMove(data, config, today, { taskId: t.c.id, fromKey: work.id, toKey: work.id, beforeId: null }));
  assert.deepEqual(titles(data, config)[0], ['Work', ['a', 'b', 'c']]);
});

test('a drop that cannot set a value is refused', () => {
  const { data, t } = fixture();
  const config = view({ groupBy: 'deadline' });
  assert.equal(applyMove(data, config, today, { taskId: t.a.id, fromKey: 'none', toKey: 'overdue', beforeId: null }), false);
  assert.ok(applyMove(data, config, today, { taskId: t.a.id, fromKey: 'none', toKey: 'tomorrow', beforeId: null }));
  assert.equal(t.a.values.deadline, '2026-11-28');
});

test('multiple values: only the dragged group value is swapped', () => {
  const { data, work, home, t } = fixture();
  setFieldMultiple(data, 'project', true);
  const gym = ensureOption(data, 'project', 'Gym');
  t.a.values.project = [work.id, home.id];
  applyMove(data, view({ groupBy: 'project' }), today, { taskId: t.a.id, fromKey: home.id, toKey: gym.id, beforeId: null });
  assert.deepEqual(valuesOf(t.a, 'project'), [work.id, gym.id]);
});
