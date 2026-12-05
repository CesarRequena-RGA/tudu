import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupDate, backupName, backupsToRemove } from '../src/backups.js';

const at = (iso) => new Date(iso);

test('backup names are safe on disk, sortable, and unique', () => {
  assert.equal(backupName(at('2026-12-05T14:03:22.123Z')), '2026-12-05T14-03-22-123Z');
  const taken = new Set(['2026-12-05T14-03-22-123Z', '2026-12-05T14-03-22-123Z-2']);
  assert.equal(backupName(at('2026-12-05T14:03:22.123Z'), (n) => taken.has(n)), '2026-12-05T14-03-22-123Z-3');
  assert.equal(backupDate('2026-12-05T14-03-22-123Z-3')?.toISOString(), '2026-12-05T14:03:22.123Z');
  assert.equal(backupDate('notes'), null);
});

test('pruning removes backups older than 7 days', () => {
  const now = at('2026-12-10T12:00:00.000Z');
  const names = ['2026-12-10T11-00-00-000Z', '2026-12-03T13-00-00-000Z', '2026-12-03T11-00-00-000Z', '2026-11-01T00-00-00-000Z'];
  assert.deepEqual(backupsToRemove(names, now).sort(), ['2026-11-01T00-00-00-000Z', '2026-12-03T11-00-00-000Z']);
});

test('pruning keeps at most the newest 20, and never touches other names', () => {
  const now = at('2026-12-10T12:00:00.000Z');
  const names = Array.from({ length: 25 }, (_, i) => backupName(new Date(now.getTime() - i * 60_000)));
  const removed = backupsToRemove([...names, 'my-own-folder'], now);
  assert.deepEqual(removed.sort(), names.slice(20).sort());
});
