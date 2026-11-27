import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from '../src/quickadd.js';

const today = '2026-11-27';

test('plain text is just a title', () => {
  assert.deepEqual(parseQuickAdd('  Buy   milk ', today), { title: 'Buy milk', projects: [], owners: [] });
});

test('extracts project, owner, importance and deadline', () => {
  assert.deepEqual(parseQuickAdd('Call Ana #Client_X @Cesar !high ^tomorrow', today), {
    title: 'Call Ana',
    projects: ['Client X'],
    owners: ['Cesar'],
    importance: 'high',
    deadline: '2026-11-28',
  });
});

test('numeric importance and tokens anywhere in the text', () => {
  assert.deepEqual(parseQuickAdd('!1 Ship it ^2026-12-01', today), { title: 'Ship it', projects: [], owners: [], importance: 'high', deadline: '2026-12-01' });
});

test('unrecognized ! and ^ words stay in the title', () => {
  assert.deepEqual(parseQuickAdd('Celebrate !yay ^someday', today), { title: 'Celebrate !yay ^someday', projects: [], owners: [] });
  assert.deepEqual(parseQuickAdd('Done!', today), { title: 'Done!', projects: [], owners: [] });
});

test('collects several projects and owners', () => {
  const r = parseQuickAdd('Kickoff #Work #Home @Ana @Bo', today);
  assert.deepEqual([r.title, r.projects, r.owners], ['Kickoff', ['Work', 'Home'], ['Ana', 'Bo']]);
});
