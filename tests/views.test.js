import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addView, createDefaultData, defaultViewConfig, sameViewConfig, updateView } from '../src/model.js';

const base = defaultViewConfig();

test('sameViewConfig ignores search, completed, empty filters and filter order', () => {
  assert.ok(sameViewConfig(base, { ...base, search: 'x', showCompleted: true }));
  assert.ok(sameViewConfig(base, { ...base, filters: { project: [] }, exclude: ['project'] }));
  assert.ok(sameViewConfig({ ...base, filters: { project: ['a', 'b'], owner: ['c'] } }, { ...base, filters: { owner: ['c'], project: ['b', 'a'] } }));
});

test('sameViewConfig notices layout, grouping, filters and exclude mode', () => {
  assert.ok(!sameViewConfig(base, { ...base, layout: 'board' }));
  assert.ok(!sameViewConfig(base, { ...base, groupBy: 'project' }));
  assert.ok(!sameViewConfig(base, { ...base, filters: { project: ['a'] } }));
  const filtered = { ...base, filters: { project: ['a'] } };
  assert.ok(!sameViewConfig(filtered, { ...filtered, exclude: ['project'] }));
});

test('updateView replaces settings without search or completed', () => {
  const data = createDefaultData();
  const view = addView(data, 'Mine', base);
  updateView(data, view.id, { ...base, groupBy: 'owner', search: 'x', showCompleted: true });
  assert.equal(view.config.groupBy, 'owner');
  assert.equal(view.config.search, '');
  assert.equal(view.config.showCompleted, false);
});
