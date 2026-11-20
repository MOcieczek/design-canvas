import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Projects: named screens folders the canvas can switch between.
 *
 * - "canvas" is always there: the canvas's own test screens (./specs).
 * - ./projects.json (local, git-ignored) lists the others:
 *     { "projects": [ { "name": "Skeptic DS", "specs": "~/canvas-screens/skeptic-ds" }, … ] }
 *   `specs` is a folder, or a list of folders (new screens go to the first).
 * - Started with CANVAS_SPECS=<folder(s)>, that is the default project (matching a listed
 *   project when the folders are the same, else "This session"); otherwise the default is "canvas".
 *
 * Each browser tab picks its project (it sends the id with every request), so the server holds
 * no "current project" and two tabs can show two projects.
 */
export type Project = { id: string; name: string; dirs: string[]; scope: "canvas" | "external" };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "project";
const home = (p: string) => path.resolve(p.trim().replace(/^~(?=$|\/)/, process.env.HOME ?? "~"));
const sameDirs = (a: string[], b: string[]) => a.length === b.length && a.every((d, i) => d === b[i]);

export function createProjects(toolRoot: string) {
  const ownDir = path.join(toolRoot, "specs");
  const file = path.join(toolRoot, "projects.json");
  const envDirs = (process.env.CANVAS_SPECS ?? "").split(path.delimiter).map((p) => p.trim()).filter(Boolean).map(home);

  function readList(): { list: Project[]; defaultId: string } {
    const list: Project[] = [{ id: "canvas", name: "Canvas test screens", dirs: [ownDir], scope: "canvas" }];
    try {
      const parsed = JSON.parse(readFileSync(file, "utf-8")) as { projects?: { name?: string; specs?: string | string[] }[] };
      for (const p of parsed.projects ?? []) {
        const specs = (Array.isArray(p.specs) ? p.specs : p.specs ? [p.specs] : []).map(home);
        if (!p.name || specs.length === 0) continue;
        let id = slug(p.name);
        while (list.some((x) => x.id === id)) id += "-2";
        list.push({ id, name: p.name, dirs: specs, scope: "external" });
      }
    } catch {
      // no projects file (or not valid): only the canvas's own screens
    }
    let defaultId = "canvas";
    if (envDirs.length > 0) {
      const match = list.find((p) => p.id !== "canvas" && sameDirs(p.dirs, envDirs));
      if (match) defaultId = match.id;
      else {
        list.push({ id: "session", name: `This session (${path.basename(envDirs[0])})`, dirs: envDirs, scope: "external" });
        defaultId = "session";
      }
    }
    return { list, defaultId };
  }

  return {
    file,
    /** Every project, and which one a tab that hasn't chosen gets. */
    list: () => readList(),
    /** The project a request asks for (`?project=<id>`), else the default. */
    resolve(url: string | undefined): Project {
      const { list, defaultId } = readList();
      const wanted = new URL(url ?? "/", "http://canvas.local").searchParams.get("project");
      return list.find((p) => p.id === wanted) ?? list.find((p) => p.id === defaultId)!;
    },
    /** Every folder of every project (to watch). */
    allDirs: () => [...new Set(readList().list.flatMap((p) => p.dirs))],
    composeLog: (project: Project) => (project.scope === "external" ? path.join(project.dirs[0], "compose-requests.jsonl") : path.join(toolRoot, "compose-requests.jsonl")),
  };
}
