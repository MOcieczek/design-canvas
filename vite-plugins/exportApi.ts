import { createHash } from "node:crypto";
import type { Plugin, ViteDevServer } from "vite";
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson } from "./httpUtil.ts";
import { readWorkspace, requireApp } from "./workspace/config.mjs";
import { loadRenderConfig } from "./workspace/generate.mjs";
import { describeAppLink } from "./workspace/appLink.mjs";
import { createProjects, type Project } from "./projects.ts";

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
  // Where screens live: see projects.ts. Every request names its project (`?project=<id>`), so
  // each browser tab can show a different one.
  const projects = createProjects(toolRoot);
  const inSpecDirs = (file: string) => projects.allDirs().some((d) => file.startsWith(d + path.sep)) && file.endsWith(".json");
  const shown = (file: string) => (file.startsWith(toolRoot + path.sep) ? path.relative(toolRoot, file) : file);

  /** The file holding the spec with this id, in any of the project's folders. */
  async function findSpecFile(project: Project, specId: string): Promise<string | null> {
    for (const dir of project.dirs) {
      for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
        if (!f.endsWith(".json")) continue;
        try {
          if (JSON.parse(await fs.readFile(path.join(dir, f), "utf-8")).id === specId) return path.join(dir, f);
        } catch {
          // not a spec file
        }
      }
    }
    return null;
  }

  /** Every spec file of the project, parsed (read straight from disk — never imported, so the
   * spec files stay out of Vite's module graph and saving one can't reload the page). */
  async function readSpecs(project: Project): Promise<any[]> {
    const out: any[] = [];
    for (const dir of project.dirs) {
      for (const file of (await fs.readdir(dir).catch(() => [] as string[])).sort()) {
        if (!file.endsWith(".json")) continue;
        try {
          out.push(JSON.parse(await fs.readFile(path.join(dir, file), "utf-8")));
        } catch {
          // not a spec file we understand
        }
      }
    }
    return out;
  }

  return {
    name: "design-canvas-export-api",
    // A spec file changing is announced to the canvas by the watcher below; it
    // must not make Vite reload the page and lose the live editing state.
    handleHotUpdate({ file }) {
      if (inSpecDirs(file)) return [];
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use("/api/export/pr", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId } = await readJsonBody(req);

          const { serializeSpecToJSX, specFileName, specComponentName } = await server.ssrLoadModule(
            "/src/spec/serializeToJSX.ts",
          );

          const spec = await readSpecs(projects.resolve(req.url)).then((all) => all.find((s: any) => s.id === specId));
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
      server.middlewares.use("/api/specs/list", async (req, res) => {
        try {
          // `scope`: "canvas" when these are the canvas's own test screens, "external" when a session
          // brought its own folder (the canvas then doesn't offer or add its example screens).
          const project = projects.resolve(req.url);
          sendJson(res, 200, { ok: true, specs: await readSpecs(project), scope: project.scope, project: project.id, defaultProject: projects.list().defaultId });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
      // Where a project's frames sit and how the view is panned/zoomed: kept here, per project,
      // not in the browser, so it survives a different port, browser or cleared site data.
      server.middlewares.use("/api/canvas-state", async (req, res) => {
        try {
          const project = projects.resolve(req.url);
          const dir = path.join(toolRoot, ".canvas-state");
          const file = path.join(dir, `${project.id}.json`);
          if (req.method === "POST") {
            const state = await readJsonBody(req);
            await fs.mkdir(dir, { recursive: true });
            const tmp = `${file}.tmp`;
            await fs.writeFile(tmp, JSON.stringify(state) + "\n", "utf-8");
            await fs.rename(tmp, file);
            return sendJson(res, 200, { ok: true });
          }
          const state = await fs.readFile(file, "utf-8").then((t) => JSON.parse(t)).catch(() => null);
          sendJson(res, 200, { ok: true, state });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
      // Assets a screen points at (`/demo/avatar.webp`) are looked for in the project's own
      // `<project folder>/public/`, then in the design system's public folders (the render-config's
      // `theme.publicDirs`, e.g. its sandbox's demo images), so nothing has to be copied into this
      // repo. Only pictures and fonts are served this way.
      const designSystemPublicDirs = (): string[] => {
        try {
          const { config } = readWorkspace(toolRoot);
          if (!config) return [];
          const dirs = (loadRenderConfig(config)?.theme?.publicDirs ?? []) as string[];
          return dirs.map((d) => path.join(config.designSystem.path, d));
        } catch {
          return [];
        }
      };
      const ASSET_TYPES: Record<string, string> = {
        ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
        ".svg": "image/svg+xml", ".avif": "image/avif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
      };
      server.middlewares.use(async (req, res, next) => {
        try {
          if ((req.method !== "GET" && req.method !== "HEAD") || !req.url) return next();
          const pathname = decodeURIComponent(new URL(req.url, "http://canvas.local").pathname);
          const type = ASSET_TYPES[path.extname(pathname).toLowerCase()];
          if (!type || pathname.startsWith("/@") || pathname.startsWith("/src/") || pathname.startsWith("/node_modules/")) return next();
          // Prefer the project this request names; else any project that has the file.
          const wanted = projects.resolve(req.url);
          const { list } = projects.list();
          const roots = [
            ...[wanted, ...list.filter((p) => p.id !== wanted.id)].flatMap((project) => project.dirs.map((dir) => path.join(dir, "public"))),
            ...designSystemPublicDirs(),
          ];
          for (const root of roots) {
            const file = path.join(root, pathname);
            if (!file.startsWith(root + path.sep)) continue;
            const body = await fs.readFile(file).catch(() => null);
            if (!body) continue;
            res.statusCode = 200;
            res.setHeader("Content-Type", type);
            res.setHeader("Cache-Control", "no-cache");
            // An SVG opened on its own must not run scripts as the canvas.
            if (type === "image/svg+xml") res.setHeader("Content-Security-Policy", "sandbox");
            return res.end(req.method === "HEAD" ? undefined : body);
          }
          next();
        } catch {
          next();
        }
      });

      // An image uploaded from the inspector: written beside the screen that uses it, in that
      // folder's `public/uploads/` (served by the handler above), named for its content.
      const UPLOAD_TYPES: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif", "image/svg+xml": ".svg", "image/avif": ".avif" };
      const UPLOAD_MAX = 10 * 1024 * 1024;
      server.middlewares.use("/api/assets/upload", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          // An image content type can't be sent cross-site without a preflight.
          const ext = UPLOAD_TYPES[req.headers["content-type"] ?? ""];
          if (!ext) return sendJson(res, 415, { ok: false, error: "Not an image type the canvas takes" });
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size <= UPLOAD_MAX) chunks.push(chunk);
          }
          if (size === 0) return sendJson(res, 400, { ok: false, error: "The file is empty" });
          if (size > UPLOAD_MAX) return sendJson(res, 413, { ok: false, error: "The image is over 10 MB" });
          const body = Buffer.concat(chunks);

          const params = new URL(req.url ?? "/", "http://canvas.local").searchParams;
          const project = projects.resolve(req.url);
          const specFile = await findSpecFile(project, params.get("spec") ?? "");
          const dir = path.join(specFile ? path.dirname(specFile) : project.dirs[0], "public", "uploads");
          const base = (params.get("name") ?? "").replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60) || "image";
          const name = `${base}-${createHash("sha1").update(body).digest("hex").slice(0, 8)}${ext}`;
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(path.join(dir, name), body);
          sendJson(res, 200, { ok: true, src: `/uploads/${name}` });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      // The copy/paste clipboard: shared by every project and every canvas on this machine, so a
      // component copied in one project can be pasted in another.
      server.middlewares.use("/api/clipboard", async (req, res) => {
        try {
          const dir = path.join(toolRoot, ".canvas-state");
          const file = path.join(dir, "clipboard.json");
          if (req.method === "POST") {
            const clip = await readJsonBody(req);
            await fs.mkdir(dir, { recursive: true });
            await fs.writeFile(file, JSON.stringify(clip) + "\n", "utf-8");
            return sendJson(res, 200, { ok: true });
          }
          const clip = await fs.readFile(file, "utf-8").then((t) => JSON.parse(t)).catch(() => null);
          sendJson(res, 200, { ok: true, clip });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
      // The projects a tab can switch between.
      server.middlewares.use("/api/projects", (_req, res) => {
        const { list, defaultId } = projects.list();
        sendJson(res, 200, { ok: true, projects: list.map((p) => ({ id: p.id, name: p.name, scope: p.scope })), default: defaultId });
      });
      // Tell the page when a spec file changes on disk (an edit from outside the canvas).
      // Every project's folders are watched (a change in any announces itself; each tab refetches its own project).
      const watch = () => {
        for (const dir of projects.allDirs()) server.watcher.add(dir);
      };
      watch();
      server.watcher.add(projects.file);
      server.watcher.on("change", (f) => f === projects.file && watch());
      server.watcher.on("add", (f) => f === projects.file && watch());
      const notify = (file: string) => {
        if (inSpecDirs(file)) server.ws.send({ type: "custom", event: "design-canvas:specs-changed", data: {} });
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
          const project = projects.resolve(req.url);
          const found = await findSpecFile(project, specId);
          const file = found ? shown(found) : null;
          if (!file) throw new Error(`No spec file found for id "${specId}"`);
          await fs.appendFile(projects.composeLog(project), JSON.stringify({ time: new Date().toISOString(), specId, name, file }) + "\n", "utf-8");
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
          const project = projects.resolve(req.url);
          const writeDir = project.dirs[0];
          await fs.mkdir(writeDir, { recursive: true });
          // An existing screen is saved where it is; a new one goes to the project's first folder.
          let target = await findSpecFile(project, spec.id);
          if (!target) target = path.join(writeDir, `${slugify(spec.id) || "spec"}.json`);
          // Write to a temp file and rename it into place, so a reader (the
          // canvas refreshing on the file-changed notice) never sees half a file.
          const tmp = `${target}.tmp`;
          await fs.writeFile(tmp, JSON.stringify(spec, null, 2) + "\n", "utf-8");
          await fs.rename(tmp, target);
          sendJson(res, 200, { ok: true, file: shown(target) });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });

      server.middlewares.use("/api/specs/delete", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        try {
          const { specId } = await readJsonBody(req);
          if (!specId) throw new Error("Missing specId");

          const targetFile = await findSpecFile(projects.resolve(req.url), specId);

          if (!targetFile) throw new Error(`No spec file found for id "${specId}"`);

          await fs.unlink(targetFile);
          sendJson(res, 200, { ok: true, file: shown(targetFile) });
        } catch (err: any) {
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
    },
  };
}
