import { chosenProject, setResolvedProject, withProject } from "./project";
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

/*
 * Saving. Every edit is written to its file 300ms after it's made. Until a write
 * succeeds, the frame is "unsaved": its live copy is also kept in localStorage, so
 * it survives the page reloading (Vite reloads it when a stopped dev server comes
 * back) and is written again on the next load. A failed write is retried every few
 * seconds, and while any write is failing the canvas shows a warning (useSaveError).
 */
const unsaved = new Set<string>();
const failed = new Map<string, string>();
const statusListeners = new Set<() => void>();
let retryTimer: number | undefined;
/** The project the frames belong to, known after the first list. */
let projectId: string | null = null;
const RETRY_MS = 3000;

const backupKey = () => `design-canvas:unsaved:${projectId ?? chosenProject() ?? "default"}`;
function readBackups(): Record<string, Spec> {
  try {
    return JSON.parse(localStorage.getItem(backupKey()) ?? "{}") as Record<string, Spec>;
  } catch {
    return {};
  }
}
function writeBackups(map: Record<string, Spec>) {
  try {
    if (Object.keys(map).length > 0) localStorage.setItem(backupKey(), JSON.stringify(map));
    else localStorage.removeItem(backupKey());
  } catch {
    // storage blocked or full: the retry still holds the edit in memory
  }
}
function backup(spec: Spec) {
  writeBackups({ ...readBackups(), [spec.id]: spec });
}
/** Drops a frame's backup; with `json`, only if the backup is exactly what was saved. */
function dropBackup(id: string, json?: string) {
  const map = readBackups();
  if (!(id in map) || (json !== undefined && JSON.stringify(map[id]) !== json)) return;
  delete map[id];
  writeBackups(map);
}

let saveError: string | null = null;
function updateStatus() {
  const next = failed.size > 0 ? [...failed.values()][0] : null;
  if (next === saveError) return;
  saveError = next;
  statusListeners.forEach((l) => l());
}

function scheduleRetry() {
  if (retryTimer !== undefined) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = undefined;
    for (const id of failed.keys()) {
      const spec = specs.find((s) => s.id === id);
      if (spec && !inFlight.has(id)) void writeSpec(spec);
    }
  }, RETRY_MS);
}

function emit() {
  specs = [...specs];
  listeners.forEach((l) => l());
}

function history(id: string): History {
  let h = histories.get(id);
  if (!h) histories.set(id, (h = { past: [], future: [] }));
  return h;
}

/** Writes a frame to its file. True when it's on disk; on failure it is retried and reported. */
async function writeSpec(spec: Spec): Promise<boolean> {
  const json = JSON.stringify(spec);
  known.set(spec.id, json);
  inFlight.add(spec.id);
  try {
    let res: Response;
    try {
      res = await fetch(withProject("/api/specs/save"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec }),
      });
    } catch {
      throw new Error("the canvas server isn't responding");
    }
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!body?.ok) throw new Error(body?.error ?? `the server answered ${res.status}`);
    // Done, unless the frame was edited again while this write was on its way.
    const live = specs.find((s) => s.id === spec.id);
    if (!live || JSON.stringify(live) === json) {
      unsaved.delete(spec.id);
      dropBackup(spec.id, json);
    }
    failed.delete(spec.id);
    updateStatus();
    return true;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[design-canvas] couldn't save "${spec.name}":`, reason);
    failed.set(spec.id, shortReason(reason));
    updateStatus();
    scheduleRetry();
    return false;
  } finally {
    inFlight.delete(spec.id);
  }
}

/** A save error in a few plain words, short enough for a one-line toast (the console keeps the full one). */
function shortReason(reason: string): string {
  if (/EACCES|EPERM|read-only/i.test(reason)) return "no permission to write the screen's folder";
  if (/ENOSPC/i.test(reason)) return "the disk is full";
  if (/ENOENT/i.test(reason)) return "the screen's folder is missing";
  return reason.length > 60 ? `${reason.slice(0, 57)}…` : reason;
}

/** Marks a frame as changed: backed up at once, written to its file shortly. */
function markUnsaved(spec: Spec) {
  unsaved.add(spec.id);
  backup(spec);
}

function scheduleSave(id: string) {
  const spec = specs.find((s) => s.id === id);
  if (spec) markUnsaved(spec);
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
  projectId = body.project ?? chosenProject() ?? "default";
  scope = body.scope ?? "canvas";
  const files = body.specs;
  const next: Spec[] = [];
  for (const file of files) {
    const json = JSON.stringify(file);
    const mine = specs.find((s) => s.id === file.id);
    if (mine && (known.get(file.id) === json || saveTimers.has(file.id) || inFlight.has(file.id) || unsaved.has(file.id) || JSON.stringify(mine) === json)) {
      next.push(mine); // our own write (or an edit not yet saved): keep the live copy and its history
    } else {
      histories.delete(file.id);
      known.set(file.id, json);
      next.push(file);
    }
  }
  // Frames that exist only in memory (added, file not written yet).
  for (const mine of specs) if (!files.some((f) => f.id === mine.id) && (saveTimers.has(mine.id) || inFlight.has(mine.id) || unsaved.has(mine.id) || !known.has(mine.id))) next.push(mine);
  for (const id of [...known.keys()]) if (!files.some((f) => f.id === id) && !next.some((s) => s.id === id)) known.delete(id);

  // First load: edits that never reached their file (the page reloaded, or the server was
  // down) come back from their backup and are written now.
  const restored: Spec[] = [];
  if (!loaded) {
    for (const saved of Object.values(readBackups())) {
      if (!saved?.id || !saved.root) continue;
      const i = next.findIndex((s) => s.id === saved.id);
      if (i >= 0 && JSON.stringify(next[i]) === JSON.stringify(saved)) {
        dropBackup(saved.id); // the file already has it
        continue;
      }
      if (i >= 0) next[i] = saved;
      else next.push(saved);
      unsaved.add(saved.id);
      restored.push(saved);
    }
  }

  specs = next.sort((a, b) => a.name.localeCompare(b.name));
  loaded = true;
  listeners.forEach((l) => l());
  for (const spec of restored) void writeSpec(spec);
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
  added.forEach(markUnsaved);
  await Promise.all(added.map(writeSpec));
}

/** Drops a frame from the live set (after its file was deleted). */
export function forgetSpec(id: string) {
  specs = specs.filter((s) => s.id !== id);
  histories.delete(id);
  known.delete(id);
  window.clearTimeout(saveTimers.get(id));
  saveTimers.delete(id);
  unsaved.delete(id);
  failed.delete(id);
  dropBackup(id);
  updateStatus();
  emit();
}

/** Writes every frame with an edit not yet on disk, now. True when all of them are saved. */
export async function flushSaves(): Promise<boolean> {
  for (const [id, timer] of saveTimers) {
    window.clearTimeout(timer);
    saveTimers.delete(id);
  }
  const pending = specs.filter((s) => unsaved.has(s.id));
  const results = await Promise.all(pending.map(writeSpec));
  return results.every(Boolean);
}

/** Why saving is failing right now, or null when every edit is on disk (or on its way). */
export function useSaveError(): string | null {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => saveError,
  );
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
