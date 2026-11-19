import { memo, useMemo, useState, type MouseEvent } from "react";
import type { Spec } from "../spec/types";
import { FrameContext } from "../spec/frameContext";
import { renderSpec, collectUnknownComponents, isBuiltinComponent, SPEC_PATH_ATTR } from "../spec/renderSpec";
import { useSelection, type NodeRef } from "../state/selection";
import { isKnownComponent } from "../ds/registry";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Button, Stack, Text, TooltipPopup, TooltipPortal, TooltipPositioner, TooltipRoot, TooltipTrigger } from "../ui";

export const DEFAULT_FRAME_WIDTH = 420;
export const DEFAULT_FRAME_HEIGHT = 760;
export const MIN_FRAME_WIDTH = 280;
export const MIN_FRAME_HEIGHT = 320;

type SpecCardProps = {
  spec: Spec;
  x: number;
  y: number;
  width: number;
  height: number;
  live: boolean;
  selected?: boolean;
  /** Stable callbacks that take the frame's id/spec, so a card's props only
   * change when ITS position, size or content does (see the memo below). */
  onHandleMouseDown: (id: string, e: MouseEvent) => void;
  onResizeMouseDown: (id: string, e: MouseEvent) => void;
  onDeleteClick: (spec: Spec) => void;
  /** Double-clicking the header zooms the view to this frame. */
  onHeaderDoubleClick: (id: string) => void;
};

/**
 * The rendered contents of a frame. Memoized on its own: panning, zooming,
 * moving or resizing a card and hovering inside edit mode all re-render the
 * card around it, and none of that should re-render (potentially hundreds of
 * components of) its contents.
 */
const FrameBody = memo(function FrameBody({ spec, edit, frameEl }: { spec: Spec; edit: boolean; frameEl: HTMLElement | null }) {
  return (
    <ErrorBoundary
      key={spec.id}
      fallback={(error) => (
        <Text
          size="xs"
          variant="danger"
          style={{ display: "block", margin: "var(--sk-space-4, 8px)", padding: "var(--sk-space-4, 8px)", border: "1.5px dashed currentColor", borderRadius: "var(--sk-radius-lg, 8px)" }}
        >
          Threw while rendering: {error.message}
        </Text>
      )}
    >
      <FrameContext.Provider value={frameEl}>{renderSpec(spec, { edit })}</FrameContext.Provider>
    </ErrorBoundary>
  );
});

export const SpecCard = memo(function SpecCard({
  spec,
  x,
  y,
  width,
  height,
  live,
  selected,
  onHandleMouseDown,
  onResizeMouseDown,
  onDeleteClick,
  onHeaderDoubleClick,
}: SpecCardProps) {
  const [frameEl, setFrameEl] = useState<HTMLElement | null>(null);
  const { editMode, setSelectedNode, setHoveredNode, setSelectedSpecId } = useSelection();

  // Edit mode: the frame's contents stop reacting (no opening a modal, no
  // typing) and clicks pick the component under the pointer instead.
  const nodeAt = (e: { clientX: number; clientY: number; target: EventTarget | null }): NodeRef | null => {
    // Everything under the pointer, topmost first — skipping a modal's backdrop,
    // which covers the whole frame but isn't what you meant to pick.
    const stack = document.elementsFromPoint(e.clientX, e.clientY);
    const candidates = stack.length > 0 ? stack : [e.target as Element];
    for (const el of candidates) {
      const value = el.getAttribute?.(SPEC_PATH_ATTR);
      if (!value || (el.getAttribute("data-slot") ?? "").endsWith("backdrop")) continue;
      const [specId, path] = value.split("|");
      if (specId === spec.id) return { specId, path };
    }
    return null;
  };
  const swallow = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const editHandlers = editMode
    ? {
        onClickCapture: (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          setSelectedSpecId(spec.id);
          setSelectedNode(nodeAt(e) ?? { specId: spec.id, path: "" });
        },
        onMouseDownCapture: (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
        },
        onMouseMoveCapture: (e: MouseEvent) => setHoveredNode(nodeAt(e)),
        onMouseLeave: () => setHoveredNode(null),
        onPointerDownCapture: swallow,
        onPointerUpCapture: swallow,
        onMouseUpCapture: swallow,
        onDoubleClickCapture: swallow,
        onKeyDownCapture: swallow,
        onKeyUpCapture: swallow,
        onContextMenuCapture: swallow,
      }
    : {};
  const unknown = useMemo(
    () => (live ? collectUnknownComponents(spec.root, (n) => isBuiltinComponent(n) || isKnownComponent(n)) : new Set<string>()),
    [live, spec],
  );

  return (
    <div style={{ position: "absolute", left: x, top: y, width }}>
      <Stack
        direction="row"
        align="center"
        justify="between"
        gap="4"
        onMouseDown={(e: MouseEvent) => onHandleMouseDown(spec.id, e)}
        onDoubleClick={() => onHeaderDoubleClick(spec.id)}
        style={{
          cursor: "grab",
          userSelect: "none",
          padding: "var(--spacing) var(--sk-space-5, 12px)",
          marginBottom: 8,
          borderRadius: "var(--radius-btn)",
          background: selected ? "var(--color-accent-cyan)" : "var(--color-surface)",
          color: selected ? "var(--sk-color-fg-inverse, #fff)" : "var(--color-ink-900)",
          boxShadow: "var(--shadow-small)",
        }}
      >
        <Text size="xs" weight="semibold" style={{ color: "inherit" }}>
          {spec.name}
        </Text>
        <Stack direction="row" align="center" gap="4">
          {unknown.size > 0 && (
            <Text size="xs" weight="semibold" variant="danger">
              {unknown.size} unknown
            </Text>
          )}
          <Text size="xs" style={{ color: "inherit", opacity: 0.6 }}>
            {Math.round(width)}×{Math.round(height)}
          </Text>
          {(
            <TooltipRoot>
              <TooltipTrigger
                render={
                  <Button
                    icon
                    label="Delete"
                    variant="ghost"
                    size="sm"
                    onClick={(e: MouseEvent) => {
                      e.stopPropagation();
                      onDeleteClick(spec);
                    }}
                    onMouseDown={(e: MouseEvent) => e.stopPropagation()}
                  >
                    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                      <path
                        d="M2.5 4h11M6 4V2.5h4V4M4.5 4l.6 9a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </Button>
                }
              />
              <TooltipPortal>
                <TooltipPositioner sideOffset={6}>
                  <TooltipPopup>Delete frame</TooltipPopup>
                </TooltipPositioner>
              </TooltipPortal>
            </TooltipRoot>
          )}
        </Stack>
      </Stack>

      {/* The frame — a resizable artboard, like a Figma frame. Every spec
          renders inside this by default; it's canvas chrome, not content,
          so specs don't need their own "page" wrapper component. */}
      <div style={{ position: "relative", width, height }}>
        <div
          ref={setFrameEl}
          className={editMode ? "inspect-cursor" : undefined}
          {...editHandlers}
          style={{
            position: "absolute",
            inset: 0,
            // A transform makes this the containing block for position:fixed
            // descendants, so an overlay (Drawer, Modal) portaled into the
            // frame is laid out against the artboard, not the browser window.
            transform: "translateZ(0)",
            background: "var(--color-surface)",
            borderRadius: "var(--radius-btn)",
            border: "1px solid var(--color-hairline)",
            boxShadow: "var(--shadow-small)",
            overflow: "auto",
          }}
        >
          {live ? (
            <FrameBody spec={spec} edit={editMode} frameEl={frameEl} />
          ) : (
            <div style={{ width: "100%", height: "100%", background: "var(--color-ink-100)" }} />
          )}
        </div>

        <div
          onMouseDown={(e: MouseEvent) => onResizeMouseDown(spec.id, e)}
          title="Drag to resize"
          style={{
            position: "absolute",
            bottom: 4,
            right: 4,
            width: 14,
            height: 14,
            cursor: "nwse-resize",
            opacity: 0.5,
          }}
        >
          <svg viewBox="0 0 14 14" width="14" height="14">
            <path
              d="M12 2 L2 12 M12 6 L6 12 M12 10 L10 12"
              stroke="var(--color-ink-400)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
});
