// Plain Node ESM (not TS) so it can be called both from vite.config.ts
// (synchronously, at config-eval time, for resolve.alias) and from the
// workspace plugin's file watcher (to regenerate on config changes).
//
// This is the ONLY place that turns a render-config into actual Vite wiring
// (import specifiers, aliases, @source globs). It never reads component
// source to infer anything — every fact about HOW to read the design system
// comes from the render-config; every fact about WHERE it lives comes from
// workspace.json via config.mjs (the render-config carries no locations).
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { readWorkspace, requireDesignSystemPath } from "./config.mjs";

/**
 * Parsed render-config for the workspace, or null if it hasn't been written
 * yet. Throws on a file that's present but unreadable, or that still carries
 * the old `repo` block — a leftover location there would silently become a
 * second answer to "where is the design system".
 */
export function loadRenderConfig(config) {
  const p = config.designSystem.renderConfig;
  if (!existsSync(p)) return null;
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(p, "utf-8"));
  } catch (err) {
    throw new Error(`render-config ${p} is not valid JSON: ${err.message}`);
  }
  if ("repo" in parsed) {
    throw new Error(
      `render-config ${p} still has a "repo" block. Locations live only in workspace.json now — delete "repo" from the render-config.`,
    );
  }
  return parsed;
}

/** Workspace + render-config for the tool root, tolerating "nothing there yet"
 * and bad files (returns nulls) — for callers that must not throw (vite
 * config evaluation, watchers). Callers that should surface the problem use
 * readWorkspace()/loadRenderConfig() directly. */
function activeContext(toolRoot) {
  const { config } = readWorkspace(toolRoot);
  if (!config) return { config: null, renderConfig: null };
  try {
    return { config, renderConfig: loadRenderConfig(config) };
  } catch {
    return { config, renderConfig: null };
  }
}

/** The active design system's root, or null if none is configured. Used by
 * vite.config.ts to widen server.fs.allow — the folder can live anywhere on
 * disk, outside Vite's default allow list. */
export function activeDesignSystemRoot(toolRoot) {
  return readWorkspace(toolRoot).config?.designSystem.path ?? null;
}

/**
 * Absolute directory of the design system's icon library (render-config
 * `icons.package`, e.g. "iconoir-react"), resolved from where the design
 * system itself installed it (`icons.resolveFrom`, relative to its root) — the
 * canvas has no copy of its own, and must render the very same icons. Null if
 * the render-config declares none or it can't be found.
 */
export function resolveIconPackageDir(dsRoot, icons) {
  if (!icons?.package) return null;
  try {
    const from = path.join(dsRoot, icons.resolveFrom ?? "", "package.json");
    const req = createRequire(from);
    // A package's "exports" may hide its package.json — resolve its entry
    // instead and walk up to the folder whose package.json carries its name.
    let dir = path.dirname(req.resolve(icons.package));
    for (let i = 0; i < 8; i++) {
      const pkgFile = path.join(dir, "package.json");
      if (existsSync(pkgFile)) {
        try {
          if (JSON.parse(readFileSync(pkgFile, "utf-8")).name === icons.package) return dir;
        } catch {
          // keep walking
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Config-declared aliases only (e.g. "@/lib/utils") — react/react-dom are
 * NOT included here. They used to be, forced to an absolute path into this
 * app's own node_modules to stop a design system's own install from
 * pulling in a second React copy — but resolve.alias is a GLOBAL Vite
 * option (not per-environment, confirmed straight from Vite's own source:
 * resolveEnvironmentResolveOptions() unconditionally overwrites every
 * environment's alias with the top-level one), and aliasing to an absolute
 * path made the SSR module runner's externalization check
 * (createIsExternal in vite/dist/node/chunks/node.js — only ever
 * externalizes a bare, unresolved specifier, never a path) always fail,
 * forcing it to try to transform-and-run react's real CommonJS entry as
 * ESM ("module is not defined"). See vite.config.ts's `resolve.dedupe`
 * for the actual fix — it solves the same "one React copy" problem without
 * rewriting the specifier, so SSR's externalization still sees a bare
 * "react"/"react-dom" it can correctly hand to Node's own require().
 */
export function computeAliases(toolRoot) {
  const aliases = {};
  const { config, renderConfig } = activeContext(toolRoot);
  if (config && renderConfig?.aliases) {
    for (const [specifier, rel] of Object.entries(renderConfig.aliases)) {
      aliases[specifier] = path.join(config.designSystem.path, rel);
    }
  }
  // The design system's icon library lives in the design system's own
  // node_modules; alias the bare specifier to that real directory so the
  // generated module can import it.
  if (config && renderConfig?.icons?.package) {
    const dir = resolveIconPackageDir(config.designSystem.path, renderConfig.icons);
    if (dir) aliases[renderConfig.icons.package] = dir;
  }
  return aliases;
}

function relFromGeneratedDir(toolRoot, dsRoot, relPath) {
  const abs = path.join(dsRoot, relPath);
  const fromDir = path.join(toolRoot, "src", "ds");
  let rel = path.relative(fromDir, abs).split(path.sep).join("/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}

/** Absolute path to the active design system's theme CSS file, or null. Lets
 * the workspace plugin know exactly which file to watch for the Theme view's
 * live token data — independent of whether a server/regenerate cycle is
 * currently running. */
export function activeThemeCssPath(toolRoot) {
  const { config, renderConfig } = activeContext(toolRoot);
  if (!config || !renderConfig?.theme?.cssEntry) return null;
  return path.join(config.designSystem.path, renderConfig.theme.cssEntry);
}

const TOKEN_GROUPS = [
  { id: "colors", test: (name) => name.startsWith("--color-") },
  { id: "typography", test: (name) => name.startsWith("--text-") || name.startsWith("--font-") || name.startsWith("--leading-") },
  { id: "shadows", test: (name) => name.startsWith("--shadow-") },
  { id: "spacing", test: (name) => name.startsWith("--space-") },
  { id: "radii", test: (name) => name.startsWith("--radius-") },
];

/**
 * Reads the FIRST `:root { ... }` block of a CSS file and returns its custom
 * property declarations in source order. Regex-based, not a real CSS parser
 * — good enough for a flat token block with no nested braces, which is what
 * every design system's token sheet actually looks like.
 */
function parseRootDeclarations(cssAbsPath) {
  if (!existsSync(cssAbsPath)) return [];
  const css = readFileSync(cssAbsPath, "utf-8");
  const rootMatch = css.match(/:root\s*{([^}]*)}/);
  if (!rootMatch) return [];
  const decls = [];
  const declRe = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = declRe.exec(rootMatch[1]))) {
    decls.push({ name: m[1], value: m[2].trim() });
  }
  return decls;
}

/** Resolves a `var(--other-token)` value against the same :root's other
 * declarations (e.g. `--color-primary: var(--color-gray-900)`), so the
 * Theme view can paint the actual resolved color rather than a reference. */
function resolveTokenValue(value, map, depth = 0) {
  const ref = /^var\(\s*(--[a-zA-Z0-9-]+)\s*\)$/.exec(value.trim());
  if (!ref || depth > 5) return value;
  const next = map.get(ref[1]);
  return next === undefined ? value : resolveTokenValue(next, map, depth + 1);
}

/** Builds the flat, generically-grouped token list emitted as
 * `tokensSource` — the Theme view's only data source, read fresh from the
 * design system's real CSS file every time regenerate() runs. Tokens whose
 * name doesn't match one of the five known prefixes (e.g. --transition,
 * --ring-width) are left out; nothing about their VALUES is hardcoded. */
function buildTokensSource(cssAbsPath) {
  const decls = parseRootDeclarations(cssAbsPath);
  const map = new Map(decls.map((d) => [d.name, d.value]));
  const tokens = [];
  for (const d of decls) {
    const group = TOKEN_GROUPS.find((g) => g.test(d.name));
    if (!group) continue;
    tokens.push({
      name: d.name,
      value: d.value,
      resolved: resolveTokenValue(d.value, map),
      group: group.id,
    });
  }
  return tokens;
}

/**
 * The design system's spacing scale, read from its own theme CSS: every
 * `--space-<n>` / `--<prefix>-space-<n>` custom property, resolved to pixels
 * (px or rem, following var() references). The canvas's built-in showcase
 * screens ask for spacing in pixels and snap to the nearest of these tokens,
 * so whatever the design system calls its scale (`--space-4`, `--sk-space-4`…)
 * the screens end up using ITS tokens. Empty if the theme CSS has none.
 */
function buildSpacingScale(cssAbsPath) {
  const decls = parseRootDeclarations(cssAbsPath);
  const map = new Map(decls.map((d) => [d.name, d.value]));
  const scale = [];
  for (const d of decls) {
    if (!/^--(?:[a-z0-9]+-)*space-\d+$/.test(d.name)) continue;
    const m = /^(-?\d*\.?\d+)(px|rem)$/.exec(resolveTokenValue(d.value, map));
    if (!m) continue;
    scale.push({ name: d.name, px: Number(m[1]) * (m[2] === "rem" ? 16 : 1) });
  }
  return scale.sort((a, b) => a.px - b.px);
}

/**
 * Writes src/ds/generated.js + src/ds/sources.css from the active
 * render-config (or empty placeholders if none).
 *
 * generated.js is deliberately plain JS, not .ts — it imports straight from
 * the cloned repo, which has its own node_modules (its own @types/react,
 * potentially a different TS config, etc). If this were a .ts/.tsx file,
 * `tsc -b` would follow those imports and try to type-check the repo's own
 * source as part of OUR project, which breaks on basically any real repo
 * (duplicate @types/react, aliases tsc doesn't know about, ...). Since
 * allowJs is off, tsc never opens a .js file's contents or follows its
 * imports — src/ds/generated.d.ts (hand-written, not generated) supplies the
 * types for registry.ts instead. Vite/esbuild, which actually needs to run
 * this file, doesn't care about any of that.
 */
export function regenerate(root) {
  const generatedDir = path.join(root, "src", "ds");
  mkdirSync(generatedDir, { recursive: true });

  const { config: ws, error: workspaceError } = readWorkspace(root);
  if (workspaceError) throw new Error(workspaceError);
  const config = ws ? loadRenderConfig(ws) : null;

  if (!ws || !config) {
    writeFileSync(
      path.join(generatedDir, "generated.js"),
      [
        "// AUTO-GENERATED by the workspace plugin — do not edit by hand.",
        ws
          ? `// ${ws.designSystem.renderConfig} not written yet.`
          : "// No design system imported yet.",
        "export const components = {};",
        'export const repoLabel = "";',
        'export const packageName = "";',
        "export const variantsSource = {};",
        "export const compositionsSource = [];",
        "export const tokensSource = [];",
        "export const spacingSource = [];",
        "export const showcaseSource = {};",
        "export const examplesSource = {};",
        "export const metaSource = {};",
        "export const iconsSource = {};",
        'export const iconsPackage = "";',
        "export const iconNameMap = {};",
        "",
      ].join("\n"),
    );
    writeFileSync(
      path.join(generatedDir, "sources.css"),
      "/* AUTO-GENERATED by the workspace plugin — no design system imported yet. */\n",
    );
    return null;
  }

  if (!config.entryPoint && !config.components?.length) {
    throw new Error(
      `render-config ${ws.designSystem.renderConfig} has neither "entryPoint" nor "components" — nothing to render.`,
    );
  }

  const dsRoot = requireDesignSystemPath(ws);
  const jsLines = [
    "// AUTO-GENERATED by the workspace plugin — do not edit by hand.",
    `// Source: ${dsRoot}`,
    "",
  ];

  if (config.entryPoint) {
    // Preferred path: import the real entry point AS A WHOLE and hand the
    // raw namespace object straight to registry.ts, which classifies it at
    // runtime against real executed values (isComponentType + compound-
    // object expansion) — see registry.ts. No per-component enumeration
    // happens here; a newly-exported component just shows up in that
    // namespace object on the next reload, nothing to regenerate for it.
    const entryAbs = path.join(dsRoot, config.entryPoint);
    if (!existsSync(entryAbs)) {
      throw new Error(`entryPoint "${config.entryPoint}" not found at ${entryAbs}`);
    }
    const specifier = relFromGeneratedDir(root, dsRoot, config.entryPoint).replace(/\.tsx?$/, "");
    jsLines.push(`import * as DS from ${JSON.stringify(specifier)};`);
    jsLines.push("");
    jsLines.push("export const components = DS;");
  } else {
    // Fallback for design systems with no real entry point to derive from
    // (e.g. shadcn/ui — every component is its own standalone file, no
    // barrel). Hand-maintained per-component list, same as always.
    const entries = [];
    config.components.forEach((c, i) => {
      const specifier = relFromGeneratedDir(root, dsRoot, c.file).replace(/\.tsx?$/, "");
      const localName = `C${i}`;
      if (c.export === "default") {
        jsLines.push(`import ${localName} from ${JSON.stringify(specifier)};`);
      } else {
        jsLines.push(`import { ${c.export} as ${localName} } from ${JSON.stringify(specifier)};`);
      }
      // `member` reads a property off a namespace-style export (e.g. Base
      // UI's `Accordion.Root`) — still referencing the real export as-is,
      // just accessing it the same way a consumer would.
      const expr = c.member ? `${localName}.${c.member}` : localName;
      entries.push([c.name, expr]);
    });
    jsLines.push("");
    jsLines.push("export const components = {");
    for (const [name, localName] of entries) {
      jsLines.push(`  ${JSON.stringify(name)}: ${localName},`);
    }
    jsLines.push("};");
  }
  // repoLabel is DISPLAY only (the sidebar header). The name exported code
  // imports the design system by is packageName — kept separate so a folder
  // path can never leak into an export again.
  jsLines.push(`export const repoLabel = ${JSON.stringify(dsRoot)};`);
  jsLines.push(`export const packageName = ${JSON.stringify(ws.designSystem.package)};`);
  jsLines.push(`export const variantsSource = ${JSON.stringify(config.variants ?? {})};`);
  jsLines.push(`export const compositionsSource = ${JSON.stringify(config.compositions ?? [])};`);
  const tokens = config.theme?.cssEntry
    ? buildTokensSource(path.join(dsRoot, config.theme.cssEntry))
    : [];
  jsLines.push(`export const tokensSource = ${JSON.stringify(tokens)};`);
  const spacing = config.theme?.cssEntry
    ? buildSpacingScale(path.join(dsRoot, config.theme.cssEntry))
    : [];
  jsLines.push(`export const spacingSource = ${JSON.stringify(spacing)};`);
  jsLines.push(`export const showcaseSource = ${JSON.stringify(config.showcase ?? {})};`);
  // The design system's own example modules — lazy (loaded when a component is
  // selected), so nothing here costs the Canvas page anything.
  jsLines.push(
    config.examples
      ? `export const examplesSource = import.meta.glob(${JSON.stringify(relFromGeneratedDir(root, dsRoot, config.examples))});`
      : "export const examplesSource = {};",
  );
  // Each component's metadata module (`*.meta.ts`: its props and their allowed
  // values) — lazy, read by the inspector when a node is selected.
  jsLines.push(
    config.meta
      ? `export const metaSource = import.meta.glob(${JSON.stringify(relFromGeneratedDir(root, dsRoot, config.meta))});`
      : "export const metaSource = {};",
  );
  // The design system's own icon library, imported whole (the picker lists its
  // exports). iconNameMap translates the canvas's neutral icon names (used by
  // the example screens) into this library's names.
  const iconDir = resolveIconPackageDir(dsRoot, config.icons);
  if (config.icons?.package && iconDir) {
    jsLines.unshift(`import * as ICONS from ${JSON.stringify(config.icons.package)};`);
    jsLines.push("export const iconsSource = ICONS;");
    jsLines.push(`export const iconsPackage = ${JSON.stringify(config.icons.package)};`);
    jsLines.push(`export const iconNameMap = ${JSON.stringify(config.icons.names ?? {})};`);
  } else {
    jsLines.push("export const iconsSource = {};");
    jsLines.push('export const iconsPackage = "";');
    jsLines.push("export const iconNameMap = {};");
  }
  jsLines.push("");
  writeFileSync(path.join(generatedDir, "generated.js"), jsLines.join("\n"));

  const cssLines = ["/* AUTO-GENERATED by the workspace plugin — do not edit by hand. */"];
  if (config.theme?.cssEntry) {
    cssLines.push(`@import ${JSON.stringify(relFromGeneratedDir(root, dsRoot, config.theme.cssEntry))};`);
  }
  // Further real stylesheets the design system needs loaded after its theme
  // (e.g. a separate component-rules sheet), in the order declared — order
  // matters when later sheets assume the earlier one's custom properties.
  for (const rel of config.theme?.stylesheets ?? []) {
    cssLines.push(`@import ${JSON.stringify(relFromGeneratedDir(root, dsRoot, rel))};`);
  }
  // Whole design-system root, not a per-component file list — Tailwind
  // classes can appear anywhere in it, and with entryPoint-based discovery
  // there's no fixed file list to derive a narrower glob from anyway. A
  // superset of the old per-file globbing, so nothing that worked before
  // stops working.
  const sourceEntries = new Set([relFromGeneratedDir(root, dsRoot, ".") + "/**/*.{ts,tsx}"]);
  // Alias targets can be a file (e.g. "@/lib/utils" -> lib/utils.ts) or a
  // directory (e.g. "@/registry/.../ui" -> a components folder) — only
  // directories get a glob suffix; a file is @source'd directly. Mostly
  // redundant with the whole-root glob above, but alias targets can
  // resolve OUTSIDE the design system's root (e.g. a monorepo sibling
  // package), which that glob wouldn't reach.
  if (config.aliases) {
    for (const rel of Object.values(config.aliases)) {
      const abs = path.join(dsRoot, rel);
      const isFile = existsSync(abs) && statSync(abs).isFile();
      const relFromDs = relFromGeneratedDir(root, dsRoot, rel);
      sourceEntries.add(isFile ? relFromDs : relFromDs + "/**/*.{ts,tsx}");
    }
  }
  for (const entry of sourceEntries) {
    cssLines.push(`@source ${JSON.stringify(entry)};`);
  }
  cssLines.push("");
  writeFileSync(path.join(generatedDir, "sources.css"), cssLines.join("\n"));

  return config;
}
