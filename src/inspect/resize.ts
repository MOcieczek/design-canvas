import { getNode, parsePath, setProp, setSketch, type NodePath } from "../spec/ops";
import { commitRoot, getSpecs } from "../spec/store";

/**
 * Resizing a component by its handles, as in Figma: a corner changes both sides, an edge one;
 * Shift keeps the proportions, Alt/Option resizes from the centre, Escape cancels, and a
 * double-click on a handle gives that dimension back to the component.
 *
 * While the pointer is down only the DOM is written (the outline follows it), so a drag makes no
 * React updates and one undo step; the size is saved on release. A placed item on a sketch gets a
 * position and size; a component in a layout gets `width` / `height` in its style.
 */

/** Which handle: -1 is left/top, 1 right/bottom, 0 not that axis. */
export type Handle = { x: -1 | 0 | 1; y: -1 | 0 | 1 };

const MIN = 8;
/** How far (screen px) a press has to travel before it is a resize and not a click. */
const THRESHOLD = 2;

type Box = { x: number; y: number; width: number; height: number };

const frameOf = (specId: string) => document.querySelector<HTMLElement>(`[data-frame-id="${CSS.escape(specId)}"]`);
const elementAt = (specId: string, path: string) => frameOf(specId)?.querySelector<HTMLElement>(`[data-spec-path="${CSS.escape(`${specId}|${path}`)}"]`) ?? null;

const nodeAt = (specId: string, path: NodePath) => {
  const spec = getSpecs().find((s) => s.id === specId);
  return spec ? { spec, node: getNode(spec.root, path) } : null;
};

/** The new box for a pointer that has moved (dx, dy) content px from where it took the handle. */
export function resizedBox(start: Box, handle: Handle, dx: number, dy: number, keepRatio: boolean, fromCentre: boolean): Box {
  const times = fromCentre ? 2 : 1;
  let width = Math.max(MIN, start.width + handle.x * dx * times);
  let height = Math.max(MIN, start.height + handle.y * dy * times);
  if (keepRatio && start.width > 0 && start.height > 0) {
    // The side being dragged leads; at a corner, whichever has changed more.
    const byWidth = handle.y === 0 || (handle.x !== 0 && Math.abs(width / start.width - 1) >= Math.abs(height / start.height - 1));
    const scale = Math.max(byWidth ? width / start.width : height / start.height, MIN / Math.min(start.width, start.height));
    width = start.width * scale;
    height = start.height * scale;
  }
  // The opposite side stays put; from the centre (or an axis only the ratio moved), the middle does.
  const place = (at: number, was: number, now: number, side: number) => (fromCentre || side === 0 ? at + (was - now) / 2 : side < 0 ? at + was - now : at);
  return { x: place(start.x, start.width, width, handle.x), y: place(start.y, start.height, height, handle.y), width, height };
}

/** The style a component in a layout needs for the dragged size to apply. */
function fixedStyle(el: HTMLElement, style: Record<string, unknown>, size: { width?: number; height?: number }) {
  const next: Record<string, unknown> = { ...style };
  if (size.width !== undefined) next.width = size.width;
  if (size.height !== undefined) next.height = size.height;
  const parent = el.parentElement ? getComputedStyle(el.parentElement) : null;
  // Along a flex parent's main axis, grow and shrink would override the size.
  const main = parent?.display.includes("flex") ? (parent.flexDirection.startsWith("row") ? "width" : "height") : null;
  if (main && size[main] !== undefined) {
    delete next.flexGrow;
    delete next.flexShrink;
    delete next.flexBasis;
    next.flex = "none";
  }
  // Text and other inline things take no size until they are boxes.
  if (getComputedStyle(el).display === "inline") next.display = "inline-block";
  return next;
}

export function startResize(e: { clientX: number; clientY: number }, specId: string, path: string, handle: Handle, onEnd: () => void) {
  const at = parsePath(path);
  const found = nodeAt(specId, at);
  const el = elementAt(specId, path);
  const frame = frameOf(specId);
  if (!found?.node || !el || !frame) return onEnd();
  const { node } = found;
  const sketch = node.sketch;
  const scale = frame.offsetWidth > 0 ? frame.getBoundingClientRect().width / frame.offsetWidth : 1;
  const start: Box = { x: sketch?.x ?? 0, y: sketch?.y ?? 0, width: el.offsetWidth, height: el.offsetHeight };
  // A sketch item is a wrapper (position and size) around the component, which fills it.
  const inner = sketch ? (el.firstElementChild as HTMLElement | null) : null;
  const saved = [el, inner].map((target) => [target, target?.getAttribute("style") ?? null] as const);
  const from = { x: e.clientX, y: e.clientY };
  let pointer = { ...from, shift: false, alt: false };
  let raf: number | undefined;
  let moved = false;
  let box = start;
  let changed = { width: false, height: false };

  function paint() {
    raf = undefined;
    const dx = pointer.x - from.x;
    const dy = pointer.y - from.y;
    if (!moved && Math.hypot(dx, dy) < THRESHOLD) return;
    moved = true;
    box = resizedBox(start, handle, dx / scale, dy / scale, pointer.shift, pointer.alt);
    changed = { width: handle.x !== 0 || pointer.shift, height: handle.y !== 0 || pointer.shift };
    if (sketch) {
      // A sketch's frame starts at its top left: the item doesn't go past it.
      if (box.x < 0) box = { ...box, x: 0, width: box.width + box.x };
      if (box.y < 0) box = { ...box, y: 0, height: box.height + box.y };
      el!.style.left = `${box.x}px`;
      el!.style.top = `${box.y}px`;
    }
    for (const dim of ["width", "height"] as const) {
      if (!changed[dim]) continue;
      el!.style[dim] = `${Math.round(box[dim])}px`;
      if (inner) inner.style[dim] = "100%";
    }
    if (!sketch) Object.assign(el!.style, { flex: "none" });
  }

  /** Puts the elements back as React drew them, then (unless cancelled) saves the new size. */
  function finish(save: boolean) {
    if (raf !== undefined) cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("blur", up);
    if (save) paint();
    for (const [target, style] of saved) {
      if (!target) continue;
      if (style === null) target.removeAttribute("style");
      else target.setAttribute("style", style);
    }
    const latest = nodeAt(specId, at);
    if (save && moved && latest?.node) {
      const size = {
        ...(changed.width ? { width: Math.round(box.width) } : {}),
        ...(changed.height ? { height: Math.round(box.height) } : {}),
      };
      const root = latest.node.sketch
        ? setSketch(latest.spec.root, at, { x: Math.round(box.x), y: Math.round(box.y), ...size })
        : setProp(latest.spec.root, at, "style", fixedStyle(el!, (latest.node.props?.style ?? {}) as Record<string, unknown>, size));
      commitRoot(specId, root);
    }
    onEnd();
  }

  function move(ev: PointerEvent) {
    if (ev.buttons === 0) return finish(true); // the release was lost
    pointer = { x: ev.clientX, y: ev.clientY, shift: ev.shiftKey, alt: ev.altKey };
    if (raf === undefined) raf = requestAnimationFrame(paint);
  }
  function up() {
    finish(true);
  }
  function key(ev: KeyboardEvent) {
    // Escape cancels the drag (and mustn't also deselect); Shift and Alt apply at once.
    if (ev.key === "Escape") {
      ev.stopImmediatePropagation();
      moved = false;
      return finish(false);
    }
    if (ev.key !== "Shift" && ev.key !== "Alt") return;
    pointer = { ...pointer, shift: ev.shiftKey, alt: ev.altKey };
    if (raf === undefined) raf = requestAnimationFrame(paint);
  }

  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("blur", up);
}

/** Double-click on a handle: the dimensions it drags go back to the component's own. */
export function resetSize(specId: string, path: string, handle: Handle) {
  const at = parsePath(path);
  const found = nodeAt(specId, at);
  if (!found?.node) return;
  const dims = [...(handle.x !== 0 ? ["width" as const] : []), ...(handle.y !== 0 ? ["height" as const] : [])];
  if (found.node.sketch) {
    commitRoot(specId, setSketch(found.spec.root, at, Object.fromEntries(dims.map((d) => [d, undefined]))));
    return;
  }
  const style = { ...((found.node.props?.style ?? {}) as Record<string, unknown>) };
  if (!dims.some((d) => style[d] !== undefined)) return;
  for (const d of dims) delete style[d];
  if (style.width === undefined && style.height === undefined && style.flex === "none") delete style.flex;
  commitRoot(specId, setProp(found.spec.root, at, "style", Object.keys(style).length > 0 ? style : undefined));
}
