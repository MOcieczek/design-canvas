import { useState, type MouseEvent } from "react";
import type { Spec } from "../spec/types";
import { FrameContext } from "../spec/frameContext";
import { renderSpec, collectUnknownComponents, isBuiltinComponent } from "../spec/renderSpec";
import { listComponentNames } from "../ds/registry";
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
  onHandleMouseDown: (e: MouseEvent) => void;
  onResizeMouseDown: (e: MouseEvent) => void;
  onDeleteClick: () => void;
};

export function SpecCard({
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
}: SpecCardProps) {
  const [frameEl, setFrameEl] = useState<HTMLElement | null>(null);
  const unknown = live
    ? collectUnknownComponents(spec.root, (n) => isBuiltinComponent(n) || new Set(listComponentNames()).has(n))
    : new Set<string>();

  return (
    <div style={{ position: "absolute", left: x, top: y, width }}>
      <Stack
        direction="row"
        align="center"
        justify="between"
        gap="4"
        onMouseDown={onHandleMouseDown}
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
          {!spec.builtin && (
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
                      onDeleteClick();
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
              <FrameContext.Provider value={frameEl}>{renderSpec(spec)}</FrameContext.Provider>
            </ErrorBoundary>
          ) : (
            <div style={{ width: "100%", height: "100%", background: "var(--color-ink-100)" }} />
          )}
        </div>

        <div
          onMouseDown={onResizeMouseDown}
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
}
