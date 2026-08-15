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
   - GitHub URL → the tool does a real `git clone` into `./repos/<slug>`.
   - Local path → nothing is cloned or copied. The folder is read exactly
     where it already lives on disk, wherever that is — it is not owned by
     this tool and can move freely as long as you re-point the tool at its
     new location (`repo.localPath` in the render-config; see below).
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

### GitHub clone vs. local folder

Every path in a render-config (`aliases`, `theme.cssEntry`, `components[].file`)
is relative to the design system's **root**, resolved by
`designSystemRoot()` in `vite-plugins/workspace/generate.mjs` — the one
place that decides what that root is:
- `repo.localPath` set → that path, verbatim, wherever it is on disk.
- otherwise → `./repos/<repo.slug>/`, the app-managed clone location.

A local folder can live entirely outside this project (a sibling directory,
anywhere on the filesystem) — Vite's default `server.fs.allow` only covers
the project/workspace root, so `vite.config.ts` explicitly widens it to
include the active design system's root when it isn't already inside that
boundary. Without this, a local design system's files would 403 even though
`resolve.alias` correctly points at them.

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
├── repos/<slug>/                real git clones ONLY — gitignored, not part of this repo
│                                 (a local-folder import lives wherever you put it, not here)
├── render-configs/<slug>.json   one per imported design system — gitignored, machine-local
├── workspace.json               which design system is active per role, + app.localPath — gitignored
│                                 (the Open PR target — a real, separate app clone, not stored here)
├── specs/                       *.json spec files — this IS the canvas content
├── src/ds/generated.js          AUTO-GENERATED real imports from the active repo (gitignored)
├── src/ds/generated.d.ts        hand-written type shim — see comment in the file for why
├── src/ds/sources.css           AUTO-GENERATED @source/@import for Tailwind (gitignored)
├── vite-plugins/workspace/      clone, watch, install, generate, restart, the two API endpoints
├── vite-plugins/exportApi.ts    Open PR endpoint (unchanged by this pass)
└── src/routes/GuidedSetup.tsx   the checklist UI shown until a design system is ready
```

`./repos` and `./render-configs` are gitignored (machine-local, not part of
this tool's own repo) but **not** invisible to tooling — Tailwind v4's
automatic class scanner *does* skip gitignored paths by default, which is
why `src/ds/sources.css` explicitly `@source`s into the active clone; Vite's
own file watcher does not care about `.gitignore` at all.

## Quickstart

```bash
npm install
npm run dev
```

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
`app.localPath` in `workspace.json` — a real, separate local clone, not
owned or cloned by this tool (same contract as a local-folder design
system; there's no bundled fallback app). Push + actual PR only if
`GITHUB_TOKEN` is set and that repo has a remote.

## The render-config schema

```jsonc
{
  "$schema": "design-canvas/render-config@1",
  "role": "design-system",
  "repo": { "url": "https://github.com/owner/repo", "slug": "owner-repo" },

  "install": { "cwd": "<dir relative to repo root, or \"\">", "command": "<exact command>" },
  "build": { "cwd": "<optional>", "command": "<optional>" },

  "aliases": { "<import specifier used inside the files>": "<real path relative to repo root>" },
  "theme": { "cssEntry": "<real path to a theme/tokens CSS file, if any>" },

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
  `designSystem` slug; importing a new repo replaces it (old clones are left
  on disk, not deleted).
- **No variants yet** (see above) — bare no-props rendering only.
- **`Open PR`'s import line is a placeholder.** `serializeSpecToJSX` writes
  `import { X } from "<repo label>"`, which isn't a real resolvable
  specifier for a consuming app anymore (there's no npm package backing a
  cloned repo's components). Real fix is follow-up work tied to the App role.
