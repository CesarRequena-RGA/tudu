import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, bucketOf, formatDate, isISODate, parseDateWord, todayISO } from '../src/dates.js';

const today = '2026-11-27'; // a Friday

test('todayISO formats a local date', () => {
  assert.equal(todayISO(new Date(2026, 0, 5)), '2026-01-05');
});

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('isISODate rejects malformed values', () => {
  assert.ok(isISODate('2026-11-27'));
  for (const bad of ['', '27/11/2026', null, 20261127, '2026-1-1']) assert.equal(isISODate(bad), false);
});

test('bucketOf sorts dates into buckets', () => {
  assert.equal(bucketOf(undefined, today), 'none');
  assert.equal(bucketOf('2026-11-26', today), 'overdue');
  assert.equal(bucketOf(today, today), 'today');
  assert.equal(bucketOf('2026-11-28', today), 'tomorrow');
  assert.equal(bucketOf('2026-12-04', today), 'week');
  assert.equal(bucketOf('2026-12-05', today), 'later');
});

test('parseDateWord understands words, weekdays and ISO dates', () => {
  assert.equal(parseDateWord('today', today), today);
  assert.equal(parseDateWord('Tomorrow', today), '2026-11-28');
  assert.equal(parseDateWord('mon', today), '2026-11-30');
  assert.equal(parseDateWord('friday', today), '2026-12-04', 'same weekday means next week');
  assert.equal(parseDateWord('2027-01-15', today), '2027-01-15');
  assert.equal(parseDateWord('soon', today), null);
});

test('formatDate gives friendly labels', () => {
  assert.equal(formatDate(today, today), 'Today');
  assert.equal(formatDate('2026-11-28', today), 'Tomorrow');
  assert.equal(formatDate('2026-11-30', today), 'Monday');
  assert.equal(formatDate('2026-12-25', today), 'Dec 25');
  assert.equal(formatDate('2027-01-02', today), 'Jan 2, 2027');
});
