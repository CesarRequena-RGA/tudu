import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMOJI_GROUPS } from '../src/emoji-data.js';
import { searchEmojis } from '../src/emoji-search.js';

const first = (q) => searchEmojis(EMOJI_GROUPS, q)[0]?.[0];

test('the bundled list covers the full Unicode set', () => {
  const total = EMOJI_GROUPS.reduce((n, g) => n + g.emojis.length, 0);
  assert.ok(total > 1800, `${total} emojis`);
  assert.equal(EMOJI_GROUPS.length, 9);
  assert.ok(!EMOJI_GROUPS.some((g) => g.emojis.some(([e]) => /[\u{1F3FB}-\u{1F3FF}]/u.test(e))), 'no skin-tone variants');
});

test('finds emojis by name, best match first', () => {
  assert.equal(first('fire'), '🔥');
  assert.equal(first('rocket'), '🚀');
  assert.equal(first('thumbs up'), '👍');
  assert.equal(first('red heart'), '❤️');
  assert.ok(searchEmojis(EMOJI_GROUPS, 'flag arg').some(([e]) => e === '🇦🇷'));
});

test('word prefixes match; empty or unknown queries return nothing', () => {
  assert.ok(searchEmojis(EMOJI_GROUPS, 'thu u').some(([e]) => e === '👍'));
  assert.deepEqual(searchEmojis(EMOJI_GROUPS, '   '), []);
  assert.deepEqual(searchEmojis(EMOJI_GROUPS, 'zzzqqq'), []);
  assert.ok(searchEmojis(EMOJI_GROUPS, 'face', 10).length === 10, 'respects the limit');
});
