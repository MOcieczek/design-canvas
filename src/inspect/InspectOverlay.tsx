import { useEffect, useState, type RefObject } from "react";
import { SPEC_PATH_ATTR } from "../spec/renderSpec";
import { getNode, parsePath, pathKey } from "../spec/ops";
import { useSelection, type NodeRef } from "../state/selection";
import type { Spec } from "../spec/types";
import { Text } from "../ui";

type Box = { x: number; y: number; width: number; height: number; label: string };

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
  return { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height, label: (node?.component ?? "").replace(/^icon:/, "") };
}

/**
 * Outlines for the hovered and the selected component, drawn over the canvas.
 * They're measured from the real elements every frame (the canvas pans and
 * zooms, frames re-render), and never take the pointer.
 */
export function InspectOverlay({ containerRef, specs }: { containerRef: RefObject<HTMLDivElement | null>; specs: Spec[] }) {
  const { hoveredNode, selectedNode } = useSelection();
  const [boxes, setBoxes] = useState<{ hover: Box | null; selected: Box | null }>({ hover: null, selected: null });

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
        outline: `${strong ? 2 : 1}px ${strong ? "solid" : "dashed"} var(--color-accent-cyan)`,
        outlineOffset: -1,
        borderRadius: "var(--sk-radius-sm, 4px)",
      }}
    >
      {strong && (
        <div
          style={{
            position: "absolute",
            left: -1,
            bottom: "100%",
            padding: "0 var(--sk-space-3, 6px)",
            background: "var(--color-accent-cyan)",
            color: "var(--sk-color-fg-inverse, #fff)",
            borderRadius: "var(--sk-radius-sm, 4px) var(--sk-radius-sm, 4px) 0 0",
            whiteSpace: "nowrap",
          }}
        >
          <Text size="xs" weight="medium" style={{ color: "inherit" }}>
            {box.label}
          </Text>
        </div>
      )}
    </div>
  );

  return (
    <>
      {boxes.hover && outline(boxes.hover, false)}
      {boxes.selected && outline(boxes.selected, true)}
    </>
  );
}
