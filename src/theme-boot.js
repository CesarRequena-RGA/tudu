// Applies the theme chosen in Settings (Light or Dark; nothing means "follow the system")
// before the page paints, so it never flashes the other theme. A classic script loaded in <head>;
// src/ui/theme.js changes it later. A per-browser preference, like the view state.
(() => {
  try {
    const theme = localStorage.getItem('simple-todo:theme');
    if (theme !== 'light' && theme !== 'dark') return;
    document.documentElement.dataset.theme = theme;
    const color = theme === 'dark' ? '#262626' : '#fcfaf8'; // the top bar's colour
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', color));
  } catch {
    // Storage blocked: follow the system.
  }
})();
