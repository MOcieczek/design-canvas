# Authoring screens for the canvas (spec guide)

For any session that wants to put a screen on the canvas: a design-system session
writing reference screens, an app session sketching a flow, or anything else. You
don't need the canvas session for this; a screen is one JSON file.

The canvas renders a screen as **real components from the active design system**
(today `@skeptic-ds/ui`, read in place from the checkout `workspace.json` points
at). So a spec is only ever a description: which components, in what tree, with
which props and text. The canvas does the rendering, inspecting and editing.

## 0. Where your screens live (and how to open them)

**Your screens belong in your own folder, never in this repo's `./specs`.** `./specs` holds only
the canvas's own test screens (Dashboard, Design canvas); a session's screens live with that
session: its own project folder when it has one (the Primary brand app keeps its screens in
`brand-canvas/designs/wip/client-portal/`), otherwise `~/canvas-screens/<your-session>/` (the
Skeptic DS session uses `~/canvas-screens/skeptic-ds/`). Real client work keeps its real
content: don't rename or re-skin another session's screens.

You open the canvas on your folder with `CANVAS_SPECS`:

```bash
CANVAS_SPECS=~/canvas-screens/skeptic-ds PORT=5174 npm run dev --prefix /Users/monika/design-canvas
```

- That canvas shows **only** the screens in your folder (several folders may be given,
  separated like `PATH`). The canvas's own test screens, and its "Add example screens"
  button, don't appear there.
- New screens (and "New screen" in Create mode) are written to the first folder. Nothing is
  ever written into `./specs`.
- Pick a free port; each canvas keeps its own frame layout per port, and several can run at once.
- Preview configs (`~/.claude/launch.json`) can do the same with `"runtimeExecutable": "env"`
  and `CANVAS_SPECS=…`/`PORT=…` as the first `runtimeArgs`; see the `design-canvas-skeptic-ds` entry.
- Started with no `CANVAS_SPECS`, the canvas shows its own test screens: that's the canvas
  session's default.
- **Projects and the switcher.** The top-left select on the canvas lists every project and
  switches the tab to it (the page reloads, and each project keeps its own pan/zoom/layout).
  A project is a named folder in `projects.json` at the canvas repo root (local, git-ignored):
  `{ "projects": [ { "name": "Brand app", "specs": "~/brand-canvas/designs/wip" } ] }`
  (`specs` may also be a list of folders; new screens go to the first). Add your folder there
  so it appears in the switcher. The canvas's own test screens are always listed.

## 1. The file

One file per screen in your folder, named `<id>.json`:

```json
{
  "id": "reference-dashboard",
  "name": "Reference · Dashboard",
  "frame": { "width": 1280, "height": 800 },
  "root": { "component": "Stack", "props": { "direction": "column" }, "children": [ … ] }
}
```

- `id`: unique, kebab-case, also the file name. `name`: what the frame header shows.
- `frame`: starting size in px (desktop 1280×800 is the norm). It only sets the
  initial size; resizing in the canvas lives elsewhere.
- `root`: one node. For a page, a `Stack` filling the frame (`style.height: "100%"`).
- Write the file and a canvas running on your folder shows it within a second or two. Saving
  over an existing file updates it in place. There is also `POST /api/specs/save` with
  `{ "spec": … }`, which does the same through the dev server (atomic write).
- Never write into the design system's repo from here.

## 2. Nodes

```json
{ "component": "Button", "props": { "variant": "outline", "size": "md" }, "children": "Share" }
```

- `component`: the **design system's export name, flattened**. A compound part written
  `Select.Trigger` in the DS is `SelectTrigger` here; `Thumbnail.Root` is `ThumbnailRoot`.
  Look at `packages/ui/src/index.ts` and each component's `*.meta.ts` (`parts`, `props`,
  `defaultSpec`) in the DS checkout. An unknown name shows an "N unknown" badge on the
  frame header; a component that throws shows "Threw while rendering" in the frame.
- `props`: plain JSON, exactly the props the DS component takes (the enum values in its
  `*.meta.ts`). Event handlers can't be expressed, and aren't needed.
- `children`: a string (text), a list of nodes, or a list that mixes both (an icon then a
  label: `[ {Icon…}, "Share" ]`).
- **Slot props** hold an element: `{ "$node": { …node… } }`. For example Chip's
  `leadingIcon`, or the `render` of a Trigger/Close part: `"render": { "$node": { "component": "Button", … } }`.
- **Icons**: `"component": "icon:NavArrowDown"` is the Iconoir export of that name.
  Put it inside the DS `Icon` (`{ "component": "Icon", "props": { "size": "md" }, "children": [ { "component": "icon:Check" } ] }`),
  or inside a `ThumbnailFallback`/`Button`.
- `style` on any node is a normal style object. **Tokens only**: `var(--sk-space-6)`,
  `var(--sk-color-border-subtle)`, `var(--sk-radius-xl)`, `var(--sk-typography-…)`. No hex,
  no px for spacing/radius/colour (px is fine for structural sizes such as a 672 content
  column, a 64 header, a 40 thumbnail). The `Stack` `gap` prop only takes steps 0–8, so
  for bigger gaps use `style.gap: "var(--sk-space-10)"`.
- Layout comes from `Stack` (`direction`, `align`, `justify`, `gap`, `wrap`); text from
  `Text` (`size` xs–xl, `weight`, `variant` body/muted/subtle/danger) and `Heading`
  (`level`, `size`). Don't use raw HTML elements.

## 3. Overlays (Modal, Drawer, Popover, Tooltip)

An overlay should be shown **open, inside its frame**, with the page behind it:

```json
{
  "component": "ModalRoot",
  "props": { "defaultOpen": true, "modal": false, "disablePointerDismissal": true },
  "children": [
    { "…": "the page behind (Header + content)" },
    { "component": "ModalPortal", "props": { "container": { "$frame": true } },
      "children": [ { "component": "ModalBackdrop" }, { "component": "ModalPopup", "children": [ … ] } ] }
  ]
}
```

- The root of the spec is the overlay's `Root`; the page behind is its first child; the
  `Portal` follows it.
- `"container": { "$frame": true }` points the portal at the frame, so the popup is laid
  out against the frame rather than the browser window.
- `defaultOpen: true`, plus `modal: false` and `disablePointerDismissal: true` for
  Modal/Drawer, keeps it open and the canvas usable. Popover and Tooltip only need
  `defaultOpen: true` (a Popover also needs its Trigger in the page, as the anchor).
- Don't render `…Backdrop` for a non-blocking floating Drawer.

## 4. Layout and content rules

- The design system's own composition rules apply: read `COMPOSITION.md` in the DS
  checkout (shell, rhythm, header, list row, modal/popover/drawer internals) before
  assembling a page. `scripts/author-specs/` encodes several of those recipes.
- Content is invented. Don't copy names, companies or copy from a real product or from
  reference screenshots. Cast for Skeptic screens: business **Skeptic**; people
  **Tomasz Keaton, Aiko Devereux, Priya Nakamura**; customers **Brightwell Ltd,
  Harbor & Finch, Lumen Works**.
- If the DS has no component for something (a chart, a tree, a menu), don't fake it with
  styled boxes: leave an explicit, labelled placeholder and say so.

## 5. Writing specs in code

Hand-writing deep JSON is error-prone. `scripts/author-specs/helpers.py` has small
builders (`node`, `stack`, `text`, `icon`, `thumb`, `button`, `list_row`, `header`,
`canvas`, `page`, `section`, `write_spec`), and `reference-screens.py` is a worked example
(Dashboard, Modal, Popover). Run it with
`CANVAS_SPECS=~/canvas-screens/<you> python3 scripts/author-specs/reference-screens.py`
(the helpers write into the first folder of `CANVAS_SPECS` and refuse to run without it).
Use the helpers or write your own generator in any language; the file format is the contract.

## 6. Check your work

1. `curl localhost:<your port>/api/specs/list` includes your id (`scope` says `external` when
   the canvas is on your folder).
2. Open `http://localhost:<your port>/canvas` and double-click the frame's header to zoom to it. Look for the "N unknown"
   badge and "Threw while rendering".
3. Use **Inspect** (magnifier) to click components: the inspector shows the node, its props
   and its colour tokens. If something isn't a real DS part, it shows there.
4. The canvas edits the same files (inspector changes, copy/paste, delete), so a file you
   generated can be rewritten by someone editing it; regenerate only if you mean to.

## 7. What the canvas won't do for you

- It doesn't know the screen's purpose; it only renders the tree.
- A `sketch` spec (components placed freely by hand in Create mode) is a different thing:
  it holds draft positions and is meant to be *composed* into a real layout. Don't author
  those by hand.
- Hover and focus states can't be shown by a spec; a row whose actions appear on hover
  is shown with them visible on one row, or not at all.
