import { copyNode, pasteNode } from "../create/clipboard";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { flushSync } from "react-dom";
import { commitRoot, forgetSpec, redo, undo, useSpecs, useSpecScope, useSpecsLoaded } from "../spec/store";
import { removeNode, parsePath } from "../spec/ops";
import { seedExamples, syncExamples } from "../showcase";
import { InspectOverlay } from "../inspect/InspectOverlay";
import { Inspector } from "../inspect/Inspector";
import { ComponentPanel, PaletteGhost } from "../create/ComponentPanel";
import { requestCompose } from "../create/compose";
import { deleteSpec } from "../spec/api";
import type { Spec } from "../spec/types";
import {
  SpecCard,
  DEFAULT_FRAME_WIDTH,
  DEFAULT_FRAME_HEIGHT,
  MIN_FRAME_WIDTH,
  MIN_FRAME_HEIGHT,
} from "../canvas/SpecCard";
import { ConfirmDeleteDialog } from "../canvas/ConfirmDeleteDialog";
import { FrameSelection, type Corner, type FrameSelectionHandle } from "../canvas/FrameSelection";
import { useSelection } from "../state/selection";
import { projectKey } from "../spec/project";
import { saveViewState, serverViewState, useViewStateLoaded } from "../spec/viewState";
import { Button, Stack, Text } from "../ui";

// v2: frame sizes now come from each spec (desktop-sized showcase frames), so
// layouts stored against the old 420x760 default are discarded.
// The keys of this project's own view: see projectKey().
const LAYOUT_BASE = "design-canvas:layout:v2";
const PAN_BASE = "design-canvas:pan";
const ZOOM_BASE = "design-canvas:zoom";
const SEEDED_BASE = "design-canvas:examples-seeded";
const LAYOUT_KEY = () => projectKey(LAYOUT_BASE);
const PAN_KEY = () => projectKey(PAN_BASE);
const ZOOM_KEY = () => projectKey(ZOOM_BASE);
const SEEDED_KEY = () => projectKey(SEEDED_BASE);
const GAP = 60;
const VIRTUALIZE_MARGIN = 300;
/** How many frames stay mounted once drawn. Mounting a frame is the expensive part (hundreds of
 * components), so a frame that has been drawn is kept, not dropped when it leaves the view. */
const MAX_MOUNTED = 40;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
// Exponential curve on wheel delta — the standard Figma-style feel: smooth,
// continuous zoom regardless of whether the delta came from a small mouse-
// wheel notch or a big trackpad-pinch jump.
const ZOOM_WHEEL_SPEED = 0.002;
/** How far (screen px) a press has to travel before it is a drag and not a click. */
const DRAG_THRESHOLD = 3;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

type Point = { x: number; y: number };
/** `placedAt` (ms) marks when the canvas gave a frame its place, so "the latest screen" is known. */
type Frame = { x: number; y: number; width: number; height: number; placedAt?: number };
/** The part of the canvas on screen, in canvas coordinates. */
type View = { x: number; y: number; width: number; height: number };
type Layout = Record<string, Frame>;

type DragState =
  | { type: "pan"; startMouse: Point; startPan: Point }
  | { type: "card"; id: string; startMouse: Point; mouse: Point; moved: boolean; startPos: Point; card: HTMLElement }
  | { type: "resize"; id: string; startMouse: Point; mouse: Point; moved: boolean; startFrame: Frame; corner: Corner }
  | null;

/** The frame with one corner moved by (dx, dy); the opposite corner stays put. */
function resized(start: Frame, corner: Corner, dx: number, dy: number): Frame {
  const width = Math.max(MIN_FRAME_WIDTH, start.width + corner.x * dx);
  const height = Math.max(MIN_FRAME_HEIGHT, start.height + corner.y * dy);
  return {
    ...start,
    x: corner.x < 0 ? start.x + start.width - width : start.x,
    y: corner.y < 0 ? start.y + start.height - height : start.y,
    width,
    height,
  };
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Gives every frame without a stored position one, never on top of another frame:
 * as close as possible to the middle of what's on screen (`view`), when that spot
 * is at least partly visible; otherwise to the right of the latest screen.
 */
function placeFrames(stored: Layout, specs: Spec[], view: View | null): Layout {
  const next: Layout = { ...stored };
  const placed = () => specs.filter((s) => next[s.id]).map((s) => next[s.id]);
  // Free = at least GAP away from every frame.
  const blocking = (r: Frame) =>
    placed().filter((f) => r.x < f.x + f.width + GAP && r.x + r.width + GAP > f.x && r.y < f.y + f.height + GAP && r.y + r.height + GAP > f.y);
  const free = (r: Frame) => blocking(r).length === 0;
  const visible = (r: Frame, v: View) => r.x < v.x + v.width && r.x + r.width > v.x && r.y < v.y + v.height && r.y + r.height > v.y;

  for (const spec of specs) {
    if (next[spec.id]) continue;
    const width = spec.frame?.width ?? DEFAULT_FRAME_WIDTH;
    const height = spec.frame?.height ?? DEFAULT_FRAME_HEIGHT;
    const frames = placed();
    const at = (x: number, y: number): Frame => ({ x: Math.round(x), y: Math.round(y), width, height });
    let spot: Frame | null = null;

    if (frames.length === 0) {
      spot = view ? at(view.x + (view.width - width) / 2, view.y + (view.height - height) / 2) : at(GAP, GAP);
    } else if (view) {
      // Candidates: centred on screen, and every side of every frame (lined up with its edges).
      const cx = view.x + view.width / 2;
      const cy = view.y + view.height / 2;
      const candidates = [at(cx - width / 2, cy - height / 2)];
      for (const f of frames) {
        for (const y of [f.y, f.y + f.height - height]) {
          candidates.push(at(f.x + f.width + GAP, y), at(f.x - GAP - width, y));
        }
        for (const x of [f.x, f.x + f.width - width]) {
          candidates.push(at(x, f.y + f.height + GAP), at(x, f.y - GAP - height));
        }
      }
      const distance = (r: Frame) => Math.hypot(r.x + width / 2 - cx, r.y + height / 2 - cy);
      spot = candidates.filter((r) => visible(r, view) && free(r)).sort((a, b) => distance(a) - distance(b))[0] ?? null;
    }

    if (!spot) {
      // Right of the latest screen; frames placed before placedAt existed count from the bottom-right.
      const latest = frames.reduce((a, b) =>
        (b.placedAt ?? 0) > (a.placedAt ?? 0) || ((b.placedAt ?? 0) === (a.placedAt ?? 0) && (b.y > a.y || (b.y === a.y && b.x > a.x))) ? b : a,
      );
      spot = at(latest.x + latest.width + GAP, latest.y);
      // Something dragged into the way? Step right past it.
      for (let hit = blocking(spot); hit.length > 0; hit = blocking(spot)) {
        spot = at(Math.max(...hit.map((f) => f.x + f.width + GAP)), spot.y);
      }
    }
    next[spec.id] = { ...spot, placedAt: Date.now() };
  }
  return next;
}

/** The canvas area showing in a viewport of `size` at this pan and zoom. */
function viewOf(pan: Point, zoom: number, size: { width: number; height: number }): View {
  return { x: -pan.x / zoom, y: -pan.y / zoom, width: size.width / zoom, height: size.height / zoom };
}

/** The pan/zoom that shows every frame on screen, centered. */
function fitView(frames: Frame[]): { pan: Point; zoom: number } | null {
  if (frames.length === 0) return null;
  const left = Math.min(...frames.map((f) => f.x));
  const top = Math.min(...frames.map((f) => f.y));
  const right = Math.max(...frames.map((f) => f.x + f.width));
  const bottom = Math.max(...frames.map((f) => f.y + f.height));
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const z = clamp(Math.min((vw - 2 * GAP) / (right - left), (vh - 2 * GAP) / (bottom - top)), MIN_ZOOM, 1);
  return { zoom: z, pan: { x: (vw - (right - left) * z) / 2 - left * z, y: (vh - (bottom - top) * z) / 2 - top * z } };
}

/** Waits for the frames to be read from ./specs, so the first view can fit them. */
export function Canvas() {
  const specsLoaded = useSpecsLoaded();
  const viewLoaded = useViewStateLoaded();
  return specsLoaded && viewLoaded ? <CanvasView /> : <div className="h-full w-full canvas-texture" />;
}

function CanvasView() {
  // Every frame is a spec file in ./specs — the example screens included, once
  // seeded — held in the store so edits show at once.
  const specs = useSpecs();
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState>(null);

  const [layout, setLayout] = useState<Layout>(() => {
    // Frames added while the canvas was closed go near the view it reopens at (none yet on a first visit).
    const saved = serverViewState();
    const storedPan = saved.pan ?? loadJSON<Point | null>(PAN_KEY(), null);
    const storedZoom = saved.zoom ?? loadJSON<number | null>(ZOOM_KEY(), null);
    const view = storedPan && storedZoom ? viewOf(storedPan, storedZoom, { width: window.innerWidth, height: window.innerHeight }) : null;
    return placeFrames((saved.layout as Layout | undefined) ?? loadJSON<Layout>(LAYOUT_KEY(), {}), specs, view);
  });
  // A frame that appears later (a new screen, one a session wrote) gets a place near
  // where the user is looking right now.
  useEffect(() => {
    setLayout((current) => {
      if (specs.every((s) => current[s.id])) return current;
      const rect = containerRef.current?.getBoundingClientRect();
      const view = viewOf(panRef.current, zoomRef.current, rect ? { width: rect.width, height: rect.height } : { width: window.innerWidth, height: window.innerHeight });
      return placeFrames(current, specs, view);
    });
  }, [specs]);

  // First visit (no stored view): fit every frame on screen, centered. After
  // that the user's own pan/zoom is what's restored.
  const [initialView] = useState<{ pan: Point; zoom: number } | null>(() => {
    const saved = serverViewState();
    if (saved.pan || saved.zoom !== undefined || localStorage.getItem(PAN_KEY()) !== null || localStorage.getItem(ZOOM_KEY()) !== null) return null;
    return fitView(specs.map((s) => layout[s.id]).filter(Boolean));
  });
  const [pan, setPan] = useState<Point>(() => initialView?.pan ?? serverViewState().pan ?? loadJSON(PAN_KEY(), { x: 0, y: 0 }));
  const [zoom, setZoom] = useState<number>(() =>
    initialView ? initialView.zoom : clamp(serverViewState().zoom ?? loadJSON(ZOOM_KEY(), 1), MIN_ZOOM, MAX_ZOOM),
  );
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  // The view (pan + zoom) lives in refs and is written straight to the world
  // element's transform — a wheel or drag gesture fires many events per frame,
  // and routing each through React state re-rendered the whole canvas every
  // time. React state (`pan` / `zoom` above) only mirrors the view a moment
  // after a gesture settles; it drives what's mounted (frames in view), the
  // footer and persistence, none of which need to follow a gesture event by event.
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const worldRef = useRef<HTMLDivElement>(null);
  const settleTimer = useRef<number | undefined>(undefined);

  const selectionRef = useRef<FrameSelectionHandle>(null);

  const applyTransform = useCallback(() => {
    const world = worldRef.current;
    if (world) world.style.transform = `translate(${panRef.current.x}px, ${panRef.current.y}px) scale(${zoomRef.current})`;
    selectionRef.current?.sync();
  }, []);

  const setView = useCallback(
    (nextPan: Point, nextZoom: number) => {
      panRef.current = nextPan;
      zoomRef.current = nextZoom;
      const world = worldRef.current;
      if (world) {
        // While a gesture is under way the layer is promoted, so the browser
        // moves/scales the already-painted frames instead of repainting them.
        world.style.willChange = "transform";
        applyTransform();
      }
      window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => {
        if (worldRef.current) worldRef.current.style.willChange = "auto"; // re-rasterize crisp at the new scale
        setPan(panRef.current);
        setZoom(zoomRef.current);
      }, 140);
    },
    [applyTransform],
  );

  // Animated moves of the view (zooming to a frame). Any manual pan or zoom
  // cancels one in progress.
  const animRef = useRef<number | undefined>(undefined);
  const cancelAnim = useCallback(() => {
    if (animRef.current !== undefined) cancelAnimationFrame(animRef.current);
    animRef.current = undefined;
  }, []);
  const animateTo = useCallback(
    (target: { pan: Point; zoom: number }) => {
      cancelAnim();
      const from = { pan: panRef.current, zoom: zoomRef.current };
      const start = performance.now();
      const DURATION = 320;
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION);
        const e = 1 - Math.pow(1 - t, 3); // ease-out cubic
        // Interpolate the zoom geometrically so it feels even, and move the pan
        // so the point being zoomed on stays on the straight line between views.
        const z = from.zoom * Math.pow(target.zoom / from.zoom, e);
        setView({ x: from.pan.x + (target.pan.x - from.pan.x) * e, y: from.pan.y + (target.pan.y - from.pan.y) * e }, z);
        animRef.current = t < 1 ? requestAnimationFrame(step) : undefined;
      };
      animRef.current = requestAnimationFrame(step);
    },
    [cancelAnim, setView],
  );

  // Initial mount, and any change of the mirrored state, writes the transform.
  useLayoutEffect(() => {
    applyTransform();
  }, [pan, zoom, applyTransform]);

  // Frames not being dragged keep stable props so they don't re-render while
  // another card moves: the handlers read the latest layout from a ref.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const { selectedSpecId, setSelectedSpecId, editMode, createMode, selectedNode, setSelectedNode, focusRequest, setFocusRequest } = useSelection();
  // Deletion is irreversible (removes the real spec file from ./specs), so
  // both entry points — the delete button on a card and the Delete/
  // Backspace shortcut — just stage a spec here; nothing is actually
  // deleted until the dialog's Delete button is clicked.
  const [pendingDelete, setPendingDelete] = useState<Spec | null>(null);

  const handleConfirmDelete = useCallback(() => {
    const spec = pendingDelete;
    if (!spec) return;
    setPendingDelete(null);
    setSelectedSpecId(null);
    deleteSpec(spec.id).then((result) => {
      if (!result.ok) window.alert(`Couldn't delete "${spec.name}": ${result.error}`);
      else forgetSpec(spec.id);
    });
  }, [pendingDelete, setSelectedSpecId]);

  useEffect(() => {
    // A resize changes the layout every animation frame: save once, when it ends.
    if (dragRef.current?.type === "resize") return;
    localStorage.setItem(LAYOUT_KEY(), JSON.stringify(layout));
    saveViewState({ layout });
  }, [layout]);

  useEffect(() => {
    localStorage.setItem(PAN_KEY(), JSON.stringify(pan));
    saveViewState({ pan });
  }, [pan]);

  useEffect(() => {
    localStorage.setItem(ZOOM_KEY(), JSON.stringify(zoom));
    saveViewState({ zoom });
  }, [zoom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setViewport({ width: el.clientWidth, height: el.clientHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleBackgroundMouseDown = useCallback(
    (e: ReactMouseEvent) => {
      if (e.target !== e.currentTarget || e.button !== 0) return;
      cancelAnim();
      dragRef.current = { type: "pan", startMouse: { x: e.clientX, y: e.clientY }, startPan: panRef.current };
      setSelectedSpecId(null);
      setSelectedNode(null); // clicking the bare canvas deselects, which closes the inspector
    },
    [setSelectedSpecId, setSelectedNode, cancelAnim],
  );

  // Pan from anywhere — over a frame too — with the middle mouse button, or
  // with Space held (the Figma/Sketch hand). Capturing at the canvas puts this
  // ahead of whatever the frame's contents would do with the press.
  const spaceHeld = useRef(false);
  const [handCursor, setHandCursor] = useState(false);
  const handlePanCapture = useCallback((e: ReactMouseEvent) => {
    if (!(e.button === 1 || (e.button === 0 && spaceHeld.current))) return;
    e.preventDefault();
    e.stopPropagation();
    cancelAnim();
    dragRef.current = { type: "pan", startMouse: { x: e.clientX, y: e.clientY }, startPan: panRef.current };
  }, [cancelAnim]);

  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return el?.tagName === "INPUT" || el?.tagName === "TEXTAREA" || el?.tagName === "SELECT" || Boolean(el?.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e.target) || e.repeat) {
        if (e.code === "Space" && !typing(e.target)) e.preventDefault();
        return;
      }
      e.preventDefault(); // no page scroll / no button activation while holding the hand
      spaceHeld.current = true;
      setHandCursor(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceHeld.current = false;
      setHandCursor(false);
    };
    const blur = () => {
      spaceHeld.current = false;
      setHandCursor(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const handleCardHandleMouseDown = useCallback(
    (id: string, e: ReactMouseEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const card = (e.currentTarget as HTMLElement).parentElement;
      if (!card) return;
      const mouse = { x: e.clientX, y: e.clientY };
      const { x, y } = layoutRef.current[id];
      dragRef.current = { type: "card", id, card, startMouse: mouse, mouse, moved: false, startPos: { x, y } };
      setSelectedSpecId(id);
      setSelectedNode(null); // the frame itself is what's selected now, not a component in it
    },
    [setSelectedSpecId, setSelectedNode],
  );

  const handleResizeMouseDown = useCallback(
    (id: string, corner: Corner, e: ReactMouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      cancelAnim();
      const mouse = { x: e.clientX, y: e.clientY };
      dragRef.current = { type: "resize", id, corner, startMouse: mouse, mouse, moved: false, startFrame: layoutRef.current[id] };
    },
    [cancelAnim],
  );

  const handleDeleteClick = useCallback((spec: Spec) => setPendingDelete(spec), []);

  // Double-click a frame's header: zoom so the whole frame (header included)
  // fills the screen, clear of the top bar.
  const handleHeaderDoubleClick = useCallback(
    (id: string) => {
      const frame = layoutRef.current[id];
      const el = containerRef.current;
      if (!frame || !el) return;
      const HEADER = 44; // the name bar above the artboard
      const margin = 24;
      const top = 72; // below the top bar
      const w = frame.width;
      const h = frame.height + HEADER;
      const availW = el.clientWidth - 2 * margin;
      const availH = el.clientHeight - top - margin;
      const zoom = clamp(Math.min(availW / w, availH / h), MIN_ZOOM, MAX_ZOOM);
      animateTo({
        zoom,
        pan: { x: margin + (availW - w * zoom) / 2 - frame.x * zoom, y: top + (availH - h * zoom) / 2 - frame.y * zoom },
      });
      setSelectedSpecId(id);
    },
    [animateTo, setSelectedSpecId],
  );

  // Dragging a frame writes only a transform on that one card, once per animation frame; React
  // hears about the new position on release. (Resizing has to reflow the contents, so it does go
  // through state, at the same once-per-frame pace.) The listeners are capture-phase pointer
  // events: a frame in edit mode swallows the release, and the drag must still see it.
  useEffect(() => {
    let raf: number | undefined;

    /** How far the pointer has gone, in content units; null while it is still just a click. */
    function travelled(drag: Exclude<DragState, null | { type: "pan" }>): Point | null {
      const dx = drag.mouse.x - drag.startMouse.x;
      const dy = drag.mouse.y - drag.startMouse.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return null;
      drag.moved = true;
      // Screen-space delta -> content-space delta: at 2x zoom, 10px of mouse is 5 content units.
      return { x: dx / zoomRef.current, y: dy / zoomRef.current };
    }

    function paint() {
      raf = undefined;
      const drag = dragRef.current;
      if (!drag || drag.type === "pan") return;
      const by = travelled(drag);
      if (!by) return;
      if (drag.type === "card") {
        drag.card.style.willChange = "transform";
        drag.card.style.transform = `translate3d(${by.x}px, ${by.y}px, 0)`;
        selectionRef.current?.sync();
      } else {
        setLayout((prev) => ({ ...prev, [drag.id]: resized(drag.startFrame, drag.corner, by.x, by.y) }));
      }
    }

    function end() {
      const drag = dragRef.current;
      if (!drag) return;
      if (raf !== undefined) cancelAnimationFrame(raf);
      raf = undefined;
      dragRef.current = null;
      if (drag.type === "pan") return;
      const by = travelled(drag);
      if (!by) return;
      if (drag.type === "card") {
        // Render the new left/top before dropping the transform, so both change in one paint.
        flushSync(() => setLayout((prev) => ({ ...prev, [drag.id]: { ...prev[drag.id], x: drag.startPos.x + by.x, y: drag.startPos.y + by.y } })));
        drag.card.style.transform = "";
        drag.card.style.willChange = "";
        selectionRef.current?.sync();
      } else {
        setLayout((prev) => ({ ...prev, [drag.id]: resized(drag.startFrame, drag.corner, by.x, by.y) }));
      }
    }

    function onMove(e: PointerEvent) {
      const drag = dragRef.current;
      if (!drag) return;
      if (e.buttons === 0) return end(); // the release was lost (outside the window, a dialog)
      const mouse = { x: e.clientX, y: e.clientY };
      if (drag.type === "pan") {
        // Panning stays in screen pixels: pan is a screen-space offset, independent of zoom.
        setView({ x: drag.startPan.x + mouse.x - drag.startMouse.x, y: drag.startPan.y + mouse.y - drag.startMouse.y }, zoomRef.current);
        return;
      }
      drag.mouse = mouse;
      if (raf === undefined) raf = requestAnimationFrame(paint);
    }

    function onUp(e: PointerEvent) {
      const drag = dragRef.current;
      if (drag && drag.type !== "pan") drag.mouse = { x: e.clientX, y: e.clientY };
      end();
    }

    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", end);
    return () => {
      if (raf !== undefined) cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", end);
    };
  }, [setView]);

  // Figma-style zoom-to-a-point: the given content point stays put on
  // screen while everything scales around it. Shared by the wheel handler
  // (cursor position) and the keyboard shortcuts (viewport center).
  const zoomAt = useCallback(
    (screenX: number, screenY: number, factor: number) => {
      const prevZoom = zoomRef.current;
      const prevPan = panRef.current;
      const nextZoom = clamp(prevZoom * factor, MIN_ZOOM, MAX_ZOOM);
      const contentX = (screenX - prevPan.x) / prevZoom;
      const contentY = (screenY - prevPan.y) / prevZoom;
      setView({ x: screenX - contentX * nextZoom, y: screenY - contentY * nextZoom }, nextZoom);
    },
    [setView],
  );

  // A native (non-passive) listener is required — React's onWheel is
  // passive by default, so preventDefault() inside it can't actually stop
  // the browser's own page-zoom/scroll.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function onWheel(e: WheelEvent) {
      // A floating panel scrolls itself: leave the wheel to it (no pan, no preventDefault).
      if ((e.target as Element | null)?.closest?.("[data-canvas-ignore-wheel]")) return;
      e.preventDefault();
      cancelAnim();
      const rect = el!.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      if (e.ctrlKey || e.metaKey) {
        // Ctrl+scroll (Windows/Linux convention) AND trackpad pinch — browsers
        // set ctrlKey on synthetic wheel events for a pinch gesture
        // specifically so apps can tell the two apart from plain scrolling.
        zoomAt(mouseX, mouseY, Math.exp(-e.deltaY * ZOOM_WHEEL_SPEED));
      } else {
        // Two-finger trackpad scroll, or a plain mouse wheel, pans — natural
        // direction (scroll down moves the view down the canvas). Shift
        // swaps a vertical-only wheel to horizontal, since a plain mouse
        // wheel usually only ever reports deltaY.
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        setView({ x: panRef.current.x - dx, y: panRef.current.y - dy }, zoomRef.current);
      }
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, setView, cancelAnim]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!selectedSpecId || editMode) return; // in edit mode the keys act on the selected component
      if (e.key !== "Delete" && e.key !== "Backspace") return;

      // Specs render real form fields (Input, etc.) — don't hijack Backspace
      // while the user is typing in one of those.
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }

      e.preventDefault();
      const spec = specs.find((s) => s.id === selectedSpecId);
      if (!spec) return;
      setPendingDelete(spec);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedSpecId, specs, editMode]);

  // A frame was just made (New screen): bring it into view once it has a place.
  useEffect(() => {
    if (!focusRequest || !layout[focusRequest]) return;
    handleHeaderDoubleClick(focusRequest);
    setFocusRequest(null);
  }, [focusRequest, layout, handleHeaderDoubleClick, setFocusRequest]);

  // Edit mode keys: Delete removes the selected component, Cmd/Ctrl+C / V copy and paste it, Cmd/Ctrl+Z undoes,
  // Shift+Cmd/Ctrl+Z redoes, Escape drops the selection. (Typing in a field,
  // such as the inspector's, keeps its own keys.)
  useEffect(() => {
    if (!editMode) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "z") {
        const id = selectedNode?.specId ?? selectedSpecId;
        if (!id) return;
        e.preventDefault();
        if (e.shiftKey) redo(id);
        else undo(id);
        return;
      }
      // Copy / paste components between frames; a paste lands in a sketch frame at the original position.
      if (meta && e.key.toLowerCase() === "c" && selectedNode) {
        e.preventDefault();
        copyNode(selectedNode.specId, selectedNode.path);
        return;
      }
      if (meta && e.key.toLowerCase() === "v") {
        e.preventDefault();
        void pasteNode(selectedNode?.specId ?? selectedSpecId).then((pasted) => {
          if (pasted) {
            setSelectedSpecId(pasted.specId);
            setSelectedNode(pasted);
          }
        });
        return;
      }
      if (e.key === "Escape") {
        setSelectedNode(null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNode) {
        const spec = specs.find((s) => s.id === selectedNode.specId);
        if (!spec || selectedNode.path === "") return;
        e.preventDefault();
        commitRoot(spec.id, removeNode(spec.root, parsePath(selectedNode.path)));
        setSelectedNode(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, selectedNode, selectedSpecId, specs, setSelectedNode, setSelectedSpecId]);

  // First run: an empty canvas gets the example screens, as ordinary frames.
  // (Once. Delete them and they stay deleted; "Add example screens" brings them back.)
  const scope = useSpecScope();
  const [fitAfterSeed, setFitAfterSeed] = useState(false);
  useEffect(() => {
    // Only the canvas's own folder gets the example screens; a session's own folder stays as it is.
    if (scope !== "canvas" || specs.length > 0 || localStorage.getItem(SEEDED_KEY())) return;
    localStorage.setItem(SEEDED_KEY(), "1");
    setFitAfterSeed(true);
    void seedExamples();
  }, [specs.length, scope]);
  // Once per load: bring whichever showcase screens are still here up to date
  // with the design system (a changed/added part of their composition),
  // keeping anything edited on top of them. Runs after seeding above, not
  // instead of it — a fresh seed already matches, so this is a no-op then.
  const syncedRef = useRef(false);
  useEffect(() => {
    if (scope !== "canvas" || syncedRef.current || specs.length === 0) return;
    syncedRef.current = true;
    syncExamples();
  }, [scope, specs.length]);
  // ...and once the seeded frames have places, show them all.
  useEffect(() => {
    if (!fitAfterSeed || specs.length === 0 || !specs.every((s) => layout[s.id])) return;
    const view = fitView(specs.map((s) => layout[s.id]));
    if (view) setView(view.pan, view.zoom);
    setFitAfterSeed(false);
  }, [fitAfterSeed, specs, layout, setView]);

  // Cmd/Ctrl +/-/0 — the standard Figma zoom shortcuts, centered on the
  // current viewport center (Figma does the same for the keyboard versions;
  // only the wheel/pinch path zooms to the cursor).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key !== "+" && e.key !== "=" && e.key !== "-" && e.key !== "0") return;
      e.preventDefault();
      const centerX = viewport.width / 2;
      const centerY = viewport.height / 2;
      if (e.key === "0") {
        zoomAt(centerX, centerY, 1 / zoomRef.current);
      } else {
        zoomAt(centerX, centerY, e.key === "-" ? 0.8 : 1.25);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewport, zoomAt]);

  const viewportRect = {
    left: (-VIRTUALIZE_MARGIN - pan.x) / zoom,
    top: (-VIRTUALIZE_MARGIN - pan.y) / zoom,
    right: (viewport.width + VIRTUALIZE_MARGIN - pan.x) / zoom,
    bottom: (viewport.height + VIRTUALIZE_MARGIN - pan.y) / zoom,
  };

  function isVisible(frame: Frame) {
    return (
      frame.x + frame.width >= viewportRect.left &&
      frame.x <= viewportRect.right &&
      frame.y + frame.height >= viewportRect.top &&
      frame.y <= viewportRect.bottom
    );
  }

  // A frame that has been drawn stays mounted (up to MAX_MOUNTED, least recently seen dropped
  // first), so panning back to it shows it at once instead of rebuilding it. Frames not yet drawn
  // are mounted one at a time while the browser is idle, nearest to the view first, so by the time
  // you pan to one it is usually ready.
  const mountedRef = useRef(new Map<string, number>()); // id -> when it was last in view
  const [warmTick, setWarmTick] = useState(0);
  const mounted = mountedRef.current;
  const nowMs = performance.now();
  for (const id of [...mounted.keys()]) if (!specs.some((s) => s.id === id)) mounted.delete(id);
  const inView = new Set<string>();
  for (const s of specs) {
    const f = layout[s.id];
    if (f && isVisible(f)) {
      inView.add(s.id);
      mounted.set(s.id, nowMs);
    }
  }
  if (mounted.size > MAX_MOUNTED) {
    const oldest = [...mounted.entries()].filter(([id]) => !inView.has(id)).sort((a, b) => a[1] - b[1]);
    for (const [id] of oldest) {
      if (mounted.size <= MAX_MOUNTED) break;
      mounted.delete(id);
    }
  }

  useEffect(() => {
    const m = mountedRef.current;
    if (m.size >= MAX_MOUNTED) return;
    const cx = (viewport.width / 2 - pan.x) / zoom;
    const cy = (viewport.height / 2 - pan.y) / zoom;
    const next = specs
      .filter((s) => layout[s.id] && !m.has(s.id))
      .map((s) => ({ s, d: Math.hypot(layout[s.id].x + layout[s.id].width / 2 - cx, layout[s.id].y + layout[s.id].height / 2 - cy) }))
      .sort((a, b) => a.d - b.d)[0]?.s;
    if (!next) return;
    const run = () => {
      m.set(next.id, 0);
      setWarmTick((t) => t + 1);
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void });
    if (ric.requestIdleCallback) {
      const h = ric.requestIdleCallback(run, { timeout: 2000 });
      return () => ric.cancelIdleCallback?.(h);
    }
    const h = window.setTimeout(run, 200);
    return () => window.clearTimeout(h);
  }, [specs, layout, warmTick, pan, zoom, viewport]);

  return (
    <div
      ref={containerRef}
      className={`h-full w-full canvas-texture overflow-clip relative ${handCursor ? "hand-cursor" : "cursor-default"}`}
      onMouseDownCapture={handlePanCapture}
      onMouseDown={handleBackgroundMouseDown}
    >
      <div
        ref={worldRef}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          transformOrigin: "0 0",
        }}
      >
        {specs.map((spec) => {
          const frame = layout[spec.id];
          if (!frame) return null; // a frame that has just appeared gets its place on the next pass
          return (
            <SpecCard
              key={spec.id}
              spec={spec}
              x={frame.x}
              y={frame.y}
              width={frame.width}
              height={frame.height}
              live={mounted.has(spec.id)}
              selected={selectedSpecId === spec.id}
              onHandleMouseDown={handleCardHandleMouseDown}
              onDeleteClick={handleDeleteClick}
              onHeaderDoubleClick={handleHeaderDoubleClick}
              onCompose={requestCompose}
            />
          );
        })}
      </div>

      {specs.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Stack gap="4" align="center" className="pointer-events-auto">
            <Text size="sm" variant="muted">
              {scope === "canvas" ? "No frames in ./specs yet." : "No screens in this session's folder yet."}
            </Text>
            {scope === "canvas" && <Button onClick={() => void seedExamples()}>Add example screens</Button>}
          </Stack>
        </div>
      )}

      {/* With a component picked (edit mode) its own outline is the selection, not the frame's. */}
      {selectedSpecId && layout[selectedSpecId] && !(editMode && selectedNode) && (
        <FrameSelection
          ref={selectionRef}
          containerRef={containerRef}
          specId={selectedSpecId}
          width={layout[selectedSpecId].width}
          height={layout[selectedSpecId].height}
          onResizeMouseDown={handleResizeMouseDown}
        />
      )}

      {editMode && <InspectOverlay containerRef={containerRef} specs={specs} />}
      {createMode && <ComponentPanel />}
      <PaletteGhost />
      {editMode && <Inspector specs={specs} />}

      {pendingDelete && (
        <ConfirmDeleteDialog
          spec={pendingDelete}
          onConfirm={handleConfirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
