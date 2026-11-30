// The store against an in-memory folder: how note files are written, renamed, deleted and re-read.
// The fake folder can ignore case in names, as macOS and Windows do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as storage from '../src/storage.js';
import { createStore } from '../src/store.js';
import { addNote, removeNote } from '../src/notes.js';

let clock = 1;
const notFound = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });

/** A directory handle with just what storage.js uses. */
class FakeDir {
  constructor(name = 'Folder', { caseInsensitive = true } = {}) {
    this.name = name;
    this.kind = 'directory';
    this.ci = caseInsensitive;
    /** @type {Map<string, { name: string, kind: string, dir?: FakeDir, content?: any, lastModified?: number }>} */
    this.items = new Map();
  }
  key(name) {
    return this.ci ? name.toLowerCase() : name;
  }
  async getDirectoryHandle(name, { create = false } = {}) {
    let item = this.items.get(this.key(name));
    if (!item) {
      if (!create) throw notFound();
      item = { name, kind: 'directory', dir: new FakeDir(name, { caseInsensitive: this.ci }) };
      this.items.set(this.key(name), item);
    }
    return item.dir;
  }
  async getFileHandle(name, { create = false } = {}) {
    let item = this.items.get(this.key(name));
    if (!item) {
      if (!create) throw notFound();
      item = { name, kind: 'file', content: '', lastModified: clock++ };
      this.items.set(this.key(name), item);
    }
    return fileHandle(item);
  }
  async removeEntry(name) {
    if (!this.items.delete(this.key(name))) throw notFound();
  }
  async *entries() {
    for (const item of this.items.values()) yield [item.name, item.kind === 'file' ? fileHandle(item) : item.dir];
  }
  async *keys() {
    for (const item of this.items.values()) yield item.name;
  }
  // Test helpers
  async read(path) {
    const parts = path.split('/');
    let dir = /** @type {FakeDir} */ (this);
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    const item = dir.items.get(dir.key(parts.at(-1)));
    return item ? (typeof item.content === 'string' ? item.content : item.content) : null;
  }
  async write(path, content) {
    const parts = path.split('/');
    let dir = /** @type {FakeDir} */ (this);
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const handle = await dir.getFileHandle(parts.at(-1), { create: true });
    const w = await handle.createWritable();
    await w.write(content);
    await w.close();
  }
  async remove(path) {
    const parts = path.split('/');
    let dir = /** @type {FakeDir} */ (this);
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    await dir.removeEntry(parts.at(-1));
  }
  async list(path = 'notes') {
    try {
      let dir = /** @type {FakeDir} */ (this);
      for (const p of path.split('/')) dir = await dir.getDirectoryHandle(p);
      return [...dir.items.values()].filter((i) => i.kind === 'file').map((i) => i.name).sort();
    } catch {
      return [];
    }
  }
}

function fileHandle(item) {
  return {
    kind: 'file',
    name: item.name,
    async createWritable() {
      let next = '';
      return {
        async write(data) {
          next = data;
        },
        async close() {
          item.content = next;
          item.lastModified = clock++;
        },
      };
    },
    async getFile() {
      const content = item.content;
      return {
        name: item.name,
        lastModified: item.lastModified,
        size: typeof content === 'string' ? content.length : content.size,
        text: async () => (typeof content === 'string' ? content : await content.text()),
      };
    },
  };
}

/** A store connected to `folder`, with browser storage faked in memory. */
async function connected(folder, { localNotes = [], permission = async () => true } = {}) {
  let local = localNotes;
  const io = {
    ...storage,
    readLocal: () => null,
    writeLocal: () => {},
    readLocalNotes: () => local,
    writeLocalNotes: (files) => (local = files),
    getSavedFolder: async () => folder,
    hasPermission: permission,
    getLocalAttachment: async () => null,
    listLocalAttachments: async () => new Set(),
  };
  const store = createStore(io);
  await store.init();
  return store;
}

const note = (id, title, body = 'Body') => `---\nid: ${id}\ntitle: ${title}\n---\n\n${body}\n`;

test('two files with the same id (a copy made in Finder) both survive a save', async () => {
  const folder = new FakeDir();
  await folder.write('notes/Kickoff.md', note('same', 'Kickoff', 'Original'));
  await folder.write('notes/Kickoff copy.md', note('same', 'Kickoff', 'Copy'));
  const store = await connected(folder);
  assert.equal(new Set(store.data.notes.map((n) => n.id)).size, 2);
  store.update((data) => (data.notes[0].pinned = true)); // any save
  await store.settled();
  assert.deepEqual(await folder.list(), ['Kickoff copy.md', 'Kickoff.md']);
  assert.match(await folder.read('notes/Kickoff copy.md'), /Copy/);
  assert.match(await folder.read('notes/Kickoff.md'), /Original/);
});

test('changing only the case of a title keeps the file on a case-insensitive disk', async () => {
  const folder = new FakeDir('F', { caseInsensitive: true });
  await folder.write('notes/meeting notes.md', note('m1', 'meeting notes'));
  const store = await connected(folder);
  store.update(() => (store.data.notes[0].title = 'Meeting notes'));
  await store.settled();
  const text = await folder.read('notes/Meeting notes.md');
  assert.ok(text, 'the file still exists');
  assert.match(text, /title: Meeting notes/);
  // Another save doesn't delete it either.
  store.update(() => (store.data.notes[0].body = 'Changed'));
  await store.settled();
  assert.match(await folder.read('notes/meeting notes.md'), /Changed/);
});

test('renaming writes the new file before removing the old one', async () => {
  const folder = new FakeDir();
  await folder.write('notes/Plan.md', note('p1', 'Plan'));
  const store = await connected(folder);
  store.update(() => (store.data.notes[0].title = 'Plan Q1'));
  await store.settled();
  assert.deepEqual(await folder.list(), ['Plan Q1.md']);
});

test('deleting a note and creating one with the same title keeps the new file', async () => {
  const folder = new FakeDir();
  await folder.write('notes/X.md', note('x1', 'X', 'Old'));
  const store = await connected(folder);
  store.update((data) => {
    removeNote(data, 'x1');
    addNote(data, { title: 'X' }).body = 'New';
  });
  await store.settled();
  assert.deepEqual(await folder.list(), ['X.md']);
  assert.match(await folder.read('notes/X.md'), /New/);
});

test('a new note never overwrites a file another app just added', async () => {
  const folder = new FakeDir();
  const store = await connected(folder);
  await folder.write('notes/Plan.md', 'Written by Obsidian');
  store.update((data) => addNote(data, { title: 'Plan' }));
  await store.settled();
  assert.equal(await folder.read('notes/Plan.md'), 'Written by Obsidian');
  assert.deepEqual(await folder.list(), ['Plan 2.md', 'Plan.md']);
});

test('importing a note with the same title as a file without an id keeps the imported file', async () => {
  const folder = new FakeDir();
  await folder.write('notes/Kickoff.md', 'No header here');
  const store = await connected(folder);
  store.replace({ ...store.exportData(), noteFiles: [{ name: 'Kickoff.md', text: '---\ntitle: Kickoff\n---\n\nImported' }] });
  await store.settled();
  assert.deepEqual(await folder.list(), ['Kickoff.md']);
  assert.match(await folder.read('notes/Kickoff.md'), /Imported/);
});

test('Undo after a delete writes the file back', async () => {
  const folder = new FakeDir();
  await folder.write('notes/Keep.md', note('k1', 'Keep'));
  const store = await connected(folder);
  const copy = structuredClone(store.data.notes[0]);
  store.update((data) => removeNote(data, 'k1'));
  await store.settled();
  assert.deepEqual(await folder.list(), []);
  store.update((data) => data.notes.push(copy));
  await store.settled();
  assert.deepEqual(await folder.list(), ['Keep.md']);
});

test('several images added at once get different names', async () => {
  const folder = new FakeDir();
  const store = await connected(folder);
  let n;
  store.update((data) => (n = addNote(data, { title: 'Shots' })));
  const files = [1, 2, 3].map((i) => new File([`img${i}`], `s${i}.png`, { type: 'image/png' }));
  const paths = await Promise.all(files.map((f) => store.saveImage(n, f)));
  assert.equal(new Set(paths).size, 3);
  assert.deepEqual(await folder.list('notes/attachments'), ['shots-1.png', 'shots-2.png', 'shots-3.png']);
});

test('rescan: other apps’ edits, renames, copies and deletes', async () => {
  const folder = new FakeDir();
  await folder.write('notes/A.md', note('a1', 'A', 'First'));
  await folder.write('notes/B.md', note('b1', 'B'));
  const store = await connected(folder);

  // An edit to the open note is skipped now, and picked up once it's closed.
  await folder.write('notes/A.md', note('a1', 'A', 'Edited elsewhere'));
  await store.rescanNotes('a1');
  assert.equal(store.data.notes.find((x) => x.id === 'a1').body, 'First\n');
  await store.rescanNotes(null);
  assert.equal(store.data.notes.find((x) => x.id === 'a1').body, 'Edited elsewhere\n');

  // Renamed in another app (same id, old file gone): the same note, not a second one.
  await folder.write('notes/B renamed.md', await folder.read('notes/B.md'));
  await folder.remove('notes/B.md');
  await store.rescanNotes(null);
  assert.deepEqual(store.data.notes.filter((x) => x.id === 'b1').map((x) => x.file), ['B renamed.md']);

  // A copy (both files there): a second note with its own id.
  await folder.write('notes/A copy.md', await folder.read('notes/A.md'));
  await store.rescanNotes(null);
  assert.equal(store.data.notes.length, 3);
  assert.equal(new Set(store.data.notes.map((x) => x.id)).size, 3);

  // Deleted in another app.
  await folder.remove('notes/A copy.md');
  await store.rescanNotes(null);
  assert.equal(store.data.notes.length, 2);

  // None of this rewrote anything.
  store.update(() => {});
  await store.settled();
  assert.deepEqual(await folder.list(), ['A.md', 'B renamed.md']);
});

test('notes kept in the browser move into the folder; todos.json never holds notes', async () => {
  const folder = new FakeDir();
  const store = await connected(folder, { localNotes: [{ name: 'Local.md', text: note('l1', 'Local', 'From the browser') }] });
  await store.settled();
  assert.deepEqual(await folder.list(), ['Local.md']);
  const json = JSON.parse(await folder.read('todos.json'));
  assert.equal('notes' in json, false);
});

test('a draft note (nothing written yet) gets no file until it is edited', async () => {
  const folder = new FakeDir();
  const store = await connected(folder);
  let n;
  store.update((data) => {
    n = addNote(data, { title: '2026-11-28 10:42' });
    n.draft = true;
  });
  await store.settled();
  assert.deepEqual(await folder.list(), []);
  store.update(() => {
    n.body = 'Hello';
    delete n.draft;
  });
  await store.settled();
  assert.deepEqual(await folder.list(), ['2026-11-28 10-42.md']);
});

test('Reconnect says so when the browser refuses access without asking', async () => {
  const folder = new FakeDir('Todos');
  const store = await connected(folder, { permission: async () => false });
  assert.equal(store.status, 'needs-permission');
  await store.reconnect();
  assert.equal(store.status, 'error');
  assert.match(store.errorMessage, /Todos/);
});
