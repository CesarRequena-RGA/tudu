// The one shared popover (#popover) used for menus: filters, Group by, Save view, shortcut icons.
// Each button that opens it has a key, so clicking the same button again closes it (a toggle),
// and its aria-expanded stays right even when the UI re-renders.

import { fill } from './dom.js';

const popover = () => /** @type {HTMLElement} */ (document.getElementById('popover'));

export function closePopover() {
  const el = popover();
  if (el.matches(':popover-open')) el.hidePopover();
  park(el);
}

/** Moves the popover back to <body>, so re-rendering a dialog it was hosted in can't remove it. */
function park(el) {
  if (el.parentElement !== document.body) document.body.append(el);
}

let openKey = '';
let lastClosed = { key: '', at: 0 };
let listening = false;

/** Attributes for a button that opens a popover menu. @param {string} key */
export function menuButtonAttrs(key) {
  return { 'aria-haspopup': 'true', 'aria-expanded': String(openKey === key), dataset: { popover: key } };
}

function setExpanded(key, open) {
  document.querySelectorAll(`[data-popover="${CSS.escape(key)}"]`).forEach((b) => b.setAttribute('aria-expanded', String(open)));
}

/**
 * Opens the shared popover under an anchor, or closes it if this anchor's popover is already open.
 * @param {HTMLElement} anchor @param {string} key @param {Array<Node | null | false>} children
 */
export function openPopover(anchor, key, children, align = 'left') {
  const el = popover();
  if (!listening) {
    listening = true;
    // beforetoggle fires synchronously (toggle is queued), so state never lags behind.
    el.addEventListener('beforetoggle', (event) => {
      if (/** @type {ToggleEvent} */ (event).newState !== 'closed') return;
      lastClosed = { key: openKey, at: performance.now() };
      setExpanded(openKey, false);
      openKey = '';
    });
    // After it has closed (toggle fires asynchronously), return it to <body>.
    el.addEventListener('toggle', (event) => {
      if (/** @type {ToggleEvent} */ (event).newState === 'closed') park(el);
    });
  }
  // Clicking the open popover's own button: the browser's light dismiss already closed it on
  // pointerdown (or, with the keyboard, it's still open). Either way, this click means "close".
  if (openKey === key && el.matches(':popover-open')) return el.hidePopover();
  if (lastClosed.key === key && performance.now() - lastClosed.at < 400) {
    lastClosed = { key: '', at: 0 };
    return;
  }

  if (el.matches(':popover-open')) el.hidePopover();
  // A modal dialog makes everything outside it inert, so the popover has to live inside the open
  // dialog while one is shown (e.g. Fields & tags), and back in <body> otherwise.
  const host = document.querySelector('dialog[open]:modal') ?? document.body;
  if (el.parentElement !== host) host.append(el);
  fill(el, ...children);
  el.showPopover();
  openKey = key;
  setExpanded(key, true);
  const rect = anchor.getBoundingClientRect();
  const width = el.offsetWidth;
  const left = align === 'right' ? rect.right - width : rect.left;
  // Open below the button, or above it when there isn't room below.
  const height = el.offsetHeight;
  const below = rect.bottom + 6;
  const above = rect.top - 6 - height;
  const top = below + height <= window.innerHeight - 8 || above < 8 ? below : above;
  el.style.top = `${Math.max(8, top)}px`;
  el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
  /** @type {HTMLElement | null} */ (el.querySelector('input, button[aria-checked="true"], button'))?.focus();
}
