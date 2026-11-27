// Where data lives.
//  1. A folder the user picks (File System Access API, Chromium browsers): todos.json in that folder.
//  2. A copy in this browser's localStorage, always kept up to date. It is a safety net for the
//     moment between a change and the file write, and the only storage in other browsers.

const FILE_NAME = 'todos.json';
const LOCAL_KEY = 'simple-todo:data';
const DB_NAME = 'simple-todo';
const DB_STORE = 'handles';
const HANDLE_KEY = 'folder';

export const folderSupported = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

// ---- IndexedDB (the only place a folder handle can be remembered) ----------

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idb(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = action(db.transaction(DB_STORE, mode).objectStore(DB_STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** @returns {Promise<FileSystemDirectoryHandle | null>} */
export async function getSavedFolder() {
  if (!folderSupported) return null;
  try {
    return (await idb('readonly', (s) => s.get(HANDLE_KEY))) ?? null;
  } catch {
    return null;
  }
}

/** Asks the user to pick a folder and remembers it. */
export async function chooseFolder() {
  const handle = await window.showDirectoryPicker({ id: 'simple-todo', mode: 'readwrite', startIn: 'documents' });
  await idb('readwrite', (s) => s.put(handle, HANDLE_KEY));
  return handle;
}

export async function forgetFolder() {
  await idb('readwrite', (s) => s.delete(HANDLE_KEY));
}

/**
 * Checks (and optionally asks for) write permission. Asking needs a user click.
 * @param {FileSystemDirectoryHandle} handle @param {boolean} ask
 */
export async function hasPermission(handle, ask) {
  const options = { mode: 'readwrite' };
  if ((await handle.queryPermission(options)) === 'granted') return true;
  return ask && (await handle.requestPermission(options)) === 'granted';
}

/** @param {FileSystemDirectoryHandle} handle @returns {Promise<unknown | null>} null if no file yet */
export async function readFolder(handle) {
  try {
    const file = await (await handle.getFileHandle(FILE_NAME)).getFile();
    return JSON.parse(await file.text());
  } catch (error) {
    if (error?.name === 'NotFoundError') return null;
    throw error;
  }
}

/**
 * Writes the file. createWritable() writes to a temporary file and swaps it in on close(),
 * so a crash mid-write never leaves a half-written todos.json.
 * @param {FileSystemDirectoryHandle} handle @param {object} data
 */
export async function writeFolder(handle, data) {
  const fileHandle = await handle.getFileHandle(FILE_NAME, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(data, null, 2));
  await writable.close();
}

// ---- localStorage --------------------------------------------------------

export function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** @param {object} data */
export function writeLocal(data) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  } catch {
    // Storage full or blocked: the folder (if any) still has the data.
  }
}

// ---- Export / import -----------------------------------------------------

/** @param {object} data */
export function exportFile(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `todos-${new Date().toISOString().slice(0, 10)}.json`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** @param {File} file */
export async function importFile(file) {
  return JSON.parse(await file.text());
}
