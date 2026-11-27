import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type MouseEvent, type Ref, type RefObject } from "react";
import { Badge } from "../ui";

/** Which corner of a frame is being dragged: -1 is left/top, 1 is right/bottom. */
export type Corner = { x: -1 | 1; y: -1 | 1 };

const CORNERS: Corner[] = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
];

export type FrameSelectionHandle = { sync: () => void };

type Props = {
  ref: Ref<FrameSelectionHandle>;
  containerRef: RefObject<HTMLDivElement | null>;
  specId: string;
  width: number;
  height: number;
  onResizeMouseDown: (id: string, corner: Corner, e: MouseEvent) => void;
};

/**
 * The selected frame's outline, corner handles and size. Drawn in screen pixels over the canvas,
 * not inside the zoomed layer, so the line is 1px and the handles keep their size at any zoom.
 * `sync()` moves it onto the frame straight through the DOM, so a pan, zoom or drag can call it
 * every animation frame without re-rendering anything.
 */
export function FrameSelection({ ref, containerRef, specId, width, height, onResizeMouseDown }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  const artboard = useCallback(
    () => containerRef.current?.querySelector<HTMLElement>(`[data-frame-id="${CSS.escape(specId)}"]`) ?? null,
    [containerRef, specId],
  );

  const sync = useCallback(() => {
    const box = boxRef.current;
    const frame = artboard();
    if (!box || !frame || !containerRef.current) return;
    const rect = frame.getBoundingClientRect();
    const origin = containerRef.current.getBoundingClientRect();
    // Whole pixels, or a 1px line is smeared across two.
    const left = Math.round(rect.left - origin.left);
    const top = Math.round(rect.top - origin.top);
    box.style.transform = `translate(${left}px, ${top}px)`;
    box.style.width = `${Math.round(rect.right - origin.left) - left}px`;
    box.style.height = `${Math.round(rect.bottom - origin.top) - top}px`;
  }, [artboard, containerRef]);

  useImperativeHandle(ref, () => ({ sync }), [sync]);
  useLayoutEffect(sync);
  // The frame can move without this re-rendering (its name bar growing, say).
  useEffect(() => {
    const card = artboard()?.parentElement?.parentElement;
    if (!card) return;
    const observer = new ResizeObserver(sync);
    observer.observe(card);
    return () => observer.disconnect();
  }, [artboard, sync]);

  return (
    <div
      ref={boxRef}
      data-frame-selection={specId}
      style={{ position: "absolute", left: 0, top: 0, zIndex: 14, boxSizing: "border-box", border: "1px solid var(--color-selection)", pointerEvents: "none" }}
    >
      {CORNERS.map((corner) => (
        // A larger grab area around a small square, centred on the outline's corner.
        <div
          key={`${corner.x},${corner.y}`}
          data-resize-corner={`${corner.y < 0 ? "top" : "bottom"}-${corner.x < 0 ? "left" : "right"}`}
          title="Drag to resize"
          onMouseDown={(e) => onResizeMouseDown(specId, corner, e)}
          style={{
            position: "absolute",
            [corner.x < 0 ? "left" : "right"]: "-0.5px",
            [corner.y < 0 ? "top" : "bottom"]: "-0.5px",
            transform: `translate(${corner.x * 50}%, ${corner.y * 50}%)`,
            width: "var(--sk-space-6, 16px)",
            height: "var(--sk-space-6, 16px)",
            display: "grid",
            placeItems: "center",
            pointerEvents: "auto",
            cursor: corner.x === corner.y ? "nwse-resize" : "nesw-resize",
          }}
        >
          <div
            style={{
              width: "var(--sk-space-4, 8px)",
              height: "var(--sk-space-4, 8px)",
              boxSizing: "border-box",
              background: "var(--sk-color-swatch-blue-fg, #fff)",
              border: "1px solid var(--color-selection)",
            }}
          />
        </div>
      ))}
      <div style={{ position: "absolute", top: "100%", left: "50%", transform: "translateX(-50%)", marginTop: "var(--sk-space-4, 8px)", whiteSpace: "nowrap" }}>
        <Badge variant="tag" color="blue">
          {Math.round(width)} × {Math.round(height)}
        </Badge>
      </div>
    </div>
  );
}
