import { useSyncExternalStore } from "react";
import { withProject } from "./project";

/**
 * Where the frames sit and how the view is panned and zoomed, per project. Kept on the server
 * (.canvas-state/<project>.json) so it survives a different port, another browser or cleared
 * site data; localStorage stays as the fallback and for what was saved before this existed.
 */
export type ViewState = { layout?: Record<string, { x: number; y: number; width: number; height: number }>; pan?: { x: number; y: number }; zoom?: number };

let state: ViewState = {};
let loaded = false;
let pending: ViewState = {};
let timer: number | undefined;
const listeners = new Set<() => void>();

fetch(withProject("/api/canvas-state"))
  .then((r) => r.json())
  .then((body: { ok: boolean; state: ViewState | null }) => {
    if (body.ok && body.state) state = body.state;
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    listeners.forEach((l) => l());
  });

/** What the server has stored for this project (empty until the first save). */
export const serverViewState = () => state;

export function useViewStateLoaded(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => loaded,
  );
}

function flush(keepalive = false) {
  window.clearTimeout(timer);
  timer = undefined;
  if (Object.keys(pending).length === 0) return;
  state = { ...state, ...pending };
  pending = {};
  void fetch(withProject("/api/canvas-state"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
    keepalive,
  }).catch(() => {});
}

/** Saves part of the view state (soon, and always before the page goes away). */
export function saveViewState(partial: ViewState) {
  pending = { ...pending, ...partial };
  window.clearTimeout(timer);
  timer = window.setTimeout(() => flush(), 600);
}

window.addEventListener("pagehide", () => flush(true));
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush(true));
