import type { Plugin, ViteDevServer } from "vite";
import { promises as fsp } from "node:fs";
import path from "node:path";
import os from "node:os";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson } from "../httpUtil.ts";
import {
  loadWorkspace,
  loadRenderConfig,
  renderConfigPath,
  regenerate,
  activeThemeCssPath,
  designSystemRoot,
} from "./generate.mjs";
import { parseRepoUrl } from "../../src/workspace/repoUrl.ts";
import { buildHandoffInstructions } from "./instructions.ts";

const run = promisify(exec);
const root = process.cwd();

/** A local design-system source is typed as an absolute path (or `~/...`)
 * rather than a GitHub URL/`owner/repo` — this is the one place that
 * decides which import path a request takes. */
function looksLikeLocalPath(input: string): boolean {
  const t = input.trim();
  return t.startsWith("/") || t.startsWith("~");
}

function expandTilde(p: string): string {
  if (p === "~") return os.homedir();
  if (p.startsWith("~/")) return path.join(os.homedir(), p.slice(2));
  return p;
}

type Status =
  | { status: "idle" }
  | { status: "installing" }
  | { status: "building" }
  | { status: "ready" }
  | { status: "error"; message: string };

let currentStatus: Status = { status: "idle" };
let lastProcessedConfigJson: string | null = null;
let watchedThemeCssPath: string | null = null;

/**
 * The Theme view's tokensSource is only fresh if the active design system's
 * real CSS file is actually being watched — chokidar doesn't watch files
 * outside paths it's told about, and this file lives inside a gitignored
 * `repos/` clone, so it needs an explicit add() the same way render-configs
 * does. Keeps the watch target in sync with whichever design system (if
 * any) is currently active, adding/removing as it changes.
 */
function syncThemeCssWatch(server: ViteDevServer | undefined) {
  if (!server) return;
  const next = activeThemeCssPath(root);
  if (next === watchedThemeCssPath) return;
  if (watchedThemeCssPath) server.watcher.unwatch(watchedThemeCssPath);
  watchedThemeCssPath = next;
  if (watchedThemeCssPath) server.watcher.add(watchedThemeCssPath);
}

async function runStep(step: { cwd?: string; command: string } | undefined, dsRoot: string) {
  if (!step) return;
  const cwd = step.cwd ? path.join(dsRoot, step.cwd) : dsRoot;
  await run(step.command, { cwd, maxBuffer: 1024 * 1024 * 64 });
}

/**
 * Runs install/build (if declared) and regenerates src/ds/{generated.ts,sources.css}
 * for whichever design system is active in workspace.json. Only restarts the
 * dev server if this is actually a change from what's currently loaded —
 * called both at server boot (no restart needed, regenerate() already ran
 * synchronously in vite.config.ts) and from the file watcher (restart needed,
 * since resolve.alias can only be picked up on a fresh config eval).
 */
async function syncActiveDesignSystem(opts: { server?: ViteDevServer; allowRestart: boolean }) {
  const ws = loadWorkspace(root);
  const slug = ws.designSystem?.slug;
  if (!slug) {
    currentStatus = { status: "idle" };
    return;
  }

  const config = loadRenderConfig(root, slug);
  if (!config) {
    // The active slug's config is missing (never written yet, or removed
    // out from under a running server) — regenerate so generated.js goes
    // back to empty placeholders instead of keeping stale content from
    // whatever was last configured, and restart since aliases may need to
    // drop too.
    const hadContent = lastProcessedConfigJson !== null;
    currentStatus = { status: "idle" };
    lastProcessedConfigJson = null;
    regenerate(root);
    syncThemeCssWatch(opts.server);
    if (hadContent && opts.allowRestart && opts.server) {
      opts.server.restart();
    }
    return;
  }

  const configJson = JSON.stringify(config);
  if (configJson === lastProcessedConfigJson && currentStatus.status === "ready") {
    return; // already processed this exact config
  }

  const dsRoot = designSystemRoot(root, slug, config);

  try {
    if (config.install) {
      currentStatus = { status: "installing" };
      await runStep(config.install, dsRoot);
    }
    if (config.build) {
      currentStatus = { status: "building" };
      await runStep(config.build, dsRoot);
    }

    regenerate(root);
    lastProcessedConfigJson = configJson;
    currentStatus = { status: "ready" };
    syncThemeCssWatch(opts.server);

    if (opts.allowRestart && opts.server) {
      opts.server.restart();
    }
  } catch (err: any) {
    currentStatus = { status: "error", message: err?.message ?? String(err) };
  }
}

export function workspacePlugin(): Plugin {
  return {
    name: "design-canvas-workspace",
    configureServer(server: ViteDevServer) {
      // Boot-time: the active config (if any) was already used by
      // vite.config.ts's synchronous regenerate() call, so no restart is
      // needed here — just make sure install/build have actually run.
      syncActiveDesignSystem({ server, allowRestart: false });

      syncThemeCssWatch(server);

      const renderConfigsDir = path.join(root, "render-configs");
      server.watcher.add(renderConfigsDir);
      server.watcher.on("all", (event, filePath) => {
        if (event !== "add" && event !== "change" && event !== "unlink") return;
        // The active design system's theme CSS file — edited directly by
        // Claude Code when the user asks for a token change. Not covered by
        // syncActiveDesignSystem's config-diff cache (the render-config
        // JSON itself didn't change), so handled here directly: re-parse
        // tokens and restart so both the Theme view and every rendered
        // component (via the real @import chain) pick up the new values.
        if (filePath === watchedThemeCssPath) {
          regenerate(root);
          server.restart();
          return;
        }
        if (!filePath.startsWith(renderConfigsDir) || !filePath.endsWith(".json")) return;
        syncActiveDesignSystem({ server, allowRestart: true });
      });

      server.middlewares.use("/api/workspace/import", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { repoUrl, token } = await readJsonBody(req);
          if (!repoUrl) throw new Error("Missing repoUrl");

          if (looksLikeLocalPath(repoUrl)) {
            const absPath = path.resolve(expandTilde(repoUrl.trim()));
            const stat = await fsp.stat(absPath).catch(() => null);
            if (!stat) throw new Error(`"${absPath}" doesn't exist.`);
            if (!stat.isDirectory()) throw new Error(`"${absPath}" is not a directory.`);

            const slug = path
              .basename(absPath)
              .toLowerCase()
              .replace(/[^a-z0-9-]/g, "-");

            await fsp.mkdir(path.join(root, "render-configs"), { recursive: true });
            await fsp.writeFile(
              path.join(root, "workspace.json"),
              JSON.stringify({ designSystem: { slug, localPath: absPath } }, null, 2) + "\n",
            );

            currentStatus = { status: "idle" };
            lastProcessedConfigJson = null;
            regenerate(root); // clears out any previously active design system's generated files
            syncThemeCssWatch(server); // drop the watch on whichever design system was active before

            const alreadyConfigured = await fsp
              .access(renderConfigPath(root, slug))
              .then(() => true)
              .catch(() => false);

            sendJson(res, 200, {
              ok: true,
              slug,
              alreadyCloned: true, // nothing to clone — it's already there, referenced in place
              alreadyConfigured,
              instructions: buildHandoffInstructions({
                slug,
                isLocal: true,
                location: absPath,
                renderConfigPath: `./render-configs/${slug}.json`,
              }),
            });

            if (alreadyConfigured) {
              // Re-pointing at a folder that already has a config from before
              // (e.g. it moved, and the config just needs its `localPath`
              // updated to match) — needs a full restart, not just this
              // request, since resolve.alias/fs.allow only refresh on a
              // fresh Vite config eval.
              syncActiveDesignSystem({ server, allowRestart: true });
            }
            return;
          }

          const parsed = parseRepoUrl(repoUrl);
          const clonePath = path.join(root, "repos", parsed.slug);

          const alreadyCloned = await fsp
            .access(clonePath)
            .then(() => true)
            .catch(() => false);

          if (!alreadyCloned) {
            const authedUrl = token
              ? parsed.cloneUrl.replace("https://", `https://${encodeURIComponent(token)}@`)
              : parsed.cloneUrl;
            await fsp.mkdir(path.join(root, "repos"), { recursive: true });
            try {
              await run(`git clone --depth 1 ${JSON.stringify(authedUrl)} ${JSON.stringify(clonePath)}`, {
                cwd: root,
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

          await fsp.mkdir(path.join(root, "render-configs"), { recursive: true });
          await fsp.writeFile(
            path.join(root, "workspace.json"),
            JSON.stringify({ designSystem: { slug: parsed.slug, repoUrl: parsed.cloneUrl } }, null, 2) + "\n",
          );

          currentStatus = { status: "idle" };
          lastProcessedConfigJson = null;
          regenerate(root); // clears out any previously active design system's generated files
          syncThemeCssWatch(server); // drop the watch on whichever design system was active before

          const alreadyConfigured = await fsp
            .access(renderConfigPath(root, parsed.slug))
            .then(() => true)
            .catch(() => false);

          sendJson(res, 200, {
            ok: true,
            slug: parsed.slug,
            alreadyCloned,
            alreadyConfigured,
            instructions: buildHandoffInstructions({
              slug: parsed.slug,
              isLocal: false,
              repoUrl: parsed.cloneUrl,
              location: `./repos/${parsed.slug}`,
              renderConfigPath: `./render-configs/${parsed.slug}.json`,
            }),
          });

          if (alreadyConfigured) {
            // Re-importing a repo that already has a config from before.
            syncActiveDesignSystem({ server, allowRestart: true });
          }
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      server.middlewares.use("/api/workspace/status", async (_req, res) => {
        try {
          const ws = loadWorkspace(root);
          const slug = ws.designSystem?.slug;
          if (!slug) return sendJson(res, 200, { ok: true, designSystem: null });

          const isLocal = Boolean(ws.designSystem!.localPath);
          const sourceLocation = isLocal ? ws.designSystem!.localPath! : path.join(root, "repos", slug);
          // "cloned" here really means "present at its expected location" —
          // for a local source that's just confirming the folder still
          // exists where workspace.json says it does (it could have moved
          // again, or been deleted).
          const cloned = await fsp
            .access(sourceLocation)
            .then(() => true)
            .catch(() => false);
          const config = loadRenderConfig(root, slug);
          // currentStatus is only updated by specific triggers (boot, watcher
          // events) and can otherwise go stale relative to the files on disk
          // (e.g. a config removed by something other than the watched
          // add/change/unlink path) — never report "ready" when there's
          // actually no config for the active slug.
          const setup = config ? currentStatus : { status: "idle" as const };

          sendJson(res, 200, {
            ok: true,
            designSystem: {
              slug,
              repoUrl: ws.designSystem!.repoUrl ?? null,
              localPath: ws.designSystem!.localPath ?? null,
              cloned,
              configured: Boolean(config),
              // Only knowable up front for the "components" fallback — an
              // entryPoint-based config's real count only exists once the
              // browser actually evaluates the module (registry.ts's
              // classification runs client-side, deliberately not
              // duplicated server-side just to produce this number).
              componentCount: config ? (config.components?.length ?? null) : 0,
              setup,
              instructions: config
                ? null
                : buildHandoffInstructions(
                    isLocal
                      ? { slug, isLocal: true, location: sourceLocation, renderConfigPath: `./render-configs/${slug}.json` }
                      : {
                          slug,
                          isLocal: false,
                          repoUrl: ws.designSystem!.repoUrl!,
                          location: `./repos/${slug}`,
                          renderConfigPath: `./render-configs/${slug}.json`,
                        },
                  ),
            },
          });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
    },
  };
}
