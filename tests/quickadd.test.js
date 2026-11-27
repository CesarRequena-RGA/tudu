import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from '../src/quickadd.js';

const today = '2026-11-27';

test('plain text is just a title', () => {
  assert.deepEqual(parseQuickAdd('  Buy   milk ', today), { title: 'Buy milk' });
});

test('extracts project, owner, importance and deadline', () => {
  assert.deepEqual(parseQuickAdd('Call Ana #Client_X @Cesar !high ^tomorrow', today), {
    title: 'Call Ana',
    project: 'Client X',
    owner: 'Cesar',
    importance: 'high',
    deadline: '2026-11-28',
  });
});

test('numeric importance and tokens anywhere in the text', () => {
  assert.deepEqual(parseQuickAdd('!1 Ship it ^2026-12-01', today), { title: 'Ship it', importance: 'high', deadline: '2026-12-01' });
});

test('unrecognized ! and ^ words stay in the title', () => {
  assert.deepEqual(parseQuickAdd('Celebrate !yay ^someday', today), { title: 'Celebrate !yay ^someday' });
  assert.deepEqual(parseQuickAdd('Done!', today), { title: 'Done!' });
});
