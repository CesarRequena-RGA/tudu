// "Connect Claude (MCP)": how to register TuDú's local MCP server (mcp/server.js) with Claude Code.
// The browser can't see full paths, so the two folders are typed once (remembered in this browser)
// and the command is built from them, ready to copy.

import { folderSupported } from '../storage.js';
import { fill, h, icon } from './dom.js';

const KEY = 'simple-todo:mcp-setup';

/** @returns {{ folder?: string, code?: string }} */
function loadPaths() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** @param {{ folder: string, code: string }} paths */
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
  const server = `${code.replace(/\/+$/, '')}/mcp/server.js`;
  return `claude mcp add tudu -s user -e TUDU_DIR=${quote(folder)} -- node ${quote(server)}`;
}

/** @param {HTMLDialogElement} dialog */
export function openMcpDialog(dialog, ctx) {
  const { store } = ctx;
  const saved = loadPaths();
  const folderInput = h('input', {
    id: 'mcp-folder',
    value: saved.folder ?? `$HOME/Documents/${store.folderName || 'Todos'}`,
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const codeInput = h('input', { id: 'mcp-code', value: saved.code ?? '$HOME/tudu', autocomplete: 'off', spellcheck: 'false' });
  const command = h('code', { id: 'mcp-command' });
  const update = () => {
    const paths = { folder: folderInput.value.trim(), code: codeInput.value.trim() };
    savePaths(paths);
    command.textContent = mcpCommand(paths.folder, paths.code);
  };
  folderInput.addEventListener('input', update);
  codeInput.addEventListener('input', update);
  update();

  fill(dialog,
    h(
      'header',
      { class: 'panel-header' },
      h('h2', { id: 'mcp-dialog-title' }, 'Connect Claude (MCP)'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x')),
    ),
    h(
      'p',
      { class: 'mcp-intro' },
      'TuDú includes a local MCP server: Claude Code (or another MCP client) can read and change your tasks and notes, right in your folder. Nothing is written without your confirmation, and a backup is made first.',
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
    h('p', { class: 'mcp-step' }, 'Run this once in Terminal, then restart Claude Code:'),
    h(
      'div',
      { class: 'mcp-command' },
      h('pre', null, command),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-sm',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(command.textContent ?? '');
              ctx.toast('Command copied');
            } catch {
              ctx.toast('Couldn’t copy: select the command and copy it');
            }
          },
        },
        icon('copy', 14),
        'Copy',
      ),
    ),
    h(
      'p',
      { class: 'muted small' },
      'Then ask Claude things like “what’s overdue?” or “add a task to call Ana on Friday #ClientX”. Changes show up here when you come back to TuDú. Details, tools and how to restore a backup: README → “Using TuDú from Claude”.',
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
