// Backups kept in the user's folder, in .tudu-backups/<timestamp>/, with the same relative paths
// as the files they copy (todos.json, notes/Kickoff.md). Written by the MCP server before it
// applies a change, and by the app when it keeps the losing side of a conflict.
// Pure functions: naming and pruning. No file access.

export const BACKUPS_DIR = '.tudu-backups';
export const KEEP_DAYS = 7;
export const KEEP_MAX = 20;

const NAME = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z(?:-\d+)?$/;

/**
 * A backup folder name for `date`, sortable and safe on every disk: "2026-12-05T14-03-22-123Z".
 * Adds "-2", "-3"… when the name is taken.
 * @param {Date} date @param {(name: string) => boolean} [taken]
 */
export function backupName(date, taken = () => false) {
  const base = date.toISOString().replace(/[:.]/g, '-');
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base}-${n}`;
  return name;
}

/** When a backup was made, from its name; null for anything that isn't a backup name. @param {string} name */
export function backupDate(name) {
  const m = NAME.exec(name);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
}

/**
 * The backups to delete: older than `days`, and beyond the newest `max`. Names that aren't
 * backup names are never returned.
 * @param {string[]} names @param {Date} now
 * @param {{ days?: number, max?: number }} [options]
 */
export function backupsToRemove(names, now, { days = KEEP_DAYS, max = KEEP_MAX } = {}) {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  const dated = names
    .map((name) => ({ name, date: backupDate(name) }))
    .filter((b) => b.date)
    .sort((a, b) => /** @type {Date} */ (b.date).getTime() - /** @type {Date} */ (a.date).getTime() || (a.name < b.name ? 1 : -1));
  return dated.filter((b, i) => i >= max || /** @type {Date} */ (b.date).getTime() < cutoff).map((b) => b.name);
}
