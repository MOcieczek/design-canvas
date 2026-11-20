# Design Canvas: working notes for any session in this repo

This repo is the **canvas tool**: Vite + React + TS + Tailwind, composing screens as JSON
specs from a real design system read in place (`workspace.json` says where; today the
local Skeptic DS). Read `README.md` for how it works.

## Scope

- Work on **this tool** here: canvas, inspect/create modes, token swap, rendering, the
  spec format. Product apps and the design system itself are worked on in their own
  sessions and repos, not here.
- Putting a **screen on the canvas** doesn't need a tool change: it's one JSON file in
  **your own screens folder** (your project's folder, or `~/canvas-screens/<session>/`), opened with
  `CANVAS_SPECS=<folder> PORT=<free port> npm run dev`. Follow **`docs/authoring-specs.md`**
  (format, overlays, rules, checking). `scripts/author-specs/` has Python helpers and a worked
  example.
- `./specs` holds only the **canvas's own test screens** (Dashboard, Design canvas), plus the
  canvas owner's scratch frames. Never add another session's screens there.
- Never write into the design system's repo from here; the canvas only reads it
  (the one exception is the colour token swap on the Design System page, which is
  explicit and user-driven).

## Rules

- **Tokens only** for colour, spacing, radius, type, in the tool's own UI and in specs:
  `var(--sk-*)`, never raw values. The chrome is built from the active design system's
  components via `src/ui`.
- Commit, push and merge only when the user asks. If another session's files turn up in
  `./specs`, move them to that session's folder (or ask), don't commit or revert them.
- Specs are excluded from Tailwind scanning and from page reloads, so saving one never
  reloads the canvas.
