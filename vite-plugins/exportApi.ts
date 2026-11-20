import type { Plugin, ViteDevServer } from "vite";
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson } from "./httpUtil.ts";
import { readWorkspace, requireApp } from "./workspace/config.mjs";
import { describeAppLink } from "./workspace/appLink.mjs";

const run = promisify(execFile);

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Export/PR needs real filesystem + git access, which a browser SPA can't
 * do. This plugin adds dev-server-only endpoints that run in the same Node
 * process already hosting Vite, reusing the app's own spec/render/serialize
 * modules via ssrLoadModule so there's exactly one implementation of
 * "spec -> component tree -> output" for the canvas and for exports.
 */
export function exportApiPlugin(toolRoot: string): Plugin {
  const specsDir = path.join(toolRoot, "specs");

  /** Every spec file, parsed (read straight from disk — never imported, so the
   * spec files stay out of Vite's module graph and saving one can't reload the page). */
  async function readSpecs(): Promise<any[]> {
    const out: any[] = [];
    for (const file of (await fs.readdir(specsDir).catch(() => [] as string[])).sort()) {
      if (!file.endsWith(".json")) continue;
      try {
        out.push(JSON.parse(await fs.readFile(path.join(specsDir, file), "utf-8")));
      } catch {
        // not a spec file we understand
      }
    }
    return out;
  }

  return {
    name: "design-canvas-export-api",
    // A spec file changing is announced to the canvas by the watcher below; it
    // must not make Vite reload the page and lose the live editing state.
    handleHotUpdate({ file }) {
      if (file.startsWith(specsDir) && file.endsWith(".json")) return [];
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use("/api/export/pr", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId } = await readJsonBody(req);

          const { serializeSpecToJSX, specFileName, specComponentName } = await server.ssrLoadModule(
            "/src/spec/serializeToJSX.ts",
          );

          const spec = await readSpecs().then((all) => all.find((s: any) => s.id === specId));
          if (!spec) throw new Error(`Unknown spec id "${specId}"`);

          // Throws if the spec references anything outside the design system.
          const jsx = serializeSpecToJSX(spec);
          const fileName = specFileName(spec);
          const componentName = specComponentName(spec);

          // The app comes ONLY from workspace.json (app.path) — read in place,
          // not owned or cloned by this tool. No fallback: an app that isn't
          // configured is a real "not set up yet" state, not something to
          // paper over with a stand-in.
          const { config: ws, error: workspaceError } = readWorkspace(toolRoot);
          if (workspaceError) throw new Error(workspaceError);
          if (!ws) throw new Error("No workspace.json — import a design system and configure an app first.");
          const app = requireApp(ws);
          const appDir = app.path;

          const isGitRepo = await run("git", ["rev-parse", "--is-inside-work-tree"], { cwd: appDir })
            .then(() => true)
            .catch(() => false);
          if (!isGitRepo) throw new Error(`${appDir} exists but is not a git repository.`);

          const branch = `design-canvas/${slugify(spec.name)}-${Date.now()}`;
          const relFilePath = path.join(app.screensDir, fileName);
          const absFilePath = path.join(appDir, relFilePath);

          await run("git", ["checkout", "-b", branch], { cwd: appDir });
          await fs.mkdir(path.dirname(absFilePath), { recursive: true });
          await fs.writeFile(absFilePath, jsx, "utf-8");
          await run("git", ["add", relFilePath], { cwd: appDir });
          await run(
            "git",
            [
              "-c",
              "user.name=Design Canvas",
              "-c",
              "user.email=design-canvas@local",
              "commit",
              "-m",
              `Add ${componentName} screen (via Design Canvas)`,
            ],
            { cwd: appDir },
          );

          const token = process.env.GITHUB_TOKEN;
          const { stdout: remoteOut } = await run("git", ["remote", "get-url", "origin"], {
            cwd: appDir,
          }).catch(() => ({ stdout: "" }));
          const hasRemote = Boolean(remoteOut.trim());

          // Canvas and app must render the same design system; say so if they don't.
          const link = await describeAppLink(ws);
          const linkWarnings = link.ok ? [] : link.problems;

          if (!token || !hasRemote) {
            sendJson(res, 200, {
              ok: true,
              stage: "local-commit",
              branch,
              file: relFilePath,
              linkWarnings,
              message: !hasRemote
                ? `Committed locally on branch "${branch}". ${appDir} has no "origin" remote configured, so push + PR were skipped.`
                : `Committed locally on branch "${branch}". Set GITHUB_TOKEN in this dev server's environment to push and open a PR.`,
            });
            return;
          }

          // Real push + PR path — only reachable once a remote and token are configured.
          await run("git", ["push", "-u", "origin", branch], { cwd: appDir });

          const { Octokit } = await import("@octokit/rest");
          const octokit = new Octokit({ auth: token });
          const remoteUrl = remoteOut.trim();
          const match = remoteUrl.match(/[:/]([^/]+)\/([^/.]+?)(\.git)?$/);
          if (!match) throw new Error(`Could not parse owner/repo from remote "${remoteUrl}"`);
          const [, owner, repo] = match;

          const { stdout: headRef } = await run(
            "git",
            ["symbolic-ref", "refs/remotes/origin/HEAD"],
            { cwd: appDir },
          ).catch(() => ({ stdout: "refs/remotes/origin/main" }));
          const base = headRef.trim().split("/").pop() || "main";

          const pr = await octokit.pulls.create({
            owner,
            repo,
            title: `Add ${componentName} screen`,
            head: branch,
            base,
            body: `Composed on the Design Canvas from the linked design system. Spec: \`${spec.id}\`.`,
          });

          sendJson(res, 200, { ok: true, stage: "pr-opened", branch, url: pr.data.html_url, linkWarnings });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err), stack: err?.stack });
        }
      });

      // All spec files, parsed — the canvas editor loads its frames from here
      // (not via an import, so saving a frame doesn't hot-reload the app).
      server.middlewares.use("/api/specs/list", async (_req, res) => {
        try {
          sendJson(res, 200, { ok: true, specs: await readSpecs() });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
      // Tell the page when a spec file changes on disk (an edit from outside the canvas).
      server.watcher.add(specsDir);
      const notify = (file: string) => {
        if (file.startsWith(specsDir) && file.endsWith(".json")) server.ws.send({ type: "custom", event: "design-canvas:specs-changed", data: {} });
      };
      server.watcher.on("add", notify);
      server.watcher.on("change", notify);
      server.watcher.on("unlink", notify);

      // "Compose this sketch": a click on the canvas leaves a line in
      // compose-requests.jsonl (git-ignored), which a Claude session can watch.
      server.middlewares.use("/api/compose/request", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId, name } = await readJsonBody(req);
          if (!specId) throw new Error("Missing specId");
          let file: string | null = null;
          for (const f of await fs.readdir(specsDir)) {
            if (!f.endsWith(".json")) continue;
            try {
              if (JSON.parse(await fs.readFile(path.join(specsDir, f), "utf-8")).id === specId) file = path.join("specs", f);
            } catch {
              // not a spec file
            }
          }
          if (!file) throw new Error(`No spec file found for id "${specId}"`);
          await fs.appendFile(path.join(toolRoot, "compose-requests.jsonl"), JSON.stringify({ time: new Date().toISOString(), specId, name, file }) + "\n", "utf-8");
          sendJson(res, 200, { ok: true, file });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      // Create or overwrite a spec file (the canvas editor's save, and seeding
      // the example screens). The file is named after the spec id the first time.
      server.middlewares.use("/api/specs/save", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { spec } = await readJsonBody(req);
          if (!spec || typeof spec.id !== "string" || !spec.id || !spec.root || typeof spec.name !== "string") {
            throw new Error("A spec needs an id, a name and a root");
          }
          await fs.mkdir(specsDir, { recursive: true });
          let target: string | null = null;
          for (const file of await fs.readdir(specsDir)) {
            if (!file.endsWith(".json")) continue;
            try {
              const parsed = JSON.parse(await fs.readFile(path.join(specsDir, file), "utf-8"));
              if (parsed.id === spec.id) {
                target = path.join(specsDir, file);
                break;
              }
            } catch {
              // not a spec file
            }
          }
          if (!target) target = path.join(specsDir, `${slugify(spec.id) || "spec"}.json`);
          // Write to a temp file and rename it into place, so a reader (the
          // canvas refreshing on the file-changed notice) never sees half a file.
          const tmp = `${target}.tmp`;
          await fs.writeFile(tmp, JSON.stringify(spec, null, 2) + "\n", "utf-8");
          await fs.rename(tmp, target);
          sendJson(res, 200, { ok: true, file: path.relative(toolRoot, target) });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      server.middlewares.use("/api/specs/delete", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId } = await readJsonBody(req);
          if (!specId) throw new Error("Missing specId");

          const files = await fs.readdir(specsDir);

          let targetFile: string | null = null;
          for (const file of files) {
            if (!file.endsWith(".json")) continue;
            const full = path.join(specsDir, file);
            try {
              const parsed = JSON.parse(await fs.readFile(full, "utf-8"));
              if (parsed.id === specId) {
                targetFile = full;
                break;
              }
            } catch {
              // Not valid JSON — not a spec file we understand, skip it.
            }
          }

          if (!targetFile) throw new Error(`No spec file found for id "${specId}"`);

          await fs.unlink(targetFile);
          sendJson(res, 200, { ok: true, file: path.relative(toolRoot, targetFile) });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
    },
  };
}
