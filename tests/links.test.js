import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLinks, shortUrl, splitLinks } from '../src/links.js';

const hrefs = (text) => findLinks(text).map((l) => l.href);

test('finds http, https and www addresses', () => {
  assert.deepEqual(hrefs('see https://example.com/a?b=1#c and http://x.io'), ['https://example.com/a?b=1#c', 'http://x.io']);
  assert.deepEqual(hrefs('deck at www.figma.com/file/123'), ['https://www.figma.com/file/123']);
});

test('leaves plain words, emails and bare domains as text', () => {
  assert.deepEqual(hrefs('ana@example.com wrote about example.com, www. and https://'), []);
});

test('keeps punctuation and brackets outside the link', () => {
  assert.deepEqual(hrefs('Look: https://example.com/page.'), ['https://example.com/page']);
  assert.deepEqual(hrefs('(see https://example.com/x)'), ['https://example.com/x']);
  assert.deepEqual(hrefs('https://en.wikipedia.org/wiki/Foo_(bar), ok'), ['https://en.wikipedia.org/wiki/Foo_(bar)']);
});

test('splitLinks keeps every character of the text in order', () => {
  const text = 'a https://x.io/b. c www.y.com\nd';
  const parts = splitLinks(text);
  assert.equal(parts.map((p) => p.text).join(''), text);
  assert.deepEqual(parts.map((p) => ('href' in p ? 'link' : 'text')), ['text', 'link', 'text', 'link', 'text']);
});

test('shortUrl drops the protocol, www and a trailing slash', () => {
  assert.equal(shortUrl('https://www.example.com/a/'), 'example.com/a');
  assert.equal(shortUrl('http://x.io'), 'x.io');
});
