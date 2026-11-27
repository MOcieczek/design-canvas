import { useEffect, useState, type RefObject } from "react";
import { SPEC_PATH_ATTR } from "../spec/renderSpec";
import { getNode, parsePath, pathKey } from "../spec/ops";
import { useSelection, type NodeRef } from "../state/selection";
import type { Spec } from "../spec/types";
import { Badge, Text } from "../ui";
import { resetSize, startResize } from "./resize";
import { ResizeHandles } from "./ResizeHandles";

/** `size` is the component's own size in the screen's px (not the zoomed one), for one that can
 * be resized: it has an element of its own and isn't the frame's root. */
type Box = { x: number; y: number; width: number; height: number; label: string; size?: { width: number; height: number } };

/** The element rendered for a node — or, for a part with no element of its own
 * (a Popover root, a Portal), the nearest ancestor that has one. */
function findElement(container: HTMLElement, spec: Spec | undefined, ref: NodeRef): { el: HTMLElement; path: string } | null {
  if (!spec) return null;
  let path = parsePath(ref.path);
  for (;;) {
    const value = `${ref.specId}|${pathKey(path)}`;
    const el = container.querySelector<HTMLElement>(`[${SPEC_PATH_ATTR}="${value.replace(/"/g, '\\"')}"]`);
    if (el) return { el, path: pathKey(path) };
    if (path.length === 0) return null;
    path = path.slice(0, -1);
  }
}

function measure(container: HTMLElement, specs: Spec[], ref: NodeRef | null): Box | null {
  if (!ref) return null;
  const spec = specs.find((s) => s.id === ref.specId);
  const found = findElement(container, spec, ref);
  if (!found || !spec) return null;
  const rect = found.el.getBoundingClientRect();
  const origin = container.getBoundingClientRect();
  const node = getNode(spec.root, parsePath(found.path));
  const resizable = found.path === ref.path && found.path !== "";
  return {
    x: rect.left - origin.left,
    y: rect.top - origin.top,
    width: rect.width,
    height: rect.height,
    label: (node?.component ?? "").replace(/^icon:/, ""),
    ...(resizable ? { size: { width: found.el.offsetWidth, height: found.el.offsetHeight } } : {}),
  };
}

/**
 * Outlines for the hovered and the selected component, drawn over the canvas, the selected one
 * with resize handles and its size.
 * They're measured from the real elements every frame (the canvas pans and
 * zooms, frames re-render). Only the handles take the pointer.
 */
export function InspectOverlay({ containerRef, specs }: { containerRef: RefObject<HTMLDivElement | null>; specs: Spec[] }) {
  const { hoveredNode, selectedNode } = useSelection();
  const [boxes, setBoxes] = useState<{ hover: Box | null; selected: Box | null }>({ hover: null, selected: null });
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    let frame = 0;
    let last = "";
    const tick = () => {
      const container = containerRef.current;
      if (container) {
        const next = {
          hover: hoveredNode && hoveredNode.path !== selectedNode?.path ? measure(container, specs, hoveredNode) : null,
          selected: measure(container, specs, selectedNode),
        };
        const key = JSON.stringify(next);
        if (key !== last) {
          last = key;
          setBoxes(next);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [containerRef, specs, hoveredNode, selectedNode]);

  const handles = (ref: NodeRef) => (
    <ResizeHandles
      onStart={(handle, e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        // A field in the inspector gives up the keyboard, so Escape and undo act on the component.
        (document.activeElement as HTMLElement | null)?.blur?.();
        setResizing(true);
        startResize(e, ref.specId, ref.path, handle, () => setResizing(false));
      }}
      onReset={(handle) => resetSize(ref.specId, ref.path, handle)}
    />
  );

  const outline = (box: Box, strong: boolean) => (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        pointerEvents: "none",
        zIndex: 15,
        outline: `1px ${strong ? "solid" : "dashed"} var(--color-selection)`,
        outlineOffset: -1,
      }}
    >
      {strong && (
        <div
          style={{
            position: "absolute",
            left: -1,
            bottom: "100%",
            padding: "0 var(--sk-space-3, 6px)",
            background: "var(--color-selection)",
            color: "var(--sk-color-swatch-blue-fg, #fff)",
            borderRadius: "var(--sk-radius-sm, 4px) var(--sk-radius-sm, 4px) 0 0",
            whiteSpace: "nowrap",
          }}
        >
          <Text size="xs" weight="medium" style={{ color: "inherit" }}>
            {box.label}
          </Text>
        </div>
      )}
      {strong && box.size && selectedNode && (
        <>
          {handles(selectedNode)}
          <div style={{ position: "absolute", top: "100%", left: "50%", transform: "translateX(-50%)", marginTop: "var(--sk-space-4, 8px)", whiteSpace: "nowrap" }}>
            <Badge variant="tag" color="blue">
              {box.size.width} × {box.size.height}
            </Badge>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {boxes.hover && !resizing && outline(boxes.hover, false)}
      {boxes.selected && outline(boxes.selected, true)}
    </>
  );
}
