import { useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import type { NodePath } from "../spec/ops";
import { parsePath } from "../spec/ops";

/**
 * (Window listeners here are capture-phase: a frame in edit mode swallows pointer
 * events below, and a drag must still see its own pointerup.)
 *
 * Pointer-driven drags for create mode: a component dragged out of the panel
 * onto a sketch frame, and a placed component moved around on its frame. (Not
 * the browser's drag-and-drop: the canvas is panned and zoomed, so positions are
 * worked out from the frame element's own on-screen box.)
 */

const THRESHOLD = 4;

type FrameHit = { el: HTMLElement; id: string };

/** The sketch frame under a screen point, if any. */
function frameAt(x: number, y: number): FrameHit | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const id = el.getAttribute?.("data-frame-id");
    if (id && el.getAttribute("data-frame-sketch") === "true") return { el: el as HTMLElement, id };
  }
  return null;
}

/** A screen point as a position inside the frame, in the frame's own pixels. */
export function localPoint(frame: HTMLElement, x: number, y: number): { x: number; y: number; scale: number } {
  const rect = frame.getBoundingClientRect();
  const scale = frame.offsetWidth > 0 ? rect.width / frame.offsetWidth : 1;
  return { x: (x - rect.left) / scale + frame.scrollLeft, y: (y - rect.top) / scale + frame.scrollTop, scale };
}

// ───────────────────────── Dragging from the panel ─────────────────────────

type PaletteDrag = { name: string; x: number; y: number; overFrame: string | null } | null;
let paletteDrag: PaletteDrag = null;
const listeners = new Set<() => void>();
const set = (next: PaletteDrag) => {
  paletteDrag = next;
  listeners.forEach((l) => l());
};

export function usePaletteDrag(): PaletteDrag {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => paletteDrag,
  );
}

export function startPaletteDrag(name: string, e: ReactPointerEvent, onDrop: (name: string, frameId: string, at: { x: number; y: number }) => void) {
  if (e.button !== 0) return;
  const startX = e.clientX;
  const startY = e.clientY;
  let dragging = false;

  const move = (ev: PointerEvent) => {
    if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < THRESHOLD) return;
    dragging = true;
    set({ name, x: ev.clientX, y: ev.clientY, overFrame: frameAt(ev.clientX, ev.clientY)?.id ?? null });
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    if (dragging) {
      const hit = frameAt(ev.clientX, ev.clientY);
      if (hit) {
        const p = localPoint(hit.el, ev.clientX, ev.clientY);
        onDrop(name, hit.id, { x: p.x - 24, y: p.y - 14 }); // the cursor holds the item near its top-left
      }
    }
    set(null);
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
}

// ───────────────────────── Moving a placed item ─────────────────────────

/** The placed item under a screen point on the given frame, with its path. */
export function sketchItemAt(x: number, y: number, specId: string): { el: HTMLElement; path: NodePath } | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!el.hasAttribute?.("data-sketch-item")) continue;
    const [id, path] = (el.getAttribute("data-spec-path") ?? "").split("|");
    if (id === specId) return { el: el as HTMLElement, path: parsePath(path) };
  }
  return null;
}

/** Drags a placed item; the wrapper follows the pointer directly and the new
 * position is committed once, on release. Returns true if it moved. */
export function startSketchMove(
  e: PointerEvent | ReactPointerEvent,
  item: { el: HTMLElement; start: { x: number; y: number } },
  frame: HTMLElement,
  onCommit: (to: { x: number; y: number }) => void,
) {
  const startX = e.clientX;
  const startY = e.clientY;
  const { scale } = localPoint(frame, startX, startY);
  let moved = false;
  let last = item.start;

  const move = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < THRESHOLD) return;
    moved = true;
    last = {
      x: Math.max(0, Math.round(item.start.x + (ev.clientX - startX) / scale)),
      y: Math.max(0, Math.round(item.start.y + (ev.clientY - startY) / scale)),
    };
    item.el.style.left = `${last.x}px`;
    item.el.style.top = `${last.y}px`;
  };
  const up = () => {
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    if (moved) onCommit(last);
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
}
