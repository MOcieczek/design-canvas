// Plain Node ESM (not TS) so it can be called both from vite.config.ts
// (synchronously, at config-eval time, for resolve.alias) and from the
// workspace plugin's file watcher (to regenerate on render-config changes).
//
// This is the ONLY place that turns a render-config into actual Vite wiring
// (import specifiers, aliases, @source globs). It never reads component
// source to infer anything — every fact comes from the render-config file.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

export function loadWorkspace(root) {
  const p = path.join(root, "workspace.json");
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, "utf-8"));
  } catch {
    return {};
  }
}

export function renderConfigPath(root, slug) {
  return path.join(root, "render-configs", `${slug}.json`);
}

export function loadRenderConfig(root, slug) {
  const p = renderConfigPath(root, slug);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf-8"));
  } catch {
    return null;
  }
}

function activeSlugAndConfig(root) {
  const ws = loadWorkspace(root);
  const slug = ws.designSystem?.slug;
  if (!slug) return { slug: null, config: null };
  return { slug, config: loadRenderConfig(root, slug) };
}

/**
 * The absolute root every path in a render-config resolves against. Two
 * cases: `repo.localPath` set → that path, verbatim, wherever it lives on
 * disk (never owned/copied by this app). Otherwise → `./repos/<slug>/`, the
 * app-managed clone location. This is the ONE place that distinguishes the
 * two source kinds — every caller below just asks for "the design system's
 * root" and gets the right answer either way.
 */
export function designSystemRoot(root, slug, config) {
  if (config?.repo?.localPath) return config.repo.localPath;
  return path.join(root, "repos", slug);
}

/** The active design system's root (see designSystemRoot), or null if none
 * is active. Used by vite.config.ts to widen server.fs.allow — a local
 * folder can live anywhere on disk, outside Vite's default allow list. */
export function activeDesignSystemRoot(root) {
  const { slug, config } = activeSlugAndConfig(root);
  if (!slug) return null;
  return designSystemRoot(root, slug, config);
}

/**
 * resolve.alias entries needed at Vite-config-eval time. react/react-dom are
 * always forced to this app's own node_modules copy — a design system's own
 * `npm install` will likely pull in its own React, and without this, two
 * React instances end up in the module graph (breaks hooks). Config-declared
 * aliases (e.g. "@/lib/utils") are resolved the same way, pointed at the
 * real file inside the design system's root — never rewritten.
 */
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
export function computeAliases(root) {
  const aliases = {};
  const { slug, config } = activeSlugAndConfig(root);
  if (config?.aliases) {
    const dsRoot = designSystemRoot(root, slug, config);
    for (const [specifier, rel] of Object.entries(config.aliases)) {
      aliases[specifier] = path.join(dsRoot, rel);
    }
  }
  return aliases;
}

function relFromGeneratedDir(root, dsRoot, relPath) {
  const abs = path.join(dsRoot, relPath);
  const fromDir = path.join(root, "src", "ds");
  let rel = path.relative(fromDir, abs).split(path.sep).join("/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}

/** Absolute path to the active design system's theme CSS file, or null. Lets
 * the workspace plugin know exactly which file to watch for the Theme view's
 * live token data — independent of whether a server/regenerate cycle is
 * currently running. */
export function activeThemeCssPath(root) {
  const { slug, config } = activeSlugAndConfig(root);
  if (!config?.theme?.cssEntry) return null;
  return path.join(designSystemRoot(root, slug, config), config.theme.cssEntry);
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

  const { slug, config } = activeSlugAndConfig(root);

  if (!config) {
    writeFileSync(
      path.join(generatedDir, "generated.js"),
      [
        "// AUTO-GENERATED by the workspace plugin — do not edit by hand.",
        "// No design system imported yet.",
        "export const components = {};",
        'export const repoLabel = "";',
        "export const variantsSource = {};",
        "export const compositionsSource = [];",
        "export const tokensSource = [];",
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
      `render-config for "${slug}" has neither "entryPoint" nor "components" — nothing to render.`,
    );
  }

  const dsRoot = designSystemRoot(root, slug, config);
  const jsLines = [
    "// AUTO-GENERATED by the workspace plugin — do not edit by hand.",
    `// Source: ${config.repo.localPath ?? config.repo.url ?? "(unknown)"}`,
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
  // Local imports have no github.com URL to strip a prefix from — show the
  // real folder path instead, since that IS the honest "where this comes
  // from" answer for a source that isn't owned/cloned by this app.
  const repoLabel = config.repo.localPath
    ? config.repo.localPath
    : (config.repo.url ?? "").replace(/^https?:\/\/(www\.)?github\.com\//, "");
  jsLines.push(`export const repoLabel = ${JSON.stringify(repoLabel)};`);
  jsLines.push(`export const variantsSource = ${JSON.stringify(config.variants ?? {})};`);
  jsLines.push(`export const compositionsSource = ${JSON.stringify(config.compositions ?? [])};`);
  const tokens = config.theme?.cssEntry
    ? buildTokensSource(path.join(dsRoot, config.theme.cssEntry))
    : [];
  jsLines.push(`export const tokensSource = ${JSON.stringify(tokens)};`);
  jsLines.push("");
  writeFileSync(path.join(generatedDir, "generated.js"), jsLines.join("\n"));

  const cssLines = ["/* AUTO-GENERATED by the workspace plugin — do not edit by hand. */"];
  if (config.theme?.cssEntry) {
    cssLines.push(`@import ${JSON.stringify(relFromGeneratedDir(root, dsRoot, config.theme.cssEntry))};`);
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
