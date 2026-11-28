import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addTask, cleanShortcut, createDefaultData, isEmojiShortcut, ensureOption, normalizeData, setFieldMultiple, setOptionShortcut, shortcutsOf,
  toggleValue, valuesOf,
} from '../src/model.js';

test('no shortcuts by default', () => {
  assert.deepEqual(shortcutsOf(createDefaultData()), []);
  assert.deepEqual(shortcutsOf(normalizeData({ version: 1, fields: [] })), []);
});

test('cleanShortcut accepts emojis and short text, trims, and limits length', () => {
  for (const ok of ['🚩', '❤️', '👩‍💻', '🇦🇷', 'P1', 'Urgent', 'Hoy 🔥', '👩‍💻'.repeat(12)]) assert.ok(cleanShortcut(ok), ok);
  for (const bad of ['', '   ', null, 5, 'Way too long text', '🚩'.repeat(13)]) assert.equal(cleanShortcut(bad), null, String(bad));
  assert.equal(cleanShortcut('  Do   now '), 'Do now');
});

test('isEmojiShortcut tells emoji from text', () => {
  for (const emoji of ['🚩', '❤️', '👩‍💻', '🇦🇷']) assert.ok(isEmojiShortcut(emoji), emoji);
  for (const text of ['P1', 'Urgent', 'Hoy 🔥']) assert.ok(!isEmojiShortcut(text), text);
});

test('setOptionShortcut adds, changes and clears', () => {
  const data = createDefaultData();
  const work = ensureOption(data, 'project', 'Work');
  setOptionShortcut(data, 'project', work.id, '⭐');
  assert.equal(work.shortcut, '⭐');
  setOptionShortcut(data, 'project', work.id, 'P1');
  assert.equal(work.shortcut, 'P1');
  setOptionShortcut(data, 'project', work.id, 'way too long for a shortcut');
  assert.equal(work.shortcut, undefined);
});

test('shortcuts list follows field order; files keep only valid shortcuts', () => {
  const data = createDefaultData();
  const work = ensureOption(data, 'project', 'Work');
  setOptionShortcut(data, 'project', work.id, '📌');
  setOptionShortcut(data, 'importance', 'high', '🚩');
  assert.deepEqual(shortcutsOf(data).map(({ option }) => option.shortcut), ['📌', '🚩']);
  const loaded = normalizeData({ fields: [{ id: 'x', type: 'select', options: [{ id: 'a', shortcut: 42 }, { id: 'b', shortcut: '🔥' }, { id: 'c', shortcut: 'P1' }] }] });
  assert.deepEqual(loaded.fields[0].options.map((o) => o.shortcut), [undefined, '🔥', 'P1']);
});

test('a shortcut toggles its value: replaces on single fields, adds on multiple', () => {
  const data = createDefaultData();
  const task = addTask(data, { title: 'x', values: { importance: 'low' } });
  toggleValue(data, task, 'importance', 'high', true);
  assert.equal(task.values.importance, 'high');
  toggleValue(data, task, 'importance', 'high', false);
  assert.equal(task.values.importance, undefined);
  setFieldMultiple(data, 'project', true);
  const [a, b] = ['A', 'B'].map((p) => ensureOption(data, 'project', p));
  toggleValue(data, task, 'project', a.id, true);
  toggleValue(data, task, 'project', b.id, true);
  assert.deepEqual(valuesOf(task, 'project'), [a.id, b.id]);
});
