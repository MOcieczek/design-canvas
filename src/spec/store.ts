import { setResolvedProject, withProject } from "./project";
import { useSyncExternalStore } from "react";
import type { Spec, SpecNode } from "./types";

/**
 * The canvas's frames, as the editor sees them. The files in ./specs are the
 * source of truth; this holds the live copy (so an edit shows at once), keeps
 * an undo history per frame, and writes each change back to its file.
 *
 * Frames are read over the dev server's API, not imported: that way saving a
 * frame (which rewrites its file) doesn't hot-reload the app and lose the
 * live state. A file changed from OUTSIDE the canvas (Claude editing a spec) is
 * announced by the server and picked up here.
 */

type History = { past: SpecNode[]; future: SpecNode[] };

let specs: Spec[] = [];
let loaded = false;
/** "canvas": the canvas's own test screens (./specs). "external": a session brought its own
 * folder (CANVAS_SPECS), so the canvas doesn't seed or offer its example screens. */
let scope: "canvas" | "external" = "canvas";
const histories = new Map<string, History>();
/** JSON of what this canvas last wrote (or read) per frame — to tell its own
 * writes from outside edits when a file-changed notice arrives. */
const known = new Map<string, string>();
const listeners = new Set<() => void>();
const saveTimers = new Map<string, number>();
const inFlight = new Set<string>();

function emit() {
  specs = [...specs];
  listeners.forEach((l) => l());
}

function history(id: string): History {
  let h = histories.get(id);
  if (!h) histories.set(id, (h = { past: [], future: [] }));
  return h;
}

async function writeSpec(spec: Spec) {
  const json = JSON.stringify(spec);
  known.set(spec.id, json);
  inFlight.add(spec.id);
  const res = await fetch(withProject("/api/specs/save"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spec }),
  }).finally(() => inFlight.delete(spec.id));
  const body = await res.json();
  if (!body.ok) console.error(`[design-canvas] couldn't save "${spec.name}":`, body.error);
}

function scheduleSave(id: string) {
  window.clearTimeout(saveTimers.get(id));
  saveTimers.set(
    id,
    window.setTimeout(() => {
      saveTimers.delete(id);
      const spec = specs.find((s) => s.id === id);
      if (spec) void writeSpec(spec);
    }, 300),
  );
}

/** Reads ./specs from the server and folds it into the live set. */
async function refresh() {
  const res = await fetch(withProject("/api/specs/list"));
  const body = (await res.json()) as { ok: boolean; specs: Spec[]; scope?: "canvas" | "external"; project?: string; defaultProject?: string };
  if (!body.ok) return;
  if (body.project) setResolvedProject(body.project, body.defaultProject ?? body.project);
  scope = body.scope ?? "canvas";
  const files = body.specs;
  const next: Spec[] = [];
  for (const file of files) {
    const json = JSON.stringify(file);
    const mine = specs.find((s) => s.id === file.id);
    if (mine && (known.get(file.id) === json || saveTimers.has(file.id) || inFlight.has(file.id) || JSON.stringify(mine) === json)) {
      next.push(mine); // our own write (or an edit not yet saved): keep the live copy and its history
    } else {
      histories.delete(file.id);
      known.set(file.id, json);
      next.push(file);
    }
  }
  // Frames that exist only in memory (added, file not written yet).
  for (const mine of specs) if (!files.some((f) => f.id === mine.id) && (saveTimers.has(mine.id) || inFlight.has(mine.id) || !known.has(mine.id))) next.push(mine);
  for (const id of [...known.keys()]) if (!files.some((f) => f.id === id) && !next.some((s) => s.id === id)) known.delete(id);
  specs = next.sort((a, b) => a.name.localeCompare(b.name));
  loaded = true;
  listeners.forEach((l) => l());
}

void refresh();
import.meta.hot?.on("design-canvas:specs-changed", () => void refresh());

export function getSpecs(): Spec[] {
  return specs;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useSpecs(): Spec[] {
  return useSyncExternalStore(subscribe, getSpecs);
}

/** False until the frames have been read from ./specs the first time. */
export function useSpecsLoaded(): boolean {
  return useSyncExternalStore(subscribe, () => loaded);
}

/** Whether the screens shown are the canvas's own or a session's own folder. */
export function useSpecScope(): "canvas" | "external" {
  return useSyncExternalStore(subscribe, () => scope);
}

/** Replaces one frame's tree (an edit), recording it for undo and saving it. */
export function commitRoot(id: string, root: SpecNode) {
  const current = specs.find((s) => s.id === id);
  if (!current || current.root === root) return;
  const h = history(id);
  h.past.push(current.root);
  if (h.past.length > 100) h.past.shift();
  h.future = [];
  specs = specs.map((s) => (s.id === id ? { ...s, root } : s));
  emit();
  scheduleSave(id);
}

/** Whether there is something to undo / redo for a frame. */
export function canUndo(id: string): boolean {
  return (histories.get(id)?.past.length ?? 0) > 0;
}
export function canRedo(id: string): boolean {
  return (histories.get(id)?.future.length ?? 0) > 0;
}

export function undo(id: string): boolean {
  const current = specs.find((s) => s.id === id);
  const h = history(id);
  const previous = h.past.pop();
  if (!current || !previous) return false;
  h.future.push(current.root);
  specs = specs.map((s) => (s.id === id ? { ...s, root: previous } : s));
  emit();
  scheduleSave(id);
  return true;
}

export function redo(id: string): boolean {
  const current = specs.find((s) => s.id === id);
  const h = history(id);
  const next = h.future.pop();
  if (!current || !next) return false;
  h.past.push(current.root);
  specs = specs.map((s) => (s.id === id ? { ...s, root: next } : s));
  emit();
  scheduleSave(id);
  return true;
}

/** Adds frames (a new design, the seeded examples) and writes them to ./specs. */
export async function addSpecs(added: Spec[]) {
  const ids = new Set(added.map((s) => s.id));
  specs = [...specs.filter((s) => !ids.has(s.id)), ...added].sort((a, b) => a.name.localeCompare(b.name));
  emit();
  await Promise.all(added.map(writeSpec));
}

/** Drops a frame from the live set (after its file was deleted). */
export function forgetSpec(id: string) {
  specs = specs.filter((s) => s.id !== id);
  histories.delete(id);
  known.delete(id);
  emit();
}


/** A new, empty sketch screen: a desktop-sized frame to drag components onto. */
export async function createBlankScreen(): Promise<Spec> {
  const taken = new Set(specs.map((s) => s.name));
  let n = 1;
  while (taken.has(`Screen ${n}`)) n++;
  const spec: Spec = {
    id: `screen-${Date.now().toString(36)}`,
    name: `Screen ${n}`,
    frame: { width: 1280, height: 800 },
    sketch: true,
    root: { component: "Stack", props: { direction: "column" } },
  };
  await addSpecs([spec]);
  return spec;
}
