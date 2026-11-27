// Date helpers. Deadlines are stored as local calendar dates: "YYYY-MM-DD".

const pad = (n) => String(n).padStart(2, '0');

/** @param {Date} [now] */
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** @param {string} iso */
function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** @param {string} iso @param {number} days */
export function addDays(iso, days) {
  const date = parseISO(iso);
  date.setDate(date.getDate() + days);
  return todayISO(date);
}

/** @param {unknown} value */
export function isISODate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime());
}

/** Deadline buckets, in display order. */
export const BUCKETS = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'week', label: 'Next 7 days' },
  { key: 'later', label: 'Later' },
  { key: 'none', label: 'No date' },
];

/**
 * Which bucket a date falls in, relative to today.
 * @param {string | null | undefined} iso
 * @param {string} today
 */
export function bucketOf(iso, today) {
  if (!isISODate(iso)) return 'none';
  if (iso < today) return 'overdue';
  if (iso === today) return 'today';
  if (iso === addDays(today, 1)) return 'tomorrow';
  if (iso <= addDays(today, 7)) return 'week';
  return 'later';
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * Parses a short date word: today, tomorrow, a weekday (next occurrence), or YYYY-MM-DD.
 * @param {string} word
 * @param {string} today
 * @returns {string | null}
 */
export function parseDateWord(word, today) {
  const w = word.toLowerCase();
  if (w === 'today') return today;
  if (w === 'tomorrow' || w === 'tmr') return addDays(today, 1);
  if (isISODate(w)) return w;
  const dayIndex = WEEKDAYS.findIndex((d) => w.startsWith(d) && w.length >= 3);
  if (dayIndex >= 0) {
    const current = parseISO(today).getDay();
    const diff = (dayIndex - current + 7) % 7 || 7;
    return addDays(today, diff);
  }
  return null;
}

/**
 * Human label for a deadline.
 * @param {string} iso
 * @param {string} today
 */
export function formatDate(iso, today) {
  if (!isISODate(iso)) return '';
  if (iso === today) return 'Today';
  if (iso === addDays(today, 1)) return 'Tomorrow';
  if (iso === addDays(today, -1)) return 'Yesterday';
  const date = parseISO(iso);
  if (iso > today && iso <= addDays(today, 6)) {
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  }
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
