# Simple Todo

A simple, friendly to-do app that runs in your browser and saves your tasks to **a folder on your computer**. No account, no server, no tracking.

- Tasks with descriptions and one level of subtasks
- Built-in fields: **Project**, **Deadline**, **Owner**, **Importance**, plus your own custom fields (pick-list, date or text)
- Pick-list values act as colored tags you add as you go. Any pick-list (except Importance) can allow **multiple values**, e.g. a task in two projects
- Filters (show only or hide values), search, grouping by any field, each group with its own “+ Add task”
- New tasks go to the top; drag and drop to reorder (live gap, auto-scroll, Esc to cancel) or use the ⋮⋮ handle with arrow keys
- **Shortcuts:** give any pick-list value an emoji or short text in Fields & tags (e.g. 🚩 or “P1” for Importance › High); search or browse every Unicode emoji there, or press ⌃⌘Space for the Mac emoji picker and it becomes a one-click toggle on every task. None are set by default
- **List** and **Board** layouts with fixed-width columns. Dragging a card between columns changes its value
- **All tasks** plus your own saved views. When you change filters, grouping or layout, “Unsaved changes” appears next to the title with Save / Reset
- Completed tasks disappear (with Undo). Turn on **Show completed tasks** in the sidebar to see them
- Dark mode, keyboard shortcuts, works offline, installable as an app

## Using it

Open the published app in **Chrome, Edge, Arc or Brave** and click **Choose folder** (for example `Documents/Todos`). Your tasks are saved there as `todos.json` on every change.

- **Install as an app:** in Chrome, click the install icon in the address bar (or ⋮ → *Cast, save and share* → *Install page as app*). It gets its own window and Dock icon.
- **After a browser restart** Chrome may ask you to click **Reconnect** once. Choose *Allow on every visit* to skip this.
- **Safari / Firefox** can't save to a folder. Tasks stay in the browser; use **Export / Import** for backups.

### Quick add

Type everything in one line:

```
Call Ana #ClientX @Cesar !high ^friday
```

| Shortcut | Sets | Examples |
|---|---|---|
| `#word` | Project (created if new). Repeat for several if Project allows multiple | `#Home`, `#Client_X` → "Client X", `#Work #Home` |
| `@word` | Owner (created if new) | `@Ana` |
| `!word` | Importance | `!high` `!medium` `!low`, or `!1` `!2` `!3` |
| `^word` | Deadline | `^today` `^tomorrow` `^mon` `^2026-12-24` |

While you type a shortcut, a list of suggestions appears (your existing projects and owners, importance levels, upcoming days). Use ↑↓ and Enter/Tab to pick one, or keep typing to create a new value.

Pasting several lines (from Notes, Notion, Slack, a list…) asks whether to create one task per line; bullets, numbers and `[ ]` checkboxes are removed, and each line keeps its shortcuts.

Keyboard: `q` add a task · `/` search · `Esc` close.

## Where your data lives

| Place | What |
|---|---|
| `todos.json` in your chosen folder | The source of truth. Plain JSON, so it works with Time Machine and iCloud Drive |
| Browser storage (`localStorage`) | A safety copy, updated instantly. The only storage in Safari/Firefox |

When both exist, the one changed most recently wins. A multiple-value field stores a list of ids (`"project": ["…", "…"]`); other fields store a single string. **No task data is ever sent anywhere or stored in this repository.** `.gitignore` blocks `todos*.json` as an extra guard.

Avoid editing tasks in two browser windows at the same time: the last save wins.

## Development

Requirements: Node.js 20+ (only for the dev server and tests; the app itself has **no dependencies** and no build step).

```bash
npm start        # http://localhost:8080
npm test         # unit tests (node:test)
npm run check    # syntax check + service-worker file list + tests
```

The service worker (offline cache) is only registered on the deployed site, not on `localhost`, so you always see fresh code while developing.

### Structure

```
index.html            App shell
styles.css            All styles; light/dark tokens at the top
sw.js                 Offline cache (bump CACHE when shipping big changes)
src/
  model.js            Data shape + operations (tasks, subtasks, fields, views)
  query.js            Filtering, sorting, grouping (pure)
  dates.js            Date helpers and deadline buckets (pure)
  quickadd.js         Quick-add parser (pure)
  autocomplete.js     Shortcut suggestions (pure)
  paste.js            Split pasted text into task lines (pure)
  emoji-data.js       Generated Unicode emoji list (scripts/build-emoji.js)
  emoji-search.js     Emoji search by name (pure)
  storage.js          Folder (File System Access API), localStorage, export/import
  store.js            State, change notifications, debounced saving
  app.js              Wiring, keyboard shortcuts
  ui/                 Rendering (drag.js: pointer-based drag to reorder): sidebar, toolbar/filters, quick add, task list/board, task panel, fields dialog
tests/                Unit tests for the pure modules
```

New code that has logic belongs in a pure module with tests; `ui/` should only render and call into it.

## Deployment

Every push to `main` runs `npm run check` and deploys to **GitHub Pages** via `.github/workflows/deploy.yml`. Pull requests run the checks only.

## Project info

- **Purpose:** personal to-do list. Not a client project.
- **Audience / lifetime:** single user, ongoing personal use.
- **Owner:** Cesar Requena.
- **Data:** personal tasks, stored only on the user's machine. The public repo contains code only.
- **Variables / secrets:** none.
- **Dependencies:** none at runtime or dev time. `.npmrc` sets a 3-day release-age cooldown in case any are added later.
- **Recovery:** your data is a plain JSON file. Back it up with Time Machine/iCloud, or **Export**. To roll back the app, revert the commit on `main`; the deploy reruns.
