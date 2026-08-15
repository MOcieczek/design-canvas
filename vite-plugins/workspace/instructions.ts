export function buildHandoffInstructions(opts: {
  slug: string;
  renderConfigPath: string;
} & (
  | { isLocal: true; location: string }
  | { isLocal: false; location: string; repoUrl: string }
)): string {
  const intro = opts.isLocal
    ? `Design Canvas is pointed at the local folder ${opts.location} (a tool called Design Canvas — this folder is NOT owned or copied by it, just read in place, wherever it actually lives on disk). Design Canvas renders design-system components by reading a "render-config" JSON file — it never inspects the folder's source itself, so please write the config carefully and precisely.`
    : `I've cloned ${opts.repoUrl} into ${opts.location} (inside a tool called Design Canvas). Design Canvas renders design-system components by reading a "render-config" JSON file — it never inspects the repo's source itself, so please write the config carefully and precisely.`;

  const repoField = opts.isLocal
    ? `{ "slug": "${opts.slug}", "localPath": "${opts.location}" }`
    : `{ "url": "${opts.repoUrl}", "slug": "${opts.slug}" }`;

  return `${intro}

Please:
1. Explore ${opts.location} and find where its real, importable UI components live (e.g. a components/ui folder, a packages/*/src library). Prefer components actually meant to be imported by consumers — skip internal/example/test/story files.
2. Check whether it has a real package ENTRY POINT — a single file (what package.json's "main"/"exports['.']" conceptually resolves to — use the real TS/JS SOURCE for that, e.g. "src/index.ts", never a built "dist/..." output) that re-exports everything a consumer would import. If it has one, prefer that (see "entryPoint" below) over listing components by hand — the canvas derives the showcase list from its real exports automatically, so newly-exported components show up with no render-config edit. Some design systems (e.g. shadcn/ui) have NO such file — every component is its own standalone file meant to be imported directly. For those, use "components" instead (see below) — it's a fully supported fallback, not deprecated.
3. Work out what's needed to import things AS-IS, with no copying or rewriting:
   - Any import aliases used INSIDE the component files (e.g. "@/lib/utils") and the real path each resolves to, relative to ${opts.location}.
   - Any install step needed for those components' own dependencies — which directory to run it in, and the exact command (check for a lockfile / packageManager field to pick the right package manager; a pnpm/yarn workspace won't install correctly with plain npm).
   - Any build step, only if the components aren't directly usable as source.
   - A real CSS file with its design tokens/theme, if one exists.
4. If using "components" (no real entry point): enumerate the components meant to be used by consumers. For each: a name, the file it lives in (relative to ${opts.location}), and the exact export to use (a named export, or "default"). Some libraries export compound components as a namespace object (e.g. \`export * as Accordion from './index.parts'\`, used as \`Accordion.Root\`, \`Accordion.Trigger\`) instead of flat named exports — if so, set "export" to the namespace's own export name and add a "member" field naming the property to read off it (e.g. "Root", "Trigger"). Don't skip these components just because they're namespaced. (If using "entryPoint" instead, skip this — compound exports are expanded automatically, e.g. \`Field.Root\` → "FieldRoot".)
5. For any compound family whose parts require an ancestor to render meaningfully (e.g. \`Accordion.Trigger\` throwing without \`Accordion.Root\`) — check the library's own docs/examples for the real composition — write a "compositions" entry: a demo tree of real component names showing how the family actually nests, per the shape below. Give literal "text" to parts that render user-facing content (triggers, labels, panels); leave it out for structural/input slots. Don't guess the nesting — verify it against the library's documented usage. This step is still manual either way — it can't be derived from exports.
6. Write ALL of the above into ${opts.renderConfigPath}. If it has a real entry point:

{
  "$schema": "design-canvas/render-config@1",
  "role": "design-system",
  "repo": ${repoField},
  "install": { "cwd": "<dir relative to ${opts.isLocal ? "the folder" : "repo root"}, or \\"\\" for its root>", "command": "<exact command>" },
  "build": { "cwd": "<optional>", "command": "<optional>" },
  "aliases": { "<import specifier used in the files>": "<real path relative to repo root>" },
  "theme": { "cssEntry": "<real path to a theme/tokens CSS file, if any>" },
  "entryPoint": "<real path to the source entry file, e.g. src/index.ts>",
  "compositions": [ ... same shape as below ... ]
}

Otherwise (no real entry point — use "components"):

{
  "$schema": "design-canvas/render-config@1",
  "role": "design-system",
  "repo": ${repoField},
  "install": { "cwd": "<dir relative to ${opts.isLocal ? "the folder" : "repo root"}, or \\"\\" for its root>", "command": "<exact command>" },
  "build": { "cwd": "<optional>", "command": "<optional>" },
  "aliases": { "<import specifier used in the files>": "<real path relative to repo root>" },
  "theme": { "cssEntry": "<real path to a theme/tokens CSS file, if any>" },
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

Rules:
- Do not create a new package.json, do not copy component files anywhere, and do not edit any file inside ${opts.location}. The tool renders the real, unmodified files — that's the whole point.
- Use exactly one of "entryPoint" or "components", whichever fits — never both.
- Only include "install"/"build"/"aliases"/"theme"/"member"/"compositions" if they're actually needed; omit fields that don't apply rather than leaving them empty.
- Design Canvas is watching for ${opts.renderConfigPath} to appear — as soon as you write it, the tool picks it up automatically (running your install/build step, then rendering).`;
}
