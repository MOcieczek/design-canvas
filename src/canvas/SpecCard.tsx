import type { MouseEvent } from "react";
import type { Spec } from "../spec/types";
import { renderSpec, collectUnknownComponents } from "../spec/renderSpec";
import { listComponentNames } from "../ds/registry";
import { ErrorBoundary } from "../components/ErrorBoundary";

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
  const unknown = live
    ? collectUnknownComponents(spec.root, (n) => new Set(listComponentNames()).has(n))
    : new Set<string>();

  return (
    <div style={{ position: "absolute", left: x, top: y, width }}>
      <div
        onMouseDown={onHandleMouseDown}
        style={{
          cursor: "grab",
          userSelect: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "6px 10px",
          marginBottom: 8,
          borderRadius: 8,
          background: selected ? "#070d10" : "rgba(255,255,255,0.92)",
          backdropFilter: "blur(6px)",
          color: selected ? "#ffffff" : "#323241",
          boxShadow: "0px 1px 3px rgba(62,65,86,0.15), 0px 0px 1px rgba(62,65,86,0.4)",
          fontFamily: "Inter, sans-serif",
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        <span>{spec.name}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {unknown.size > 0 && (
            <span style={{ color: "#ff8a80", fontSize: 11, fontWeight: 600 }}>
              {unknown.size} unknown
            </span>
          )}
          <span
            style={{
              fontFamily: "ui-monospace, monospace",
              fontSize: 11,
              fontWeight: 500,
              opacity: 0.6,
            }}
          >
            {Math.round(width)}×{Math.round(height)}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDeleteClick();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            title="Delete"
            className={selected ? "hover:bg-white/15" : "hover:bg-black/5"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 20,
              height: 20,
              padding: 0,
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "inherit",
              opacity: 0.6,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path
                d="M2.5 4h11M6 4V2.5h4V4M4.5 4l.6 9a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* The frame — a resizable artboard, like a Figma frame. Every spec
          renders inside this by default; it's canvas chrome, not content,
          so specs don't need their own "page" wrapper component. */}
      <div style={{ position: "relative", width, height }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "#ffffff",
            borderRadius: 8,
            border: "1px solid rgba(121,121,131,0.16)",
            boxShadow: "0px 1px 3px rgba(62,65,86,0.15), 0px 0px 1px rgba(62,65,86,0.4)",
            overflow: "auto",
          }}
        >
          {live ? (
            <ErrorBoundary
              key={spec.id}
              fallback={(error) => (
                <div
                  style={{
                    border: "1.5px dashed #e2483f",
                    borderRadius: 8,
                    margin: 8,
                    padding: 8,
                    color: "#e2483f",
                    fontFamily: "Inter, sans-serif",
                    fontSize: 11,
                  }}
                >
                  Threw while rendering: {error.message}
                </div>
              )}
            >
              {renderSpec(spec)}
            </ErrorBoundary>
          ) : (
            <div style={{ width: "100%", height: "100%", background: "rgba(121,121,131,0.04)" }} />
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
              stroke="#797983"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
