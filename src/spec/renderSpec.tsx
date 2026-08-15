import { createElement, type Key, type ReactNode } from "react";
import { getComponent } from "../ds/registry";
import type { SpecNode } from "./types";

function UnknownComponent({ name }: { name: string }) {
  return (
    <div
      style={{
        border: "1.5px dashed #e2483f",
        borderRadius: 8,
        padding: 8,
        color: "#e2483f",
        fontFamily: "Inter, sans-serif",
        fontSize: 12,
      }}
    >
      Unknown design-system component: <strong>{name}</strong>
    </div>
  );
}

/**
 * Spec -> React tree. Every node must name a component the linked design
 * system actually exports; nodes that don't resolve render a visible error
 * instead of silently falling back to hand-authored markup. This is what
 * makes "built only from the design system" true by construction rather
 * than by convention.
 */
export function renderSpecNode(node: SpecNode, key?: Key): ReactNode {
  const Component = getComponent(node.component);

  const children = Array.isArray(node.children)
    ? node.children.map((child, i) => renderSpecNode(child, i))
    : node.children;

  if (!Component) {
    return <UnknownComponent key={key} name={node.component} />;
  }

  return createElement(Component, { ...node.props, key }, children);
}

export function renderSpec(spec: { root: SpecNode }): ReactNode {
  return renderSpecNode(spec.root);
}

/** Walks a spec tree and collects every component name that isn't in the registry. */
export function collectUnknownComponents(
  node: SpecNode,
  isKnown: (name: string) => boolean,
  found: Set<string> = new Set(),
): Set<string> {
  if (!isKnown(node.component)) found.add(node.component);
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectUnknownComponents(child, isKnown, found);
  }
  return found;
}
