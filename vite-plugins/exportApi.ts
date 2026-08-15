import type { Plugin, ViteDevServer } from "vite";
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson } from "./httpUtil.ts";
import { loadWorkspace } from "./workspace/generate.mjs";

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
export function exportApiPlugin(): Plugin {
  return {
    name: "design-canvas-export-api",
    configureServer(server: ViteDevServer) {
      server.middlewares.use("/api/export/pr", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId } = await readJsonBody(req);

          const { loadSpecs } = await server.ssrLoadModule("/src/spec/loadSpecs.ts");
          const { serializeSpecToJSX, specFileName, specComponentName } = await server.ssrLoadModule(
            "/src/spec/serializeToJSX.ts",
          );

          const spec = loadSpecs().find((s: any) => s.id === specId);
          if (!spec) throw new Error(`Unknown spec id "${specId}"`);

          // Throws if the spec references anything outside the design system.
          const jsx = serializeSpecToJSX(spec);
          const fileName = specFileName(spec);
          const componentName = specComponentName(spec);

          // `app.localPath` in workspace.json (mirrors designSystem.localPath) points
          // Open PR at a real app repo elsewhere on disk — not owned or cloned by
          // this tool, same as a local-folder design system. No bundled fallback:
          // an app repo not being configured is a real "you haven't set this up
          // yet" state, not something to paper over with a mock stand-in.
          const ws = loadWorkspace(process.cwd());
          if (!ws.app?.localPath) {
            throw new Error(
              `No app repo configured. Add { "app": { "localPath": "<absolute path>" } } to workspace.json, pointing at a real local clone of the app to target.`,
            );
          }
          const appDir = path.resolve(ws.app.localPath);
          const appExists = await fs
            .access(appDir)
            .then(() => true)
            .catch(() => false);
          if (!appExists) {
            throw new Error(`${appDir} (workspace.json's app.localPath) does not exist.`);
          }

          const isGitRepo = await run("git", ["rev-parse", "--is-inside-work-tree"], { cwd: appDir })
            .then(() => true)
            .catch(() => false);
          if (!isGitRepo) throw new Error(`${appDir} exists but is not a git repository.`);

          const branch = `design-canvas/${slugify(spec.name)}-${Date.now()}`;
          const relFilePath = path.join("src", "screens", fileName);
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

          if (!token || !hasRemote) {
            sendJson(res, 200, {
              ok: true,
              stage: "local-commit",
              branch,
              file: relFilePath,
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

          sendJson(res, 200, { ok: true, stage: "pr-opened", branch, url: pr.data.html_url });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err), stack: err?.stack });
        }
      });

      server.middlewares.use("/api/specs/delete", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId } = await readJsonBody(req);
          if (!specId) throw new Error("Missing specId");

          const specsDir = path.resolve(process.cwd(), "specs");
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
          sendJson(res, 200, { ok: true, file: path.relative(process.cwd(), targetFile) });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
    },
  };
}
