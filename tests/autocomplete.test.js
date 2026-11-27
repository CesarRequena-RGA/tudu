import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySuggestion, suggestionsFor, tokenAtCaret } from '../src/autocomplete.js';
import { createDefaultData, ensureOption } from '../src/model.js';

const today = '2026-11-27'; // Friday

function data() {
  const d = createDefaultData();
  for (const p of ['Client X', 'Home', 'Xmas']) ensureOption(d, 'project', p);
  ensureOption(d, 'owner', 'Ana');
  return d;
}

test('tokenAtCaret finds the shortcut being typed', () => {
  assert.deepEqual(tokenAtCaret('Call #Cli', 9), { sigil: '#', query: 'Cli', start: 5, end: 9 });
  assert.deepEqual(tokenAtCaret('#', 1), { sigil: '#', query: '', start: 0, end: 1 });
  assert.equal(tokenAtCaret('Call Ana', 8), null);
  assert.equal(tokenAtCaret('Done!', 5), null, 'sigil must start a word');
  assert.equal(tokenAtCaret('a #b c', 6), null, 'caret is past the token');
});

test('project suggestions rank prefix matches first and offer to create', () => {
  const s = suggestionsFor({ sigil: '#', query: 'x', start: 0, end: 2 }, data(), today);
  assert.deepEqual(s.map((x) => x.label), ['Xmas', 'Client X', 'Create “x”']);
  assert.equal(s[1].insert, 'Client_X');
});

test('no "create" suggestion for an exact match or empty query', () => {
  const d = data();
  assert.ok(!suggestionsFor({ sigil: '@', query: 'ana', start: 0, end: 4 }, d, today).some((s) => s.create));
  assert.deepEqual(suggestionsFor({ sigil: '@', query: '', start: 0, end: 1 }, d, today).map((s) => s.label), ['Ana']);
});

test('importance and deadline suggestions', () => {
  assert.deepEqual(suggestionsFor({ sigil: '!', query: 'h', start: 0, end: 2 }, data(), today).map((s) => s.insert), ['high']);
  const dates = suggestionsFor({ sigil: '^', query: '', start: 0, end: 1 }, data(), today);
  assert.equal(dates.length, 8);
  assert.deepEqual(dates.slice(0, 3).map((s) => [s.insert, s.hint]), [['today', 'Nov 27'], ['tomorrow', 'Nov 28'], ['sunday', 'Nov 29']]);
  assert.deepEqual(suggestionsFor({ sigil: '^', query: 'fr', start: 0, end: 3 }, data(), today).map((s) => s.hint), ['Dec 4']);
});

test('applySuggestion replaces the whole word and adds a space', () => {
  const text = 'Call #Cli tomorrow';
  const token = tokenAtCaret(text, 8);
  assert.deepEqual(applySuggestion(text, token, { label: 'Client X', insert: 'Client_X' }), { text: 'Call #Client_X tomorrow', caret: 15 });
  assert.deepEqual(applySuggestion('#h', tokenAtCaret('#h', 2), { label: 'Home', insert: 'Home' }), { text: '#Home ', caret: 6 });
});
