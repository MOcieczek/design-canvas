import { useSyncExternalStore } from "react";

/**
 * Projects: named screens folders the canvas can switch between (see vite-plugins/projects.ts).
 * Each browser tab picks its own; the choice is remembered per origin, and every request to the
 * server names it. A tab that hasn't chosen gets the server's default project.
 */
const KEY = "design-canvas:project";

let chosen: string | null = null;
try {
  chosen = localStorage.getItem(KEY);
} catch {
  // storage blocked: the default project
}

/** The project this tab asked for (null: the server's default). */
export const chosenProject = () => chosen;

/** Adds the project to an API URL. */
export function withProject(url: string): string {
  return chosen ? `${url}${url.includes("?") ? "&" : "?"}project=${encodeURIComponent(chosen)}` : url;
}

/** The project actually showing, and the server's default (known after the first list). */
let resolved: { id: string; defaultId: string } | null = null;
const listeners = new Set<() => void>();
export function setResolvedProject(id: string, defaultId: string) {
  if (resolved?.id === id && resolved.defaultId === defaultId) return;
  resolved = { id, defaultId };
  listeners.forEach((l) => l());
}

/**
 * A localStorage key for this project's own view (layout, pan, zoom). The default project keeps
 * the plain key, so what was saved before projects existed still applies; the others get a suffix.
 */
export function projectKey(base: string): string {
  return resolved && resolved.id !== resolved.defaultId ? `${base}:${resolved.id}` : base;
}

/** Switches this tab to another project. The page reloads, so nothing of the old one lingers. */
export function selectProject(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // storage blocked: can't remember it
  }
  window.location.reload();
}

export type ProjectInfo = { id: string; name: string; scope: "canvas" | "external" };
type ProjectList = { projects: ProjectInfo[]; defaultId: string } | null;
let list: ProjectList = null;
let loading = false;

function load() {
  if (loading || list) return;
  loading = true;
  fetch("/api/projects")
    .then((r) => r.json())
    .then((body: { ok: boolean; projects: ProjectInfo[]; default: string }) => {
      if (body.ok) list = { projects: body.projects, defaultId: body.default };
      listeners.forEach((l) => l());
    })
    .catch(() => {})
    .finally(() => (loading = false));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The available projects and the one showing (null until known). */
export function useProjects(): { projects: ProjectInfo[]; current: string } | null {
  load();
  const snapshotList = useSyncExternalStore(subscribe, () => list);
  const snapshotResolved = useSyncExternalStore(subscribe, () => resolved);
  if (!snapshotList) return null;
  const known = (id: string | null | undefined) => (id && snapshotList.projects.some((p) => p.id === id) ? id : null);
  return { projects: snapshotList.projects, current: known(snapshotResolved?.id) ?? known(chosen) ?? snapshotList.defaultId };
}
