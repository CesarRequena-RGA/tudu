// Light / Dark / System theme (Settings' header), remembered in this browser; System until changed.
// src/theme-boot.js applies it on load.

const KEY = 'simple-todo:theme';
// The browser/OS window colour matches the top bar (--bg-side).
const COLORS = { light: '#fcfaf8', dark: '#262626' };

/** @typedef {'system' | 'light' | 'dark'} Theme */

/** @returns {Theme} */
export function getTheme() {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/** @param {Theme} theme */
export function setTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  // The browser/OS window color: one per system scheme, or both the same when forced.
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    const scheme = /** @type {'light' | 'dark'} */ (meta.getAttribute('media')?.includes('dark') ? 'dark' : 'light');
    meta.setAttribute('content', COLORS[theme === 'system' ? scheme : theme]);
  });
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: the choice lasts until the page is closed.
  }
}
