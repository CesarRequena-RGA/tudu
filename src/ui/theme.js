// Light / Dark / System theme, remembered in this browser (src/theme-boot.js applies it on load).

const KEY = 'simple-todo:theme';
const COLORS = { light: '#ffffff', dark: '#1e1e1e' };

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

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

/** The theme on screen right now. @returns {'light' | 'dark'} */
export function effectiveTheme() {
  const theme = getTheme();
  if (theme !== 'system') return theme;
  return systemDark.matches ? 'dark' : 'light';
}

/**
 * The sun/moon button: switches to the other theme. Landing on the system's own theme goes back to
 * following the system, so two clicks undo one and nothing is pinned by accident.
 */
export function toggleTheme() {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  const system = systemDark.matches ? 'dark' : 'light';
  setTheme(next === system ? 'system' : next);
  listeners.forEach((fn) => fn());
}

const listeners = /** @type {Array<() => void>} */ ([]);
/** Calls back when the theme changes (from the button or from the system). @param {() => void} fn */
export function onThemeChange(fn) {
  listeners.push(fn);
  systemDark.addEventListener('change', fn);
}
