# Celebrations

Status: implemented · 2026-12-05

## Goal

A small, fun reward when a task is completed, like Asana's, with the dog from the logo. It should
feel varied, never get in the way, and be easy to turn off.

## Behavior

- Completing a task (its checkbox in the list, on the board or in the task panel) plays one
  celebration, picked at random:

  | Celebration | What happens | How often (weight) |
  |---|---|---|
  | Wag | The dog peeks up in the bottom-right corner, wags its tail, pants and blinks | 3 |
  | Bones | Bones burst out of the checkbox and fall | 3 |
  | Tilt | The dog peeks up in the bottom-left corner and tilts its head one way, then the other | 2 |
  | Jump | The dog comes up at the bottom, crouches, jumps with its legs tucked and lands | 2 |
  | Run | The dog runs across the bottom of the window | 1 |

- Every celebration also plays a short bark, picked at random from `sounds/bark-1…5.m4a` and never
  the same one twice in a row. Each has its own volume so they sound about equally loud.
- The same celebration never plays twice in a row. No other rules: it's random.
- One dog at a time: a task completed while the dog is still out gets bones instead.
- Un-completing a task, subtasks, and changes made outside the app (the MCP server, another
  window) don't celebrate.
- **Settings › Celebrations** has two switches, each on or off on its own: **Animation** and
  **Sound**. Both on by default, remembered in this browser. **Try it** plays one with the current
  switches. There is no reduced-motion variant: each is on or off only.

## Constraints

- Decorative only: hidden from screen readers (the "Task completed" toast already announces it),
  never takes clicks, never blocks typing or the Undo toast (the toast stays on top).
- Shows above the task panel (a modal dialog) when completing from there.
- Each celebration lasts under 3 seconds.
- No new dependencies: the dog is an inline SVG with separate parts (tail, legs, torso, head, ears,
  tongue, eyes) animated with CSS; bones use the Web Animations API.

## Code

- `src/celebrate.js`: which celebration and which bark play, and each bark's volume (pure, tested
  in `tests/celebrate.test.js`).
- `src/ui/celebrate.js`: the dog's drawing, the bark, the layer it plays in, the two on/off preferences.
- `src/ui/settings-dialog.js`: the Celebrations tab.
- `styles.css`, "Celebrations" section: the pivot points and keyframes.
