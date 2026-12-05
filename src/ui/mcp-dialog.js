// "Connect an AI assistant (MCP)": how to register TuDú's local MCP server (mcp/server.js) with any
// MCP app, as a JSON "mcpServers" entry or Claude Code's `claude mcp add` command. The browser can't
// see full paths, so the two folders are typed once (remembered in this browser).

import { folderSupported } from '../storage.js';
import { fill, h, icon } from './dom.js';

const KEY = 'simple-todo:mcp-setup';

/** @returns {{ folder?: string, code?: string, format?: string }} */
function loadPaths() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** @param {{ folder: string, code: string, format: string }} paths */
function savePaths(paths) {
  try {
    localStorage.setItem(KEY, JSON.stringify(paths));
  } catch {
    // Storage blocked: they're typed again next time.
  }
}

/** The `claude mcp add` line (as in the README). @param {string} folder @param {string} code */
export function mcpCommand(folder, code) {
  // Double quotes keep spaces together and still expand $HOME.
  const quote = (text) => `"${text.replace(/["\\`]/g, (c) => `\\${c}`)}"`;
  return `claude mcp add tudu -s user -e TUDU_DIR=${quote(folder)} -- node ${quote(serverPath(code))}`;
}

/** The "mcpServers" entry most MCP apps read from a JSON settings file. @param {string} folder @param {string} code */
export function mcpJson(folder, code) {
  return JSON.stringify({ mcpServers: { tudu: { command: 'node', args: [serverPath(code)], env: { TUDU_DIR: folder } } } }, null, 2);
}

/** @param {string} code */
const serverPath = (code) => `${code.replace(/\/+$/, '')}/mcp/server.js`;

const FORMATS = {
  json: { label: 'JSON settings', step: 'Add this to your AI app’s MCP settings (in its mcpServers list), then restart it:' },
  claude: { label: 'Claude Code', step: 'Run this once in Terminal, then restart Claude Code:' },
};

/** @param {HTMLDialogElement} dialog */
export function openMcpDialog(dialog, ctx) {
  const { store } = ctx;
  const saved = loadPaths();
  let format = /** @type {keyof typeof FORMATS} */ (saved.format === 'claude' ? 'claude' : 'json');
  const folderInput = h('input', {
    id: 'mcp-folder',
    value: saved.folder ?? `$HOME/Documents/${store.folderName || 'Todos'}`,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const codeInput = h('input', { id: 'mcp-code', value: saved.code ?? '$HOME/tudu', autocomplete: 'off', spellcheck: 'false' });
  const code = h('code', { id: 'mcp-command' });
  const step = h('p', { class: 'mcp-step', id: 'mcp-step' });
  // JSON settings don't expand $HOME the way Terminal does.
  const homeNote = h('p', { class: 'mcp-note small' }, 'In JSON settings write full paths (like /Users/you/…): $HOME isn’t expanded there.');
  const tabs = h('div', { class: 'seg mcp-format', role: 'group', 'aria-label': 'Format' });
  const update = () => {
    const paths = { folder: folderInput.value.trim(), code: codeInput.value.trim() };
    savePaths({ ...paths, format });
    code.textContent = format === 'claude' ? mcpCommand(paths.folder, paths.code) : mcpJson(paths.folder, paths.code);
    step.textContent = FORMATS[format].step;
    homeNote.hidden = !(format === 'json' && /\$HOME|~/.test(`${paths.folder}${paths.code}`));
    fill(tabs,
      Object.entries(FORMATS).map(([key, f]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'seg-btn',
            'aria-pressed': String(key === format),
            onclick: () => {
              format = /** @type {keyof typeof FORMATS} */ (key);
              update();
              /** @type {HTMLElement | null} */ (tabs.querySelector('[aria-pressed="true"]'))?.focus();
            },
          },
          f.label,
        ),
      ),
    );
  };
  folderInput.addEventListener('input', update);
  codeInput.addEventListener('input', update);
  update();

  fill(dialog,
    h(
      'header',
      { class: 'panel-header' },
      h('h2', { id: 'mcp-dialog-title' }, 'Connect an AI assistant (MCP)'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')),
    ),
    h(
      'p',
      { class: 'mcp-intro' },
      'TuDú includes a local MCP server, so any AI app that supports MCP (Claude, Cursor, VS Code and others) can read and change your tasks and notes, right in your folder. Nothing is written without your confirmation, and a backup is made first.',
    ),
    !folderSupported || !store.folderName
      ? h('div', { class: 'banner small' }, h('p', null, h('strong', null, 'Choose a folder first. '), 'The server works on the files in it, so your tasks need to be saved to a folder.'))
      : null,
    h(
      'div',
      { class: 'mcp-fields' },
      h('label', { for: 'mcp-folder' }, 'Your TuDú folder', h('span', { class: 'muted small' }, store.folderName ? `Full path of “${store.folderName}”` : 'Full path of the folder you chose')),
      folderInput,
      h('label', { for: 'mcp-code' }, 'TuDú’s code', h('span', { class: 'muted small' }, 'Where you cloned the TuDú repository')),
      codeInput,
    ),
    tabs,
    step,
    h(
      'div',
      { class: 'mcp-command' },
      h('pre', { 'aria-labelledby': 'mcp-step' }, code),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-sm',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(code.textContent ?? '');
              ctx.toast('Copied');
            } catch {
              ctx.toast('Couldn’t copy: select the text and copy it');
            }
          },
        },
        icon('copy', 14),
        'Copy',
      ),
    ),
    homeNote,
    h(
      'p',
      { class: 'muted small' },
      'Then ask your assistant things like “what’s overdue?” or “add a task to call Ana on Friday #ClientX”. Changes show up here when you come back to TuDú. Writing needs an app that can show a confirmation dialog (MCP elicitation). Details, tools and how to restore a backup: README → “Using TuDú from an AI assistant”.',
    ),
  );
  if (!dialog.open) {
    dialog.showModal();
    dialog.onclick = (event) => {
      if (event.target === dialog) dialog.close();
    };
  }
  folderInput.focus();
}
