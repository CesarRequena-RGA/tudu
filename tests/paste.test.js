import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitPastedLines } from '../src/paste.js';

test('one task per non-empty line, any line ending', () => {
  assert.deepEqual(splitPastedLines('Buy milk\r\n\r\nCall Ana\rSend deck\n   \n'), ['Buy milk', 'Call Ana', 'Send deck']);
});

test('strips bullets, numbers and Markdown checkboxes', () => {
  const pasted = ['- Dash', '* Star', '• Bullet', '1. Numbered', '12) Paren', 'a. Letter', '- [ ] Open box', '- [x] Done box', '[ ] Bare box'].join('\n');
  assert.deepEqual(splitPastedLines(pasted), ['Dash', 'Star', 'Bullet', 'Numbered', 'Paren', 'Letter', 'Open box', 'Done box', 'Bare box']);
});

test('keeps shortcuts and text that only looks like a marker', () => {
  assert.deepEqual(splitPastedLines('  Call Ana #TaDá !high  \n-5 degrees outside\n2026 plan'), ['Call Ana #TaDá !high', '-5 degrees outside', '2026 plan']);
});

test('single line stays a single line', () => {
  assert.deepEqual(splitPastedLines('Just one'), ['Just one']);
});
