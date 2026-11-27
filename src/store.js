// Holds the app state, notifies the UI on change, and saves (debounced) to the folder.

import { normalizeData } from './model.js';
import * as storage from './storage.js';

const SAVE_DELAY_MS = 400;

/**
 * Status values: 'local' (browser only), 'connected', 'needs-permission', 'saving', 'error'.
 * @typedef {'local' | 'connected' | 'needs-permission' | 'saving' | 'error'} SaveStatus
 */

export function createStore() {
  let data = normalizeData(storage.readLocal());
  /** @type {FileSystemDirectoryHandle | null} */
  let folder = null;
  /** @type {SaveStatus} */
  let status = 'local';
  let errorMessage = '';
  let saveTimer = 0;
  const listeners = new Set();

  const emit = (reason) => listeners.forEach((fn) => fn(reason));
  const setStatus = (next, message = '') => {
    status = next;
    errorMessage = message;
    emit('status');
  };

  async function writeToFolder() {
    if (!folder || status === 'needs-permission') return;
    setStatus('saving');
    try {
      await storage.writeFolder(folder, data);
      setStatus('connected');
    } catch (error) {
      setStatus('error', error?.message ?? 'Could not save');
    }
  }

  function scheduleSave() {
    storage.writeLocal(data);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      void writeToFolder();
    }, SAVE_DELAY_MS);
  }

  /** Loads from the folder, keeping whichever copy (folder or browser) was changed last. */
  async function syncFromFolder() {
    const fromFile = await storage.readFolder(folder);
    const fileData = fromFile ? normalizeData(fromFile) : null;
    if (fileData && fileData.updatedAt >= data.updatedAt) {
      data = fileData;
      storage.writeLocal(data);
      setStatus('connected');
      emit('data');
    } else {
      await writeToFolder();
    }
  }

  return {
    get data() {
      return data;
    },
    get status() {
      return status;
    },
    get errorMessage() {
      return errorMessage;
    },
    get folderName() {
      return folder?.name ?? '';
    },

    /** @param {(reason: 'data' | 'status') => void} fn */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /**
     * Applies a change and saves it.
     * @param {(data: import('./model.js').Data) => void} mutate
     */
    update(mutate) {
      mutate(data);
      data.updatedAt = new Date().toISOString();
      scheduleSave();
      emit('data');
    },

    /** Replaces everything (used by import). @param {unknown} raw */
    replace(raw) {
      data = normalizeData(raw);
      data.updatedAt = new Date().toISOString();
      scheduleSave();
      emit('data');
    },

    /** On startup: reconnect to a previously chosen folder if the browser still allows it. */
    async init() {
      folder = await storage.getSavedFolder();
      if (!folder) return setStatus('local');
      try {
        if (await storage.hasPermission(folder, false)) await syncFromFolder();
        else setStatus('needs-permission');
      } catch (error) {
        setStatus('error', error?.message ?? 'Could not open folder');
      }
    },

    /** Re-grants access after a browser restart. Must be called from a click. */
    async reconnect() {
      if (!folder) return;
      try {
        if (await storage.hasPermission(folder, true)) await syncFromFolder();
      } catch (error) {
        setStatus('error', error?.message ?? 'Could not open folder');
      }
    },

    /** Lets the user pick a (new) folder. Must be called from a click. */
    async chooseFolder() {
      try {
        folder = await storage.chooseFolder();
      } catch (error) {
        if (error?.name === 'AbortError') return; // user cancelled
        return setStatus('error', error?.message ?? 'Could not open folder');
      }
      try {
        await syncFromFolder();
      } catch (error) {
        setStatus('error', error?.message ?? 'Could not read folder');
      }
    },

    async disconnect() {
      await storage.forgetFolder();
      folder = null;
      setStatus('local');
    },

    /** Writes any pending change right away (e.g. when the tab is hidden). */
    flush() {
      if (!saveTimer) return;
      clearTimeout(saveTimer);
      saveTimer = 0;
      void writeToFolder();
    },
  };
}
