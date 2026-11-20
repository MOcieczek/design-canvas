import type { Plugin, ViteDevServer } from "vite";
import { promises as fsp, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson } from "../httpUtil.ts";
import { regenerate, activeThemeCssPath, loadRenderConfig } from "./generate.mjs";
import {
  readWorkspace,
  writeWorkspace,
  requireDesignSystemPath,
  workspaceFilePath,
  cloneDestination,
  defaultRenderConfigRel,
  slugify,
  expandHome,
  readPackageName,
} from "./config.mjs";
import { describeAppLink, linkApp } from "./appLink.mjs";
import { parseRepoUrl } from "../../src/workspace/repoUrl.ts";
import { buildHandoffInstructions } from "./instructions.ts";

const run = promisify(exec);

/** A local design-system source is typed as an absolute path (or `~/...`)
 * rather than a GitHub URL/`owner/repo` — this is the one place that
 * decides which import path a request takes. */
function looksLikeLocalPath(input: string): boolean {
  const t = input.trim();
  return t.startsWith("/") || t.startsWith("~");
}

type Status =
  | { status: "idle" }
  | { status: "installing" }
  | { status: "building" }
  | { status: "ready" }
  | { status: "error"; message: string };

let currentStatus: Status = { status: "idle" };
let lastProcessedKey: string | null = null;
let watchedThemeCssPath: string | null = null;
let watchedRenderConfigDir: string | null = null;

// Content hash of the theme CSS as last acted on. A design system's install /
// build step can rewrite that file with identical content (Skeptic DS's
// postinstall regenerates tokens.css), and a bare "file changed" event would
// then restart the server, re-run the install, rewrite the file... forever.
// Only a real content change counts.
let lastThemeHash: string | null = null;
function hashFile(file: string | null): string | null {
  if (!file) return null;
  try {
    return createHash("sha1").update(readFileSync(file)).digest("hex");
  } catch {
    return null;
  }
}

/**
 * Keeps the file watcher pointed at whatever workspace.json currently
 * declares. Chokidar doesn't watch files it wasn't told about, and a design
 * system can live anywhere on disk (or in a gitignored clone), so both the
 * theme CSS (for the Theme view's live tokens) and the render-config's
 * directory (so a render-config written for the first time is noticed) need
 * explicit add()s — and they move whenever workspace.json is edited.
 */
function syncWatches(toolRoot: string, server: ViteDevServer | undefined) {
  if (!server) return;

  const nextTheme = activeThemeCssPath(toolRoot);
  if (nextTheme !== watchedThemeCssPath) {
    if (watchedThemeCssPath) server.watcher.unwatch(watchedThemeCssPath);
    watchedThemeCssPath = nextTheme;
    lastThemeHash = hashFile(nextTheme);
    if (watchedThemeCssPath) server.watcher.add(watchedThemeCssPath);
  }

  const { config } = readWorkspace(toolRoot);
  const nextDir = config ? path.dirname(config.designSystem.renderConfig) : null;
  if (nextDir !== watchedRenderConfigDir) {
    if (watchedRenderConfigDir) server.watcher.unwatch(watchedRenderConfigDir);
    watchedRenderConfigDir = nextDir;
    if (watchedRenderConfigDir) server.watcher.add(watchedRenderConfigDir);
  }
}

async function runStep(step: { cwd?: string; command: string } | undefined, dsRoot: string) {
  if (!step) return;
  const cwd = step.cwd ? path.join(dsRoot, step.cwd) : dsRoot;
  await run(step.command, { cwd, maxBuffer: 1024 * 1024 * 64 });
}

type SyncOpts = { server?: ViteDevServer; allowRestart: boolean };

/**
 * Runs install/build (if declared) and regenerates src/ds/{generated.js,sources.css}
 * for the design system workspace.json declares. Only restarts the dev server
 * if this is actually a change from what's currently loaded — called both at
 * server boot (no restart needed, regenerate() already ran synchronously in
 * vite.config.ts) and from the file watcher (restart needed, since
 * resolve.alias / fs.allow can only be picked up on a fresh config eval).
 */
async function runSync(toolRoot: string, opts: SyncOpts) {
  const { config: ws, error } = readWorkspace(toolRoot);
  if (error) {
    // Present but invalid (old shape, missing field, bad path) — say so
    // rather than pretending nothing is imported.
    lastProcessedKey = null;
    currentStatus = { status: "error", message: error };
    return;
  }
  if (!ws) {
    currentStatus = { status: "idle" };
    return;
  }

  let renderConfig: any;
  try {
    renderConfig = loadRenderConfig(ws);
  } catch (err: any) {
    lastProcessedKey = null;
    currentStatus = { status: "error", message: err?.message ?? String(err) };
    return;
  }
  syncWatches(toolRoot, opts.server);

  if (!renderConfig) {
    // No render-config yet (never written, or removed out from under a
    // running server) — regenerate so generated.js goes back to empty
    // placeholders instead of keeping stale content from whatever was last
    // configured, and restart since aliases may need to drop too.
    const hadContent = lastProcessedKey !== null;
    currentStatus = { status: "idle" };
    lastProcessedKey = null;
    regenerate(toolRoot);
    if (hadContent && opts.allowRestart && opts.server) opts.server.restart();
    return;
  }

  // Everything the wiring depends on: both files, not just the render-config.
  // (workspace.json can move the design system without the render-config
  // changing at all.)
  const key = JSON.stringify({
    name: ws.name,
    designSystem: ws.designSystem,
    app: ws.app,
    renderConfig,
  });
  if (key === lastProcessedKey && currentStatus.status === "ready") return;

  try {
    const dsRoot = requireDesignSystemPath(ws);
    if (renderConfig.install) {
      currentStatus = { status: "installing" };
      await runStep(renderConfig.install, dsRoot);
    }
    if (renderConfig.build) {
      currentStatus = { status: "building" };
      await runStep(renderConfig.build, dsRoot);
    }

    regenerate(toolRoot);
    lastProcessedKey = key;
    currentStatus = { status: "ready" };

    if (opts.allowRestart && opts.server) opts.server.restart();
  } catch (err: any) {
    currentStatus = { status: "error", message: err?.message ?? String(err) };
  }
}

// workspace.json is watched too, and the import endpoint writes it — so two
// syncs can overlap (an install in flight when the watcher fires). Serialize:
// a request that arrives mid-run is folded into one follow-up run.
let syncing = false;
let pending: SyncOpts | null = null;
async function syncActiveDesignSystem(toolRoot: string, opts: SyncOpts) {
  if (syncing) {
    pending = { server: opts.server ?? pending?.server, allowRestart: opts.allowRestart || !!pending?.allowRestart };
    return;
  }
  syncing = true;
  try {
    await runSync(toolRoot, opts);
  } finally {
    syncing = false;
    if (pending) {
      const next = pending;
      pending = null;
      await syncActiveDesignSystem(toolRoot, next);
    }
  }
}

export function workspacePlugin(toolRoot: string): Plugin {
  return {
    name: "design-canvas-workspace",
    configureServer(server: ViteDevServer) {
      // Boot-time: the active config (if any) was already used by
      // vite.config.ts's synchronous regenerate() call, so no restart is
      // needed here — just make sure install/build have actually run.
      syncActiveDesignSystem(toolRoot, { server, allowRestart: false });
      syncWatches(toolRoot, server);

      // Surface app↔design-system drift where it'll be seen, without
      // touching the app (linking is an explicit action: `npm run link-app`).
      const boot = readWorkspace(toolRoot);
      if (boot.error) {
        server.config.logger.error(`[design-canvas] ${boot.error}`);
      } else if (boot.config?.app) {
        describeAppLink(boot.config).then((report) => {
          if (!report.ok) {
            server.config.logger.warn(
              `[design-canvas] app is not linked to the design system the canvas reads:\n  - ${report.problems.join("\n  - ")}\n  Run \`npm run link-app\` to fix.`,
            );
          }
        });
      }

      const workspaceFile = workspaceFilePath(toolRoot);
      server.watcher.add(workspaceFile);
      server.watcher.on("all", (event, filePath) => {
        if (event !== "add" && event !== "change" && event !== "unlink") return;
        const file = path.resolve(filePath);
        // The design system's theme CSS file — edited directly by Claude Code
        // when the user asks for a token change. Not covered by
        // runSync's change key (nothing in either config file changed), so
        // handled here directly: re-parse tokens and restart so both the
        // Theme view and every rendered component (via the real @import
        // chain) pick up the new values.
        if (file === watchedThemeCssPath) {
          const hash = hashFile(file);
          if (hash === lastThemeHash) return; // rewritten with identical content
          lastThemeHash = hash;
          try {
            // A token change usually leaves generated.js as it was (the CSS itself
            // hot-updates); only a change that rewrites it needs the restart.
            const generated = path.join(toolRoot, "src", "ds", "generated.js");
            const before = hashFile(generated);
            regenerate(toolRoot);
            if (hashFile(generated) !== before) server.restart();
          } catch (err: any) {
            server.config.logger.error(`[design-canvas] regenerate failed: ${err?.message ?? err}`);
          }
          return;
        }
        // workspace.json (the locations) or the render-config it points at.
        const cfg = readWorkspace(toolRoot).config;
        if (file === workspaceFile || (cfg && file === cfg.designSystem.renderConfig)) {
          syncActiveDesignSystem(toolRoot, { server, allowRestart: true });
        }
      });

      server.middlewares.use("/api/workspace/import", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { repoUrl, token } = await readJsonBody(req);
          if (!repoUrl) throw new Error("Missing repoUrl");

          let designSystem: { path: string; renderConfig: string; package: string; url?: string };
          let alreadyCloned: boolean;
          let isLocal: boolean;

          if (looksLikeLocalPath(repoUrl)) {
            const absPath = path.resolve(expandHome(repoUrl.trim()));
            const stat = await fsp.stat(absPath).catch(() => null);
            if (!stat) throw new Error(`"${absPath}" doesn't exist.`);
            if (!stat.isDirectory()) throw new Error(`"${absPath}" is not a directory.`);

            const slug = slugify(path.basename(absPath));
            // Re-importing the folder that's already active keeps how it was
            // set up (its render-config file, package name) rather than
            // resetting to defaults.
            const current = readWorkspace(toolRoot).config;
            designSystem =
              current && current.designSystem.path === absPath
                ? {
                    path: absPath,
                    renderConfig: current.designSystem.renderConfigRel,
                    package: current.designSystem.package,
                    url: current.designSystem.url,
                  }
                : {
                    path: absPath,
                    renderConfig: defaultRenderConfigRel(slug),
                    package: readPackageName(absPath) ?? slug,
                  };
            alreadyCloned = true; // nothing to clone — it's already there, referenced in place
            isLocal = true;
          } else {
            const parsed = parseRepoUrl(repoUrl);
            const clonePath = cloneDestination(toolRoot, parsed.slug);

            alreadyCloned = await fsp
              .access(clonePath)
              .then(() => true)
              .catch(() => false);

            if (!alreadyCloned) {
              const authedUrl = token
                ? parsed.cloneUrl.replace("https://", `https://${encodeURIComponent(token)}@`)
                : parsed.cloneUrl;
              await fsp.mkdir(path.dirname(clonePath), { recursive: true });
              try {
                await run(`git clone --depth 1 ${JSON.stringify(authedUrl)} ${JSON.stringify(clonePath)}`, {
                  cwd: toolRoot,
                });
              } catch (err: any) {
                const msg = String(err?.message ?? err);
                if (msg.includes("Authentication") || msg.includes("could not read")) {
                  throw new Error(
                    "Clone failed — authentication error. Check the token has access to this repo (private repos need a token with repo scope).",
                  );
                }
                throw new Error(`git clone failed: ${msg}`);
              }
            }
            designSystem = {
              path: clonePath,
              renderConfig: defaultRenderConfigRel(parsed.slug),
              package: readPackageName(clonePath) ?? parsed.slug,
              url: parsed.cloneUrl,
            };
            isLocal = false;
          }

          // The clone destination above is a WRITE-time choice, recorded here
          // as an explicit path — nothing downstream re-derives it.
          writeWorkspace(toolRoot, { designSystem });

          currentStatus = { status: "idle" };
          lastProcessedKey = null;
          const ws = readWorkspace(toolRoot).config!;
          try {
            regenerate(toolRoot); // clears out any previously active design system's generated files
          } catch {
            // A render-config that already exists but is broken is reported
            // by the sync below / the status endpoint, not by this request.
          }
          syncWatches(toolRoot, server);

          const alreadyConfigured = await fsp
            .access(ws.designSystem.renderConfig)
            .then(() => true)
            .catch(() => false);

          sendJson(res, 200, {
            ok: true,
            name: ws.name,
            alreadyCloned,
            alreadyConfigured,
            instructions: buildHandoffInstructions({
              renderConfigPath: ws.designSystem.renderConfigRel,
              ...(isLocal
                ? { isLocal: true as const, location: ws.designSystem.path }
                : { isLocal: false as const, location: ws.designSystem.path, repoUrl: designSystem.url! }),
            }),
          });

          if (alreadyConfigured) {
            // Re-pointing at a design system that already has a render-config
            // from before — needs a full restart, not just this request, since
            // resolve.alias/fs.allow only refresh on a fresh Vite config eval.
            syncActiveDesignSystem(toolRoot, { server, allowRestart: true });
          }
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      server.middlewares.use("/api/workspace/status", async (_req, res) => {
        try {
          const { config: ws, error } = readWorkspace(toolRoot);
          if (error) return sendJson(res, 200, { ok: true, designSystem: null, error });
          if (!ws) return sendJson(res, 200, { ok: true, designSystem: null, error: null });

          // "cloned" here really means "present at its configured location" —
          // it could have moved, or been deleted, since workspace.json was written.
          const cloned = await fsp
            .access(ws.designSystem.path)
            .then(() => true)
            .catch(() => false);

          let renderConfig: any = null;
          let renderConfigError: string | null = null;
          try {
            renderConfig = loadRenderConfig(ws);
          } catch (err: any) {
            renderConfigError = err?.message ?? String(err);
          }

          // currentStatus is only updated by specific triggers (boot, watcher
          // events) and can otherwise go stale relative to the files on disk
          // (e.g. a config removed by something other than the watched
          // add/change/unlink path) — never report "ready" when there's
          // actually no render-config.
          const setup: Status = renderConfigError
            ? { status: "error", message: renderConfigError }
            : renderConfig
              ? currentStatus
              : { status: "idle" };

          sendJson(res, 200, {
            ok: true,
            error: null,
            designSystem: {
              name: ws.name,
              path: ws.designSystem.path,
              url: ws.designSystem.url ?? null,
              renderConfig: ws.designSystem.renderConfigRel,
              package: ws.designSystem.package,
              cloned,
              configured: Boolean(renderConfig),
              // Only knowable up front for the "components" fallback — an
              // entryPoint-based config's real count only exists once the
              // browser actually evaluates the module (registry.ts's
              // classification runs client-side, deliberately not
              // duplicated server-side just to produce this number).
              componentCount: renderConfig ? (renderConfig.components?.length ?? null) : 0,
              setup,
              instructions: renderConfig
                ? null
                : buildHandoffInstructions({
                    renderConfigPath: ws.designSystem.renderConfigRel,
                    ...(ws.designSystem.url
                      ? { isLocal: false as const, location: ws.designSystem.path, repoUrl: ws.designSystem.url }
                      : { isLocal: true as const, location: ws.designSystem.path }),
                  }),
              appLink: ws.app ? await describeAppLink(ws) : null,
            },
          });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      // Applies the app ↔ design-system link (edits the app's package.json +
      // runs npm install there) — explicit, never implicit.
      server.middlewares.use("/api/workspace/link-app", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { config: ws, error } = readWorkspace(toolRoot);
          if (error) throw new Error(error);
          if (!ws) throw new Error("Nothing imported yet.");
          sendJson(res, 200, { ok: true, report: await linkApp(ws) });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
    },
  };
}
