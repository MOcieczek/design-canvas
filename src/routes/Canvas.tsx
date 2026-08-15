import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { loadSpecs } from "../spec/loadSpecs";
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

const LAYOUT_KEY = "design-canvas:layout";
const PAN_KEY = "design-canvas:pan";
const GAP = 60;
const VIRTUALIZE_MARGIN = 300;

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

export function Canvas() {
  const specs = useMemo(() => loadSpecs(), []);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState>(null);

  const [layout, setLayout] = useState<Layout>(() => {
    const stored = loadJSON<Layout>(LAYOUT_KEY, {});
    const next: Layout = { ...stored };
    specs.forEach((spec, i) => {
      if (!next[spec.id]) {
        next[spec.id] = {
          x: i * (DEFAULT_FRAME_WIDTH + GAP) + GAP,
          y: GAP,
          width: DEFAULT_FRAME_WIDTH,
          height: DEFAULT_FRAME_HEIGHT,
        };
      }
    });
    return next;
  });

  const [pan, setPan] = useState<Point>(() => loadJSON(PAN_KEY, { x: 0, y: 0 }));
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const { selectedSpecId, setSelectedSpecId } = useSelection();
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
      // On success, the file watcher picks up the deletion and Vite's
      // glob-import HMR reloads the page with the spec list already updated.
    });
  }, [pendingDelete, setSelectedSpecId]);

  useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    localStorage.setItem(PAN_KEY, JSON.stringify(pan));
  }, [pan]);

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
    },
    [pan, setSelectedSpecId],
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
      const dx = e.clientX - drag.startMouse.x;
      const dy = e.clientY - drag.startMouse.y;
      if (drag.type === "pan") {
        setPan({ x: drag.startPan.x + dx, y: drag.startPan.y + dy });
      } else if (drag.type === "card") {
        setLayout((prev) => ({
          ...prev,
          [drag.id]: { ...prev[drag.id], x: drag.startPos.x + dx, y: drag.startPos.y + dy },
        }));
      } else if (drag.type === "resize") {
        setLayout((prev) => ({
          ...prev,
          [drag.id]: {
            ...prev[drag.id],
            width: Math.max(MIN_FRAME_WIDTH, drag.startSize.width + dx),
            height: Math.max(MIN_FRAME_HEIGHT, drag.startSize.height + dy),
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

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!selectedSpecId) return;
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
  }, [selectedSpecId, specs]);

  const viewportRect = {
    left: -pan.x - VIRTUALIZE_MARGIN,
    top: -pan.y - VIRTUALIZE_MARGIN,
    right: -pan.x + viewport.width + VIRTUALIZE_MARGIN,
    bottom: -pan.y + viewport.height + VIRTUALIZE_MARGIN,
  };

  function isVisible(frame: Frame) {
    return (
      frame.x + frame.width >= viewportRect.left &&
      frame.x <= viewportRect.right &&
      frame.y + frame.height >= viewportRect.top &&
      frame.y <= viewportRect.bottom
    );
  }

  const liveCount = specs.filter((s) => isVisible(layout[s.id])).length;

  return (
    <div
      ref={containerRef}
      className="h-full w-full canvas-texture overflow-hidden relative cursor-default"
      onMouseDown={handleBackgroundMouseDown}
    >
      <div style={{ position: "absolute", left: 0, top: 0, transform: `translate(${pan.x}px, ${pan.y}px)` }}>
        {specs.map((spec) => {
          const frame = layout[spec.id];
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
          <div className="glass-panel rounded-(--radius-panel) px-4 py-3 text-(--color-ink-600) text-[13px]">
            No specs in ./specs yet.
          </div>
        </div>
      )}

      <div className="absolute bottom-3 left-3 text-[11px] text-(--color-ink-400) font-mono pointer-events-none">
        {liveCount}/{specs.length} rendered live
      </div>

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
