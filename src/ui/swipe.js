// Swipe a task row on a touch screen (list layout): right marks it done (or not done), left
// deletes it, both with Undo in the toast. While you swipe, the row slides over a colored strip
// that names the action; a short swipe springs back. Vertical moves stay with the page
// (touch-action: pan-y on the row). It presses the row's own checkbox or delete button, so the
// result is exactly what tapping them does.

const START = 10; // px sideways before a touch counts as a swipe
const COMMIT_SHARE = 0.35; // share of the row's width that commits the action…
const COMMIT_MAX = 120; // …or this many px, whichever comes first

/** @param {HTMLElement} root the #tasks container (it persists across renders) */
export function setupSwipe(root) {
  /** @type {{ li: HTMLElement, row: HTMLElement, pointerId: number, x: number, y: number, dx: number, active: boolean } | null} */
  let swipe = null;

  root.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || !root.classList.contains('list')) return;
    const target = /** @type {HTMLElement} */ (event.target);
    const li = /** @type {HTMLElement | null} */ (target.closest('.task'));
    const row = /** @type {HTMLElement | null} */ (li?.querySelector(':scope > .task-row'));
    if (!li || !row || !row.contains(target) || target.closest('input, textarea, select, .drag-handle')) return;
    swipe = { li, row, pointerId: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, active: false };
  });

  window.addEventListener('pointermove', (event) => {
    if (!swipe || event.pointerId !== swipe.pointerId) return;
    // A long press picked the task up to drag it (drag.js): that wins.
    if (document.body.classList.contains('is-dragging')) return end(false);
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (!swipe.active) {
      if (Math.abs(dy) > START && Math.abs(dy) > Math.abs(dx)) return end(false); // a scroll
      if (Math.abs(dx) < START || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      swipe.active = true;
    }
    swipe.dx = dx;
    const { li, row } = swipe;
    const action = dx > 0 ? 'done' : 'delete';
    li.dataset.swipe = action;
    li.dataset.swipeLabel = action === 'delete' ? 'Delete' : li.classList.contains('done') ? 'Not done' : 'Done';
    row.style.transform = `translateX(${dx}px)`;
  });

  window.addEventListener('pointerup', (event) => swipe && event.pointerId === swipe.pointerId && end(true));
  window.addEventListener('pointercancel', (event) => swipe && event.pointerId === swipe.pointerId && end(false));

  /** @param {boolean} release true when the finger lifted (it may commit), false when cancelled */
  function end(release) {
    if (!swipe) return;
    const { li, row, dx, active } = swipe;
    swipe = null;
    if (!active) return;

    // Spring back, then clear the strip.
    row.classList.add('swipe-back');
    row.style.transform = '';
    const clear = () => {
      row.classList.remove('swipe-back');
      delete li.dataset.swipe;
      delete li.dataset.swipeLabel;
    };
    row.addEventListener('transitionend', clear, { once: true });
    setTimeout(clear, 250); // no transition with reduced motion

    if (release && Math.abs(dx) >= Math.min(COMMIT_MAX, row.offsetWidth * COMMIT_SHARE)) {
      /** @type {HTMLElement | null} */ (row.querySelector(dx > 0 ? ':scope > .check' : ':scope > .task-delete'))?.click();
    }

    // Lifting the finger after a swipe isn't a tap on the row (which would open the task). Set up
    // after the button's own click above, so that one isn't swallowed.
    window.addEventListener('click', swallowClick, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0);
  }
}

/** @param {Event} event */
function swallowClick(event) {
  event.preventDefault();
  event.stopPropagation();
}
