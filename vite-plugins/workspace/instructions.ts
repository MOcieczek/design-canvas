export function buildHandoffInstructions(opts: {
  /** render-config path exactly as workspace.json declares it. */
  renderConfigPath: string;
} & (
  | { isLocal: true; location: string }
  | { isLocal: false; location: string; repoUrl: string }
)): string {
  const intro = opts.isLocal
    ? `Design Canvas is pointed at the local folder ${opts.location} (a tool called Design Canvas — this folder is NOT owned or copied by it, just read in place, wherever it actually lives on disk; its location is recorded in workspace.json, not in the render-config). Design Canvas renders design-system components by reading a "render-config" JSON file — it never inspects the folder's source itself, so please write the config carefully and precisely.`
    : `I've cloned ${opts.repoUrl} into ${opts.location} (inside a tool called Design Canvas). Design Canvas renders design-system components by reading a "render-config" JSON file — it never inspects the repo's source itself, so please write the config carefully and precisely.`;

  return `${intro}

Please:
1. Explore ${opts.location} and find where its real, importable UI components live (e.g. a components/ui folder, a packages/*/src library). Prefer components actually meant to be imported by consumers — skip internal/example/test/story files.
2. Check whether it has a real package ENTRY POINT — a single file (what package.json's "main"/"exports['.']" conceptually resolves to — use the real TS/JS SOURCE for that, e.g. "src/index.ts", never a built "dist/..." output) that re-exports everything a consumer would import. If it has one, prefer that (see "entryPoint" below) over listing components by hand — the canvas derives the showcase list from its real exports automatically, so newly-exported components show up with no render-config edit. Some design systems (e.g. shadcn/ui) have NO such file — every component is its own standalone file meant to be imported directly. For those, use "components" instead (see below) — it's a fully supported fallback, not deprecated.
3. Work out what's needed to import things AS-IS, with no copying or rewriting:
   - Any import aliases used INSIDE the component files (e.g. "@/lib/utils") and the real path each resolves to, relative to ${opts.location}.
   - Any install step needed for those components' own dependencies — which directory to run it in, and the exact command (check for a lockfile / packageManager field to pick the right package manager; a pnpm/yarn workspace won't install correctly with plain npm).
   - Any build step, only if the components aren't directly usable as source.
   - A real CSS file with its design tokens/theme, if one exists — and, if the design system ships its component styles as a separate stylesheet that consumers must also import, list it under theme.stylesheets (in the order a consumer imports them; the first, cssEntry, is also what the Theme view reads and watches).
4. If using "components" (no real entry point): enumerate the components meant to be used by consumers. For each: a name, the file it lives in (relative to ${opts.location}), and the exact export to use (a named export, or "default"). Some libraries export compound components as a namespace object (e.g. \`export * as Accordion from './index.parts'\`, used as \`Accordion.Root\`, \`Accordion.Trigger\`) instead of flat named exports — if so, set "export" to the namespace's own export name and add a "member" field naming the property to read off it (e.g. "Root", "Trigger"). Don't skip these components just because they're namespaced. (If using "entryPoint" instead, skip this — compound exports are expanded automatically, e.g. \`Field.Root\` → "FieldRoot".)
5. For any compound family whose parts require an ancestor to render meaningfully (e.g. \`Accordion.Trigger\` throwing without \`Accordion.Root\`) — check the library's own docs/examples for the real composition — write a "compositions" entry: a demo tree of real component names showing how the family actually nests, per the shape below. Give literal "text" to parts that render user-facing content (triggers, labels, panels); leave it out for structural/input slots. Don't guess the nesting — verify it against the library's documented usage. This step is still manual either way — it can't be derived from exports.
6. Write ALL of the above into ${opts.renderConfigPath}. If it has a real entry point:

{
  "$schema": "design-canvas/render-config@1",
  "role": "design-system",
  "install": { "cwd": "<dir relative to ${opts.isLocal ? "the folder" : "repo root"}, or \\"\\" for its root>", "command": "<exact command>" },
  "build": { "cwd": "<optional>", "command": "<optional>" },
  "aliases": { "<import specifier used in the files>": "<real path relative to repo root>" },
  "theme": { "cssEntry": "<real path to a theme/tokens CSS file, if any>", "stylesheets": ["<optional: further real CSS files to load after it, in order>"] },
  "entryPoint": "<real path to the source entry file, e.g. src/index.ts>",
  "compositions": [ ... same shape as below ... ]
}

Otherwise (no real entry point — use "components"):

{
  "$schema": "design-canvas/render-config@1",
  "role": "design-system",
  "install": { "cwd": "<dir relative to ${opts.isLocal ? "the folder" : "repo root"}, or \\"\\" for its root>", "command": "<exact command>" },
  "build": { "cwd": "<optional>", "command": "<optional>" },
  "aliases": { "<import specifier used in the files>": "<real path relative to repo root>" },
  "theme": { "cssEntry": "<real path to a theme/tokens CSS file, if any>", "stylesheets": ["<optional: further real CSS files to load after it, in order>"] },
  "components": [
    { "name": "Button", "file": "<path relative to repo root>", "export": "Button" },
    { "name": "AccordionRoot", "file": "<path>", "export": "Accordion", "member": "Root" }
  ],
  "compositions": [
    {
      "name": "Accordion",
      "root": {
        "component": "AccordionRoot",
        "children": [
          { "component": "AccordionItem", "children": [
            { "component": "AccordionHeader", "children": [
              { "component": "AccordionTrigger", "text": "<demo trigger text>" }
            ] },
            { "component": "AccordionPanel", "text": "<demo panel text>" }
          ] }
        ]
      }
    }
  ]
}

7. Showcase mapping (only if needed). The canvas always renders two built-in product screens (an Inbox and a Log in page) on every design system. They're written in generic roles — Stack, Heading, Text, Button, Badge, Input, Textarea, Checkbox, Separator, ToggleGroup, Toggle, Form, FieldRoot, FieldLabel, FieldControl, FieldItem, IconButton, Icon, Avatar, Surface, the Select parts (SelectRoot … SelectItemText), and — if it has overlays — the Drawer, Modal and Popover parts (Drawer: Root, Trigger, Portal, Backdrop, Popup, Title, Close) — and each role resolves to the component of the same name with the same props. If this design system names or parameterizes any of them differently (e.g. it folded IconButton into Button as an icon-only mode — map IconButton to Button with fixedProps {"icon": true}; its Button sizes are "default"/"sm"/"lg" instead of "sm"/"md"/"lg", or its Text component is called "Typography"), add a "showcase" block to the render-config remapping just those roles:
   "showcase": { "<Role>": { "component": "<its component name>", "fixedProps": { ... }, "props": { "<canonical prop>": { "prop": "<its prop name>", "values": { "<canonical value>": "<its value, or null to drop the prop>" } } } } }
   Canonical props: Button/variant default|secondary|outline|ghost, Button/size sm|md|lg, Text/variant body|muted|subtle, Text/size xs-xl, Text/weight normal|medium|semibold, Heading/level 1-6, Heading/size 1-4, Badge/variant tag, Badge/color gray|red|green|blue|purple, Stack/direction row|column, Separator/orientation, IconButton/label (its accessible name), Surface/tone canvas|page|sheet|plain|card|floating|toolbar|pill (canvas = a light-grey editor canvas; page = the app's background behind its header; sheet = the white content canvas below the header, rounded at the top; plain = a flat surface fill; card = a flat bordered card with no shadow; floating = a floating panel; toolbar/pill = a compact floating bar; follow the design system's own composition/elevation rules when it has them, e.g. its overlay shadow and radius tokens — map it onto this design system's own background/border/shadow tokens via a style value map if it has no surface component, e.g. "Surface": { "component": "Stack", "props": { "tone": { "prop": "style", "values": { "canvas": { "background": "var(--…)" }, "floating": { … }, "toolbar": { … } } } } }; unmapped, the canvas draws a neutral grey/white one). Icon/size sm|md|lg (it wraps a canvas-drawn svg; unmapped, the canvas draws a plain sized box). Thumbnail/size sm|md|lg|xl and shape square|circle (a logo/avatar tile; its ThumbnailFallback child holds initials or an icon — map Thumbnail to the design system's thumbnail/avatar root). Avatar has no canonical props (children are initials); map it to this design system's avatar, or to a circular button if it has none. Skip this step if the names and values already match; a role the design system genuinely lacks is left unmapped and shows up as "unknown" on the canvas, which is the right signal.

8. Inspector data (optional, but it is what makes the canvas's edit mode useful). Add:
   - "meta": a glob (relative to ${opts.location}) of the design system's component metadata modules (e.g. "packages/ui/src/components/**/*.meta.ts"). Each exports a \`meta\` object with \`name\`, \`description\` and \`props\`: an array of allowed values for an enumerated prop (\`variant: ["default", "ghost"]\`), or a short type string ("boolean…", "string…", "ReactNode" for an icon slot). The inspector turns these into dropdowns and switches.
   - "icons": { "package": "<its icon library, e.g. iconoir-react>", "resolveFrom": "<a folder under ${opts.location} whose node_modules holds it>", "names": { "chevron-down": "<that library's export name>", ... } } — so the canvas uses the design system's real icons (the example screens ask for neutral names like chevron-down, settings, search, user, mail, lock, calendar, plus, star, archive, trash, reply, bell, share, close, cursor, pencil, square, text) and an icon picker lists the whole library.

Rules:
- Do not create a new package.json, do not copy component files anywhere, and do not edit any file inside ${opts.location}. The tool renders the real, unmodified files — that's the whole point.
- Use exactly one of "entryPoint" or "components", whichever fits — never both.
- Do NOT put any location in the render-config — no "repo" block, no absolute paths, no slug. Where the design system lives is declared once, in workspace.json; the render-config says only how to READ it (every path in it is relative to that folder).
- Only include "install"/"build"/"aliases"/"theme"/"member"/"compositions" if they're actually needed; omit fields that don't apply rather than leaving them empty.
- Design Canvas is watching for ${opts.renderConfigPath} to appear — as soon as you write it, the tool picks it up automatically (running your install/build step, then rendering).`;
}
