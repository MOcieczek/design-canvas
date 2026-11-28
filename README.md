# Design Canvas

A local tool for exploring app-view designs composed entirely from a design
system, then shipping a chosen design as a PR.

Every view on the canvas is a JSON **spec** — a tree of `{ component, props,
children }` nodes that can only name components the linked design system
actually exports. The canvas renders spec → real components; export
serializes spec → JSX. There's no path for a view to be built from anything
else, so "composed only from the design system" holds by construction.

## How a design system gets in here

There's no manual setup step anymore. The loop is:

1. **You** paste either a GitHub repo URL (+ optionally a personal access
   token) or an absolute local folder path into the tool.
   - GitHub URL → the tool does a real `git clone` into `./repos/<slug>` and records that
     path in `workspace.json` as `designSystem.path` (the clone location is a write-time
     choice; nothing re-derives it afterwards).
   - Local path → nothing is cloned or copied. The folder is read exactly
     where it already lives on disk, wherever that is — it is not owned by
     this tool and can move freely as long as you re-point the tool at its
     new location (`designSystem.path` in `workspace.json`; see below).
2. **Claude Code** (a separate session you run yourself, in this same
   workspace) explores the source and writes a **render-config** —
   `./render-configs/<slug>.json` — describing how to read it: where the
   real components live, what install/build steps they need, any import
   aliases used inside them, a real theme CSS file if one exists, and the
   list of components to expose.
3. **The tool** watches `./render-configs/` for that file. The moment it
   appears (or changes), it runs the declared install/build step, regenerates
   its Vite wiring from the config, and restarts its own dev server to pick
   up new `resolve.alias`/`server.fs.allow` entries. No page you have to
   babysit — it just starts rendering.

The web app never inspects the source to guess its structure — it only ever
reads the render-config. All per-repo intelligence (where do components
live, what do they need) is Claude Code's job, done once per source,
external to this tool's own code.

### Where things live: `workspace.json` is the one source

Every location the tool uses is declared once, in `workspace.json` at the tool
root. The committed one points at the Skeptic DS in `~/skeptic-ds`. Nothing else decides where the design system
or the app are — no `repos/<slug>` convention, no paths in the render-config.

```jsonc
{
  "name": "scape",                       // the client this workspace is for
  "designSystem": {
    "path": "/abs/path/to/design-system", // read in place — never copied or owned
    "renderConfig": "render-configs/x.json", // HOW to read it (relative to the tool root)
    "package": "scape-ds",               // the name an app imports it as
    "url": "https://github.com/…"        // optional provenance only
  },
  "app": {
    "path": "/abs/path/to/app",          // Open PR target, and the app we keep linked
    "screensDir": "src/screens"          // optional (default shown)
  }
}
```

`vite-plugins/workspace/config.mjs` is the only module that reads this file;
everything else (`generate.mjs`, the workspace plugin, `exportApi.ts`,
`vite.config.ts`) receives the resolved result. The tool root is passed
explicitly from `vite.config.ts`, so where the dev server is launched from
can't change which workspace is read. A missing or invalid path fails with a
message naming the key. Later this file can become a list of clients with one
active; consumers only ever see the resolved active entry, so none change.

Because the design system can live anywhere on disk (outside Vite's default
`server.fs.allow`), `vite.config.ts` widens `fs.allow` to `designSystem.path`.

### The app and the canvas read the same design system

The canvas reads `designSystem.path` directly. The app gets the same folder
through a `file:` dependency on it (a symlink in the app's `node_modules`), and
its Vite config resolves the package from that folder's **source** (found by
following the symlink — no path hardcoded) with `react`/`react-dom` deduped. So
an edit to the design system shows up in both at once, and they can't land on
different versions. `npm run link-app` applies the link (edits the app's
`package.json` + installs); the status endpoint and dev-server boot report
drift (`appLink`) but never change the app implicitly. Exported code imports
the design system by `designSystem.package`, never by a folder path.

### The render-config is a read-instruction, not a translation

Component files are never copied, rewritten, or normalized. The config tells
Vite how to resolve the *real* files in place (aliases, a theme CSS
`@import`, install/build commands) — what renders is the actual cloned
source, unmodified. Compare this to the tool's own history: the first
working version of this (shadcn/ui) was hand-vendored — files copied out of
a clone with import paths manually edited. That was explicitly the thing
being replaced. If you ever see this tool copying component source
somewhere, that's a bug against this rule, not a feature.

## Layout

```
design-canvas/                 this tool (Vite + React + TS + Tailwind)
├── repos/<slug>/                where the git-clone import puts a clone — gitignored; only an
│                                 explicit designSystem.path points here, never a convention
├── render-configs/<slug>.json   one per imported design system — gitignored, except skeptic-ds.json
├── workspace.json               THE one place locations live (design system + app)
├── specs/                       *.json spec files — this IS the canvas content
├── src/ds/generated.js          AUTO-GENERATED real imports from the active repo (gitignored)
├── src/ds/generated.d.ts        hand-written type shim — see comment in the file for why
├── src/ds/sources.css           AUTO-GENERATED @source/@import for Tailwind (gitignored)
├── vite-plugins/workspace/      clone, watch, install, generate, restart, the two API endpoints
├── vite-plugins/exportApi.ts    Open PR endpoint (unchanged by this pass)
└── src/routes/GuidedSetup.tsx   the checklist UI shown until a design system is ready
```

`./repos` and `./render-configs` (bar `skeptic-ds.json`) are gitignored (machine-local, not
part of this tool's own repo) but **not** invisible to tooling — Tailwind v4's
automatic class scanner *does* skip gitignored paths by default, which is
why `src/ds/sources.css` explicitly `@source`s into the active clone; Vite's
own file watcher does not care about `.gitignore` at all.

## Quickstart

On a new computer:

```bash
git clone https://github.com/MOcieczek/design-canvas.git ~/design-canvas
```

```bash
cd ~/design-canvas && npm run setup
```

```bash
npm run dev
```

`npm run setup` (`scripts/setup.mjs`) fetches what the canvas reads and isn't in this repo, then
installs it: first the canvas's own packages (`npm ci --include=dev`), then the design system's
(`npx --yes pnpm@<version> install --frozen-lockfile`, with the version from `packageManager` in its
`package.json`). It leaves any folder that already exists alone, so it is safe to run again; if a
step fails, it says which one and what to run next:

| Folder | What it is |
|---|---|
| `~/skeptic-ds` | the design system `workspace.json` points at (required) |
| `~/canvas-screens` | screens for the Skeptic DS and Compose test projects |
| `~/brand-canvas` | the Brand app and Agency workspace screens (branch `designer-canvas-app`) |
| `./projects.json` | the project list, copied from `projects.example.json` |

It needs Node and git signed in to GitHub (the repos are private). It doesn't need corepack or a
global pnpm: pnpm comes through `npx`, and the canvas uses the same command
(`render-configs/skeptic-ds.json`, `install`) to install the design system each time it starts. Frame positions
(`.canvas-state/`) stay on each computer. Screens travel through git: commit and push them where
you made them, and pull on the other computer.

On a machine that is already set up, `npm install` and `npm run dev` are enough.

Opens with two tabs:

- **Canvas** (default) — pannable board of spec cards, each a resizable
  frame (drag the corner handle, like a Figma artboard) rendering a spec
  live. Drag the label pill to move a card; drag empty canvas to pan; select
  a card and press Delete/Backspace to remove its spec file (guarded so it
  won't fire while typing in a rendered form field — real `Input`s render on
  the canvas). Frame size and position live in `localStorage`, separate from
  the spec files.
- **Design System** — if nothing's imported yet (or setup isn't finished),
  shows the guided import checklist. Once ready: a left nav of every
  component discovered (see "Component discovery" below), each rendered
  bare (no props) — variants aren't wired up yet, see below.

Click a card on the Canvas to select it, then **Open PR** serializes its
spec to JSX and commits it to a new branch in the app repo pointed to by
`app.path` in `workspace.json` — a real, separate local clone, not
owned or cloned by this tool (same contract as a local-folder design
system; there's no bundled fallback app). Push + actual PR only if
`GITHUB_TOKEN` is set and that repo has a remote.

## Writing screens for the canvas

A screen is a JSON file; any session can add one without changing the tool. `./specs` holds
only the canvas's own test screens (Dashboard, Design canvas). A session's screens live in its
own folder, which it opens with `CANVAS_SPECS=<folder> PORT=<port> npm run dev`: that canvas
then shows only that folder. See **[docs/authoring-specs.md](docs/authoring-specs.md)** for the
format, how to show overlays open, content and token rules, and how to check a spec.
`scripts/author-specs/` has Python helpers and a worked example (Dashboard, Modal, Popover).

## Projects: switching between screens folders

The select at the top left of the canvas switches between **projects**: the canvas's own test
screens plus every folder listed in `./projects.json` (local, git-ignored; `npm run setup` starts it
from `projects.example.json`):

```json
{ "projects": [ { "name": "Skeptic DS", "specs": "~/canvas-screens/skeptic-ds" },
                { "name": "Brand app", "specs": "~/brand-canvas/designs/wip/client-portal" } ] }
```

Each tab remembers its own project and reloads when you switch. Frame positions, pan and zoom
are kept per project on the server (`.canvas-state/<project>.json`, git-ignored), so they
survive a different port, another browser or cleared site data. The design system stays the one in `workspace.json`. Screens are
read from and written to the project's folder (new ones to its first folder); nothing is
written to another project's. A canvas started with `CANVAS_SPECS=<folder>` opens on that
folder (it is listed in the switcher too). The switcher is hidden when there is only one project.

## Built-in showcase screens

Every design system gets the same four desktop product pages on the Canvas — a
mail Inbox, a Log in page, an infinite-canvas editor (floating project picker,
actions and toolbar over a light-grey surface, with two artboards on it) and an
Account settings page — so it can be judged on realistic layouts without
authoring anything. Between them they use as much of a typical design system as
possible: tabs, chips, search, text fields, rich text, switches, radios, a date
picker, a dropzone, tooltips, selects and the usual actions. They're a feature of the canvas, not of any design system:
`src/showcase/screens.ts` describes them in generic **roles** (Stack, Heading,
Text, Button, Badge, Input, …) and `src/showcase/resolve.ts` resolves them
against whichever design system is active. They always appear first, can't be
deleted, and aren't files in `./specs` (which holds your own frames).

- **Components:** each role maps to the design-system component of the same name
  with the same props. Where a design system differs, its render-config can
  carry a `showcase` block (role → component / prop renames / value maps; see
  `ShowcaseRoleMapping` in `src/workspace/types.ts`). A role the design system
  doesn't have shows as an "unknown component" marker, deliberately — it tells
  you the design system has a gap. A few richer roles first fall back to a more
  basic one (Chip → Badge, Search/TextField → Input, RichTextarea → Textarea,
  Switch → Checkbox) before that happens.
- **Composition rules:** the screens follow a design system's own composition
  guide where it has one (Skeptic DS's `COMPOSITION.md`): the app header
  layout, which overlay for which job (a Modal for one task, a Drawer for tabs
  plus sections, a Popover for an anchored picker), and floating surfaces on
  the overlay elevation. A real Drawer/Modal is portaled *into* the frame
  (`{ "$frame": true }` as its Portal `container`) so it opens inside the
  artboard instead of over the whole canvas.
- **Slots:** a prop whose value is an element (a Chip's `leadingIcon`, a
  tooltip trigger's `render`) is written `{ "$node": <node> }` in a spec, and
  icons come from the canvas's own small `Glyph` svg set drawn inside the design
  system's `Icon` component.
- **Spacing:** the screens ask for plain px; each value is snapped to the
  nearest token in the design system's own spacing scale (every `--*space-<n>`
  in its theme CSS). With no such scale it falls back to Tailwind's `--spacing`.
- **Layout and surfaces:** `Stack` uses the design system's Stack if it has one,
  otherwise a canvas-owned flex container that draws nothing itself. The editor
  screen's `Surface` role (grey canvas / floating panel) falls back to a neutral
  canvas-owned one unless the render-config maps it onto the design system's own
  tokens.
- **No colors or borders** in the screens; dividers are `Separator`.

## The render-config schema

```jsonc
{
  "$schema": "design-canvas/render-config@1",
  "role": "design-system",

  "install": { "cwd": "<dir relative to repo root, or \"\">", "command": "<exact command>" },
  "build": { "cwd": "<optional>", "command": "<optional>" },

  "aliases": { "<import specifier used inside the files>": "<real path relative to repo root>" },
  "theme": {
    "cssEntry": "<real path to a theme/tokens CSS file, if any>",
    "stylesheets": ["<optional: more real CSS files to load after it, in order>"],
    "tokenSource": "<optional: where colour tokens can be edited — see \"Swapping colour tokens\">"
  },

  "entryPoint": "<real path to the source entry file, e.g. src/index.ts>"
  // OR, if there's no real entry point (e.g. shadcn/ui — every component is
  // its own standalone file, no barrel):
  // "components": [
  //   { "name": "Button", "file": "<path relative to repo root>", "export": "Button" }
  // ]
}
```

`install`/`build`/`aliases`/`theme` are all optional — omit what a given repo
doesn't need. Use exactly one of `entryPoint`/`components`.
`vite-plugins/workspace/instructions.ts` builds the exact prompt surfaced in
the guided-setup UI for Claude Code to follow; that file is the authoritative
spec for what a render-config should contain, kept in sync with this schema
by hand.

### Component discovery

Two mechanisms, picked per render-config:
- **`entryPoint`** (preferred) — the design system's real package entry
  point (what `package.json`'s `main`/`exports["."]` conceptually resolves
  to; the real TS/JS source, not a built `dist/` output). `generated.js`
  imports it as a whole namespace; `src/ds/registry.ts` classifies its real,
  executed exports at runtime — a real component (`forwardRef`/`memo`/plain
  function, checked via React's own `$$typeof` markers) is kept under its
  export name; a plain object containing component values (a compound
  export like `Field = { Root, Label, ... }`) is expanded to
  `${ExportName}${MemberKey}` (`Field.Root` → `"FieldRoot"`); type-only
  exports are automatically absent at runtime; exports named `use[A-Z]…`
  (hooks) are excluded by convention. A component newly added to the design
  system's exports appears with no render-config edit — nothing to keep in
  sync.
- **`components[]`** (fallback) — the original hand-maintained list, for
  design systems with no real entry point to derive from (shadcn/ui: every
  component is its own standalone file, meant to be imported directly, no
  barrel). Still fully supported, not deprecated — `entryPoint` just isn't
  applicable to every design system's packaging style.

Either way, `compositions` (demo trees for compound families whose parts
need an ancestor to render meaningfully) stays hand-authored — it can't be
derived from exports, only from actually knowing how a family is meant to
nest.

**Variants are deliberately not in scope yet.** Every component renders with
no props for now (`getVariants()` in `src/ds/registry.ts` always returns
`[]`, sourced from a `variants` field the type already reserves but nothing
populates). The shape exists so a variant source can be added later without
reworking the registry or the Design System tab — see the comment on
`RenderConfig.variants` in `src/workspace/types.ts`.

## What actually proving this against shadcn/ui surfaced

Wiring up `github.com/shadcn-ui/ui` for real (a full `git clone`, not the
old hand-vendored copy) is what this mechanism was built and tested against.
It surfaced problems that are real for *any* design system this loop is
pointed at, not shadcn-specific:

- **`tsc -b` follows imports transitively**, regardless of `include`/
  `exclude` — so a `.ts` bridge file importing straight into a cloned repo
  makes TypeScript try to type-check that repo's own source as part of THIS
  project. Any repo with its own `node_modules` (its own `@types/react`) hits
  duplicate-type errors this way. Fixed by generating `src/ds/generated.js`
  as **plain JS**, paired with a **hand-written** `src/ds/generated.d.ts` —
  since `allowJs` is off, tsc uses the `.d.ts` for types and never opens the
  `.js` file or follows its real imports. Vite/esbuild, which actually needs
  to run the file, doesn't care about any of this.
- **Vite alias matching takes the first match, not the most specific one.**
  `computeAliases()`'s output has to be spread into `resolve.alias` *before*
  `'@': './src'` — otherwise the generic `@` alias shadows every
  render-config-declared `@/...` alias.
- **A pnpm/yarn workspace's `workspace:*` protocol deps break plain
  `npm install`** outright (`EUNSUPPORTEDPROTOCOL`), even for a single
  targeted package install that never touches the workspace-linked deps.
  Check `packageManager`/lockfile before deciding the install command.
- **A repo's own "theme" CSS file can have broken transitive imports**
  unrelated to the tokens you actually want (shadcn's `globals.css` pulls in
  an unbuilt CLI package's CSS export). The fix stayed inside the contract —
  `aliases` can redirect a broken import specifier at a different real file
  in the same repo, same as any other alias — no forking, no hand-copying
  tokens out.
- **A stale in-memory status can drift from what's on disk.** The workspace
  plugin's setup status is only *pushed* forward by specific watcher events;
  if a render-config disappears through a path the watcher wasn't listening
  to (this was hit by manually `mv`-ing a config out from under a running
  server while testing), the status endpoint could keep reporting `"ready"`
  after the fact. Fixed by listening for `unlink` too, and by never trusting
  the cached status when the status endpoint can see there's no config file
  for the active slug.

## Scope of this pass

- **Design-system role only.** The App role/tab is intentionally untouched —
  no reference case to design its render-config shape against yet.
- **One active design system at a time.** `workspace.json` holds a single
  `designSystem`; importing a new repo replaces it (old clones are left
  on disk, not deleted).
- **No variants yet** (see above) — bare no-props rendering only.
- **`Open PR`'s import line is a placeholder.** `serializeSpecToJSX` writes
  `import { X } from "<repo label>"`, which isn't a real resolvable
  specifier for a consuming app anymore (there's no npm package backing a
  cloned repo's components). Real fix is follow-up work tied to the App role.

## The tool's own interface is built from the active design system

The top bar (Tabs), the Design System sidebar (Buttons, Text, Separator), the
frame headers (Stack, Text, icon Button, Tooltip) and the delete confirmation
(Modal) are the **active design system's own components**, so the canvas is a
live test of it: restyle a component and the tool changes with it. Chrome code
imports from `src/ui/index.tsx`, which resolves each name from the same registry
the Design System tab uses and falls back to a plain element when the design
system has no such component. The remaining shell styling (`@theme` in
`src/index.css`) is re-pointed at the design system's tokens (`--sk-*` for
Skeptic DS), each with a neutral fallback.

## Edit mode: inspect, edit, swap, delete

Frames are ordinary spec files in `./specs` — the example screens too (seeded
once on first run, or with "Add example screens"; they're resolved against the
design system active at that moment). Turn on **Edit** in the top bar and click
any component in a frame: the inspector shows what it is and offers
- **Delete** it,
- **swap** it for another component (props the new one doesn't take are dropped,
  and it says which),
- change its **options** (variant, size, booleans, text — read from the design
  system's `*.meta.ts` via the render-config's `meta` glob),
- swap an **icon** from the design system's own icon library (`icons`).
Undo/redo with Cmd/Ctrl+Z; edits save straight back to the spec file. Icons are
referenced as `icon:<Export>` in a spec and exported as imports from the icon
package. Spec files are excluded from Tailwind's source scan (`@source not`), so
saving one doesn't reload the page.

## Following the design system's visual references

The example screens and the tool's own interface follow the design system's
composition guide and its `visual-references/` screenshots, where it has them
(Skeptic DS: `COMPOSITION.md` and `visual-references/`): a 64px header on the
page background with the content on a white sheet rounded at the top; 672px
content columns; a thumbnail-led list row with no gaps between rows; flat
bordered cards (never shadowed) on the sheet; floating panels on the overlay
elevation; section labels with their divider underneath; far-apart sections and
a heading close to its content. The Inspector is the design system's floating
Drawer (inset, no backdrop, non-blocking).

## Sketch a screen, then have Claude compose it

The inspector edits the design system's options for the selected component (a part of a
compound component edits its Root's options, e.g. a Thumbnail's size) and, under *Other
properties*, every other prop on it: a Select's placeholder and option labels, a Thumbnail
image's source. `aria-*` props sit in a closed *Accessibility* section at the bottom. A Button
takes an icon on either side of its text, or is icon-only. An Image or Thumbnail takes an
uploaded picture, saved to `public/uploads/` in the screen's folder. An Avatar also has a
*variant*: fallback initials or with photo. A list of option values names the one the component
uses by itself and marks it *Default*. On a sketch, an item given a width or height fills it. Colour, radius, typography and spacing are set from the design
system's tokens (the lists come from the render-config's `tokenSource`, including its `scales`).
A field shows the token in effect, marked *Default* when it is the one the design system's own
CSS gives the component; choosing the default removes the override. **Shadow** offers the
design system's shadow tokens (`tokenSource.scales.shadow` in the render-config), and *None*
takes away one the component has by itself. An option is set on the part that takes it, found from the
selection (a Drawer's `variant` is on its Popup, whichever part you've selected), so a variant
can be switched from anywhere inside the component. Switching a Drawer between `edge` and
`floating` also adds or removes its backdrop, as the design system's rules require.

The mode toggle at the top right has two modes: **Play** (play) and **Edit** (pen). Edit
selects components and opens the inspector, and on the canvas adds a component panel on
the left:

- A selected component has resize handles: drag a corner or an edge, with **Shift** to keep
  proportions, **Alt/Option** to resize from the centre and **Esc** to cancel; double-click a
  handle to give that dimension back to the component. A placed item on a sketch gets a size and
  position; a component in a layout gets a fixed `width` / `height`.
- **New screen** makes an empty, desktop-sized *sketch* frame and zooms to it.
- Each tile is one of the design system's components rendered small (its own
  default example, or the default variant of a plain text component). Drag a
  tile onto a sketch frame to place it; drag a placed component to move it. The
  inspector (right) edits its variant, size and other options, plus its width and
  height on the sketch. In Edit mode the **Delete** key removes the
  selected component; Cmd/Ctrl+Z undoes.
- **Cmd/Ctrl+C** copies the selected component (with everything inside it) from
  any frame; select a sketch frame and **Cmd/Ctrl+V** pastes it there at the
  exact position and size it has on its original screen. Pasting back into the
  frame it came from offsets each copy by 16px so it doesn't hide the original.
  Selecting a *part* of a compound component (a Thumbnail's Image, a Select's Trigger)
  copies the whole component it belongs to, since a part can't render on its own. A
  notice says what was copied or pasted, or why nothing happened. The clipboard is shared
  by every project and canvas on this machine, so you can copy in one project and paste in another.
- A popup component (Modal, Drawer, Popover, Menu, Select…) drops in **open, inside the
  screen**, so you can see and edit the popup itself, not just its trigger.
- A compound component (Select, Tabs, Form…) drops in as its default example,
  read from the design system's example code into a spec tree; one that can't be
  read that way falls back to a render-config composition, then to the bare
  component. Overlays (Modal, Drawer, Popover, Toast, Tooltip) show as an icon.
- A sketch frame's top-level children carry a draft `sketch` position
  (`{ x, y, width?, height? }`, px from the frame's top-left). That's metadata
  for rough placement, not styling; a sketch can't be exported as it is.
- **Compose** (the button on a sketch frame's header) logs a request to
  `compose-requests.jsonl` (git-ignored) for a Claude session watching that file,
  and copies the same instructions to the clipboard. The composed screen is
  written as a new frame, "<name> (composed)", so the sketch stays editable.

## Swapping colour tokens

Colours are changed with the design system's own tokens, never raw values.

- **On a canvas frame** (Edit mode): the inspector's *Colour*
  section sets a component's background, text or border colour from a token
  picker (semantic tokens first, then the scale). The choice is stored on that
  one component as `style: { background: "var(--sk-color-primary)" }`, so it keeps
  following the token.
- **On the Design System page** (View / Edit toggle, top right): in Edit
  mode, point at a component and click it. The panel lists the colour tokens the
  design system's CSS applies to it (found by reading the matching rules from its
  stylesheets). Re-pointing one, say `primary` from gray-900 to another scale
  colour, **rewrites the alias in the design system's token source and runs its
  token build**, so every component that uses the token changes, live. The
  *Colors* page lists the semantic tokens and the scale; click a swatch in
  Edit mode to edit that token directly.

That second part writes into the design system's repo (one line in its
`semantic/color.<theme>.json`, for the theme currently showing), so review and
commit it there. The tool needs to know where the token source is; add it to the
render-config's `theme`:

```json
"tokenSource": {
  "dir": "packages/tokens",
  "build": "node build-tokens.mjs",
  "prefix": "sk",
  "primitives": ["src/core/color.json", "src/brand/color.json"],
  "semantic": { "light": "semantic/color.light.json", "dark": "semantic/color.dark.json" }
}
```

`dir` is relative to the design system's root, `primitives` are the files that
define the colour scale, `semantic` the per-theme files whose values alias into
it, `prefix` the CSS variable prefix (`--sk-…`), and `build` the command that
regenerates its CSS. Without `tokenSource` the colour controls simply don't appear.
