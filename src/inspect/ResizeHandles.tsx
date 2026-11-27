import type { Handle } from "./resize";

const HANDLES: Handle[] = [
  // Edges first, so a corner is on top where they meet.
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
];

const side = (v: number, low: string, high: string) => (v < 0 ? low : v > 0 ? high : "");
const nameOf = (h: Handle) => [side(h.y, "top", "bottom"), side(h.x, "left", "right")].filter(Boolean).join("-");
const cursorOf = (h: Handle) => (h.x === 0 ? "ns-resize" : h.y === 0 ? "ew-resize" : h.x === h.y ? "nwse-resize" : "nesw-resize");

const GRAB = "var(--sk-space-4, 8px)";

/**
 * The handles of a selected component, laid over its outline (the parent is the outlined box):
 * small squares at the corners; the edges are grabbed along their whole length.
 */
export function ResizeHandles({ onStart, onReset }: { onStart: (handle: Handle, e: React.MouseEvent) => void; onReset: (handle: Handle) => void }) {
  return (
    <>
      {HANDLES.map((h) => {
        const corner = h.x !== 0 && h.y !== 0;
        return (
          <div
            key={nameOf(h)}
            data-resize-handle={nameOf(h)}
            onMouseDown={(e) => onStart(h, e)}
            onDoubleClick={() => onReset(h)}
            style={{
              position: "absolute",
              left: h.x < 0 ? 0 : h.x > 0 ? "100%" : 0,
              top: h.y < 0 ? 0 : h.y > 0 ? "100%" : 0,
              width: h.x === 0 ? "100%" : corner ? "var(--sk-space-6, 16px)" : GRAB,
              height: h.y === 0 ? "100%" : corner ? "var(--sk-space-6, 16px)" : GRAB,
              transform: `translate(${h.x === 0 ? "0" : "-50%"}, ${h.y === 0 ? "0" : "-50%"})`,
              display: "grid",
              placeItems: "center",
              pointerEvents: "auto",
              cursor: cursorOf(h),
            }}
          >
            {corner && (
              <div
                style={{
                  width: "var(--sk-space-4, 8px)",
                  height: "var(--sk-space-4, 8px)",
                  boxSizing: "border-box",
                  background: "var(--sk-color-swatch-blue-fg, #fff)",
                  border: "1px solid var(--color-selection)",
                }}
              />
            )}
          </div>
        );
      })}
    </>
  );
}
