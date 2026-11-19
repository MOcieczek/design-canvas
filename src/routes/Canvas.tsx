import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { commitRoot, forgetSpec, redo, undo, useSpecs, useSpecsLoaded } from "../spec/store";
import { removeNode, parsePath } from "../spec/ops";
import { seedExamples } from "../showcase";
import { InspectOverlay } from "../inspect/InspectOverlay";
import { Inspector } from "../inspect/Inspector";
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
import { useSelection } from "../state/selection";
import { Button, Stack, Text } from "../ui";

// v2: frame sizes now come from each spec (desktop-sized showcase frames), so
// layouts stored against the old 420x760 default are discarded.
const LAYOUT_KEY = "design-canvas:layout:v2";
const PAN_KEY = "design-canvas:pan";
const ZOOM_KEY = "design-canvas:zoom";
const SEEDED_KEY = "design-canvas:examples-seeded";
const GAP = 60;
const VIRTUALIZE_MARGIN = 300;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
// Exponential curve on wheel delta — the standard Figma-style feel: smooth,
// continuous zoom regardless of whether the delta came from a small mouse-
// wheel notch or a big trackpad-pinch jump.
const ZOOM_WHEEL_SPEED = 0.002;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

type Point = { x: number; y: number };
type Frame = { x: number; y: number; width: number; height: number };
type Layout = Record<string, Frame>;

type DragState =
  | { type: "pan"; startMouse: Point; startPan: Point }
  | { type: "card"; id: string; startMouse: Point; startPos: Point }
  | { type: "resize"; id: string; startMouse: Point; startSize: { width: number; height: number } }
  | null;

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Gives every frame without a stored position one. A new frame never lands on
 * an existing one: it goes to the right of the last row (wrapping to a new row
 * underneath once a row is two desktop frames wide), and is nudged right of
 * anything it would still overlap. */
function placeFrames(stored: Layout, specs: Spec[]): Layout {
  const next: Layout = { ...stored };
  const ROW_WIDTH = 2 * 1280 + 3 * GAP;
  const placed = () => specs.filter((s) => next[s.id]).map((s) => next[s.id]);
  const overlaps = (r: Frame) => placed().filter((f) => r.x < f.x + f.width && r.x + r.width > f.x && r.y < f.y + f.height && r.y + r.height > f.y);

  for (const spec of specs) {
    if (next[spec.id]) continue;
    const width = spec.frame?.width ?? DEFAULT_FRAME_WIDTH;
    const height = spec.frame?.height ?? DEFAULT_FRAME_HEIGHT;
    const frames = placed();
    let x = GAP;
    let y = GAP;
    if (frames.length > 0) {
      // Right of the bottom row; under everything once that row is full.
      const rowY = Math.max(...frames.map((f) => f.y));
      x = Math.max(...frames.filter((f) => f.y === rowY).map((f) => f.x + f.width)) + GAP;
      y = rowY;
      if (x + width > ROW_WIDTH) {
        x = GAP;
        y = Math.max(...frames.map((f) => f.y + f.height)) + GAP;
      }
    }
    // Still on top of something (a frame dragged into the way)? Step past it.
    let hit = overlaps({ x, y, width, height });
    while (hit.length > 0) {
      x = Math.max(...hit.map((f) => f.x + f.width)) + GAP;
      hit = overlaps({ x, y, width, height });
    }
    next[spec.id] = { x, y, width, height };
  }
  return next;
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
  return useSpecsLoaded() ? <CanvasView /> : <div className="h-full w-full canvas-texture" />;
}

function CanvasView() {
  // Every frame is a spec file in ./specs — the example screens included, once
  // seeded — held in the store so edits show at once.
  const specs = useSpecs();
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState>(null);

  const [layout, setLayout] = useState<Layout>(() => placeFrames(loadJSON<Layout>(LAYOUT_KEY, {}), specs));
  // A frame that appears later (seeded examples, a new design) gets a place too.
  useEffect(() => {
    setLayout((current) => (specs.every((s) => current[s.id]) ? current : placeFrames(current, specs)));
  }, [specs]);

  // First visit (no stored view): fit every frame on screen, centered. After
  // that the user's own pan/zoom is what's restored.
  const [initialView] = useState<{ pan: Point; zoom: number } | null>(() => {
    if (localStorage.getItem(PAN_KEY) !== null || localStorage.getItem(ZOOM_KEY) !== null) return null;
    return fitView(specs.map((s) => layout[s.id]).filter(Boolean));
  });
  const [pan, setPan] = useState<Point>(() => initialView?.pan ?? loadJSON(PAN_KEY, { x: 0, y: 0 }));
  const [zoom, setZoom] = useState<number>(() =>
    initialView ? initialView.zoom : clamp(loadJSON(ZOOM_KEY, 1), MIN_ZOOM, MAX_ZOOM),
  );
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  // The wheel handler and the card/resize drag math both need the CURRENT
  // pan/zoom on every event, not what a `[]`-dep effect closed over at
  // mount — refs kept in sync (and updated inline, ahead of the next
  // render) so rapid wheel bursts never compute from a stale value.
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    panRef.current = pan;
  }, [pan]);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  const { selectedSpecId, setSelectedSpecId, editMode, selectedNode, setSelectedNode } = useSelection();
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
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    localStorage.setItem(PAN_KEY, JSON.stringify(pan));
  }, [pan]);

  useEffect(() => {
    localStorage.setItem(ZOOM_KEY, JSON.stringify(zoom));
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
      if (e.target !== e.currentTarget) return;
      dragRef.current = { type: "pan", startMouse: { x: e.clientX, y: e.clientY }, startPan: pan };
      setSelectedSpecId(null);
      setSelectedNode(null); // clicking the bare canvas deselects, which closes the inspector
    },
    [pan, setSelectedSpecId, setSelectedNode],
  );

  const handleCardHandleMouseDown = useCallback(
    (id: string) => (e: ReactMouseEvent) => {
      e.stopPropagation();
      dragRef.current = {
        type: "card",
        id,
        startMouse: { x: e.clientX, y: e.clientY },
        startPos: { x: layout[id].x, y: layout[id].y },
      };
      setSelectedSpecId(id);
    },
    [layout, setSelectedSpecId],
  );

  const handleResizeMouseDown = useCallback(
    (id: string) => (e: ReactMouseEvent) => {
      e.stopPropagation();
      dragRef.current = {
        type: "resize",
        id,
        startMouse: { x: e.clientX, y: e.clientY },
        startSize: { width: layout[id].width, height: layout[id].height },
      };
      setSelectedSpecId(id);
    },
    [layout, setSelectedSpecId],
  );

  useEffect(() => {
    function onMove(e: globalThis.MouseEvent) {
      const drag = dragRef.current;
      if (!drag) return;
      // Screen-space delta -> content-space delta. Panning stays in screen
      // pixels (pan IS a screen-space offset, independent of zoom), but
      // card position/size live in content space — at 2x zoom, a 10px
      // mouse move should only move a card by 5 content units, or dragging
      // feels off-speed from the cursor the moment you're zoomed at all.
      const dx = e.clientX - drag.startMouse.x;
      const dy = e.clientY - drag.startMouse.y;
      if (drag.type === "pan") {
        setPan({ x: drag.startPan.x + dx, y: drag.startPan.y + dy });
      } else if (drag.type === "card") {
        const z = zoomRef.current;
        setLayout((prev) => ({
          ...prev,
          [drag.id]: { ...prev[drag.id], x: drag.startPos.x + dx / z, y: drag.startPos.y + dy / z },
        }));
      } else if (drag.type === "resize") {
        const z = zoomRef.current;
        setLayout((prev) => ({
          ...prev,
          [drag.id]: {
            ...prev[drag.id],
            width: Math.max(MIN_FRAME_WIDTH, drag.startSize.width + dx / z),
            height: Math.max(MIN_FRAME_HEIGHT, drag.startSize.height + dy / z),
          },
        }));
      }
    }
    function onUp() {
      dragRef.current = null;
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Figma-style zoom-to-a-point: the given content point stays put on
  // screen while everything scales around it. Shared by the wheel handler
  // (cursor position) and the keyboard shortcuts (viewport center).
  const zoomAt = useCallback((screenX: number, screenY: number, factor: number) => {
    const prevZoom = zoomRef.current;
    const prevPan = panRef.current;
    const nextZoom = clamp(prevZoom * factor, MIN_ZOOM, MAX_ZOOM);
    const contentX = (screenX - prevPan.x) / prevZoom;
    const contentY = (screenY - prevPan.y) / prevZoom;
    const nextPan = { x: screenX - contentX * nextZoom, y: screenY - contentY * nextZoom };
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  }, []);

  // A native (non-passive) listener is required — React's onWheel is
  // passive by default, so preventDefault() inside it can't actually stop
  // the browser's own page-zoom/scroll.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function onWheel(e: WheelEvent) {
      e.preventDefault();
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
        const nextPan = { x: panRef.current.x - dx, y: panRef.current.y - dy };
        panRef.current = nextPan;
        setPan(nextPan);
      }
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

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

  // Edit mode keys: Delete removes the selected component, Cmd/Ctrl+Z undoes,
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
  }, [editMode, selectedNode, selectedSpecId, specs, setSelectedNode]);

  // First run: an empty canvas gets the example screens, as ordinary frames.
  // (Once. Delete them and they stay deleted; "Add example screens" brings them back.)
  const [fitAfterSeed, setFitAfterSeed] = useState(false);
  useEffect(() => {
    if (specs.length > 0 || localStorage.getItem(SEEDED_KEY)) return;
    localStorage.setItem(SEEDED_KEY, "1");
    setFitAfterSeed(true);
    void seedExamples();
  }, [specs.length]);
  // ...and once the seeded frames have places, show them all.
  useEffect(() => {
    if (!fitAfterSeed || specs.length === 0 || !specs.every((s) => layout[s.id])) return;
    const view = fitView(specs.map((s) => layout[s.id]));
    if (view) {
      panRef.current = view.pan;
      zoomRef.current = view.zoom;
      setPan(view.pan);
      setZoom(view.zoom);
    }
    setFitAfterSeed(false);
  }, [fitAfterSeed, specs, layout]);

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

  const liveCount = specs.filter((s) => layout[s.id] && isVisible(layout[s.id])).length;

  return (
    <div
      ref={containerRef}
      className="h-full w-full canvas-texture overflow-hidden relative cursor-default"
      onMouseDown={handleBackgroundMouseDown}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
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
              live={isVisible(frame)}
              selected={selectedSpecId === spec.id}
              onHandleMouseDown={handleCardHandleMouseDown(spec.id)}
              onResizeMouseDown={handleResizeMouseDown(spec.id)}
              onDeleteClick={() => setPendingDelete(spec)}
            />
          );
        })}
      </div>

      {specs.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Stack gap="4" align="center" className="pointer-events-auto">
            <Text size="sm" variant="muted">
              No frames in ./specs yet.
            </Text>
            <Button onClick={() => void seedExamples()}>Add example screens</Button>
          </Stack>
        </div>
      )}

      <div className="absolute bottom-3 left-3 pointer-events-none">
        <Text size="xs" variant="subtle" >
          {liveCount}/{specs.length} rendered live · {Math.round(zoom * 100)}%
        </Text>
      </div>

      {editMode && <InspectOverlay containerRef={containerRef} specs={specs} />}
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
