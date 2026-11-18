// The ONE place that knows where a client's design system and app live.
//
// workspace.json (at the tool root) declares both locations explicitly:
//
//   {
//     "name": "scape",
//     "designSystem": {
//       "path": "/abs/path/to/design-system",     // read in place, never copied
//       "renderConfig": "render-configs/x.json",  // HOW to read it (no locations in it)
//       "package": "scape-ds",                    // name an app imports it as
//       "url": "https://github.com/..."           // optional provenance only
//     },
//     "app": {
//       "path": "/abs/path/to/app",               // Open PR target + where the app links the DS
//       "screensDir": "src/screens"               // optional, relative to app.path
//     }
//   }
//
// Every other module (generate.mjs, plugin.ts, exportApi.ts, vite.config.ts,
// appLink.mjs) receives the RESOLVED object this module returns. Nothing else
// reads workspace.json, builds a `repos/<slug>` path, or falls back to a
// convention — if a location isn't here, it doesn't exist.
//
// Multi-client later: this file becomes `{ clients: [...], active: "name" }`
// and readWorkspace() returns the active entry. Callers only ever see the
// resolved `{ name, designSystem, app }` object, so none of them change.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const WORKSPACE_FILE = "workspace.json";
const DEFAULT_SCREENS_DIR = "src/screens";

// Used ONLY when WRITING a new config (importing a repo): where a git clone
// is placed and what a fresh render-config is called. The resolver never
// falls back to either — the written paths are explicit.
const CLONE_DIR = "repos";
const RENDER_CONFIG_DIR = "render-configs";

export function workspaceFilePath(toolRoot) {
  return path.join(toolRoot, WORKSPACE_FILE);
}

export function cloneDestination(toolRoot, slug) {
  return path.join(toolRoot, CLONE_DIR, slug);
}

export function defaultRenderConfigRel(slug) {
  return `${RENDER_CONFIG_DIR}/${slug}.json`;
}

export function slugify(input) {
  return String(input)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-");
}

export function expandHome(p) {
  if (p === "~") return os.homedir();
  if (p.startsWith("~/")) return path.join(os.homedir(), p.slice(2));
  return p;
}

/** The package's own declared name (package.json "name"), or null. */
export function readPackageName(dir) {
  try {
    const name = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf-8")).name;
    return typeof name === "string" && name ? name : null;
  } catch {
    return null;
  }
}

function fail(message) {
  return { config: null, error: message };
}

function absolutePath(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label} must be a non-empty string.`);
  }
  const expanded = expandHome(value.trim());
  if (!path.isAbsolute(expanded)) {
    throw new Error(`${label} must be an absolute path (or start with ~) — got "${value}".`);
  }
  return path.resolve(expanded);
}

function parseWorkspace(toolRoot, raw) {
  // The shape before this config existed: slug/repoUrl/localPath, with the
  // real locations duplicated inside the render-config's `repo` block.
  if (
    raw?.designSystem &&
    ("slug" in raw.designSystem || "localPath" in raw.designSystem || "repoUrl" in raw.designSystem)
  ) {
    throw new Error(
      `workspace.json uses the old shape (designSystem.slug/localPath/repoUrl). Locations now live only here: ` +
        `{ "name", "designSystem": { "path", "renderConfig", "package" }, "app": { "path" } }.`,
    );
  }
  if (raw?.app && "localPath" in raw.app) {
    throw new Error(`workspace.json's app.localPath is now app.path.`);
  }

  if (typeof raw?.name !== "string" || !raw.name.trim()) {
    throw new Error(`workspace.json is missing "name".`);
  }
  const ds = raw.designSystem;
  if (!ds || typeof ds !== "object") throw new Error(`workspace.json is missing "designSystem".`);

  if (!ds.renderConfig || typeof ds.renderConfig !== "string") {
    throw new Error(`workspace.json is missing designSystem.renderConfig (path to its render-config).`);
  }
  if (typeof ds.package !== "string" || !ds.package.trim()) {
    throw new Error(
      `workspace.json is missing designSystem.package — the name an app imports the design system as (e.g. "scape-ds").`,
    );
  }
  const designSystem = {
    path: absolutePath(ds.path, `workspace.json designSystem.path`),
    renderConfig: path.resolve(toolRoot, expandHome(ds.renderConfig)),
    renderConfigRel: ds.renderConfig,
    package: ds.package.trim(),
    url: typeof ds.url === "string" ? ds.url : undefined,
  };

  let app;
  if (raw.app !== undefined) {
    if (!raw.app || typeof raw.app !== "object") throw new Error(`workspace.json "app" must be an object.`);
    app = {
      path: absolutePath(raw.app.path, `workspace.json app.path`),
      screensDir:
        typeof raw.app.screensDir === "string" && raw.app.screensDir.trim()
          ? raw.app.screensDir.trim()
          : DEFAULT_SCREENS_DIR,
    };
  }

  return { name: raw.name.trim(), toolRoot, file: workspaceFilePath(toolRoot), designSystem, app };
}

/**
 * Reads + validates + resolves workspace.json.
 * `{ config, error }`: no file → `{config:null, error:null}` (nothing imported
 * yet); present but invalid → `{config:null, error:"<what's wrong>"}`.
 */
export function readWorkspace(toolRoot) {
  const file = workspaceFilePath(toolRoot);
  if (!existsSync(file)) return { config: null, error: null };
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf-8"));
  } catch (err) {
    return fail(`workspace.json is not valid JSON: ${err.message}`);
  }
  try {
    return { config: parseWorkspace(toolRoot, raw), error: null };
  } catch (err) {
    return fail(err.message);
  }
}

/** Like readWorkspace, but a present-and-invalid file throws (use where a
 * bad config must stop the work rather than look like "nothing imported"). */
export function loadWorkspaceOrThrow(toolRoot) {
  const { config, error } = readWorkspace(toolRoot);
  if (error) throw new Error(error);
  return config;
}

function assertDirectory(p, what) {
  if (!existsSync(p)) throw new Error(`${what} "${p}" does not exist.`);
  if (!statSync(p).isDirectory()) throw new Error(`${what} "${p}" is not a directory.`);
}

export function requireDesignSystemPath(config) {
  assertDirectory(config.designSystem.path, "workspace.json designSystem.path");
  return config.designSystem.path;
}

export function requireApp(config) {
  if (!config.app) {
    throw new Error(
      `No app configured. Add { "app": { "path": "<absolute path>" } } to workspace.json, pointing at the app repo to target.`,
    );
  }
  assertDirectory(config.app.path, "workspace.json app.path");
  return config.app;
}

/**
 * The single writer. Preserves `name` and `app` unless overridden, so
 * importing a design system can never wipe the app location (an earlier
 * version of the import endpoint overwrote the whole file).
 */
export function writeWorkspace(toolRoot, next) {
  const current = readWorkspace(toolRoot).config;
  const ds = next.designSystem;
  const out = {
    name: next.name ?? current?.name ?? slugify(path.basename(ds.path)),
    designSystem: {
      path: ds.path,
      renderConfig: ds.renderConfig,
      package: ds.package,
      ...(ds.url ? { url: ds.url } : {}),
    },
  };
  const app = next.app ?? (current?.app && { path: current.app.path, screensDir: current.app.screensDir });
  if (app) out.app = app.screensDir && app.screensDir !== DEFAULT_SCREENS_DIR ? app : { path: app.path };
  mkdirSync(path.dirname(path.resolve(toolRoot, ds.renderConfig)), { recursive: true });
  writeFileSync(workspaceFilePath(toolRoot), JSON.stringify(out, null, 2) + "\n");
}
