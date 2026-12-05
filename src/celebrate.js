// Which celebration plays when a task is completed (pure). The dog from the logo does one of a few
// things at random: the small ones come up more often than the big ones, and the same one never
// plays twice in a row. The drawing and the animation are in ui/celebrate.js.

/**
 * weight: how often it comes up relative to the others. dog: the dog appears (only one at a time).
 * duration: milliseconds, matching the CSS animation.
 */
export const CELEBRATIONS = /** @type {const} */ ({
  wag: { weight: 3, dog: true, duration: 2200 }, // peeks up in the bottom-right corner, wags its tail
  bones: { weight: 3, dog: false, duration: 1400 }, // bones burst out of the checkbox
  tilt: { weight: 2, dog: true, duration: 2600 }, // peeks up in the bottom-left corner, tilts its head
  jump: { weight: 2, dog: true, duration: 1700 }, // comes up at the bottom, jumps and lands
  run: { weight: 1, dog: true, duration: 2400 }, // runs across the bottom of the screen
});

/** @typedef {keyof typeof CELEBRATIONS} Celebration */

/**
 * @param {{ last?: Celebration | null, dogOnScreen?: boolean, random?: () => number }} options
 * @returns {Celebration}
 */
export function pickCelebration({ last = null, dogOnScreen = false, random = Math.random } = {}) {
  // One dog at a time: a task completed while it's still out gets bones.
  if (dogOnScreen) return 'bones';
  const pool = /** @type {[Celebration, { weight: number }][]} */ (Object.entries(CELEBRATIONS)).filter(([name]) => name !== last);
  let r = random() * pool.reduce((sum, [, c]) => sum + c.weight, 0);
  for (const [name, c] of pool) {
    r -= c.weight;
    if (r < 0) return name;
  }
  return pool[pool.length - 1][0];
}
