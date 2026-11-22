import { isSlotProp, type Sketch, type SpecNode } from "./types";

/**
 * Pure edits on a spec's node tree. A node is addressed by a path: indices
 * into `children` arrays, plus a prop name (a string) to step into an element
 * slot such as a Chip's `leadingIcon`. [] is the root.
 */
export type NodePath = (number | string)[];

export function pathKey(path: NodePath): string {
  return path.join(".");
}

export function parsePath(key: string): NodePath {
  return key === "" ? [] : key.split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p));
}

export function getNode(root: SpecNode, path: NodePath): SpecNode | undefined {
  let node: SpecNode | undefined = root;
  for (const step of path) {
    if (!node) return undefined;
    if (typeof step === "number") {
      const child: SpecNode | string | undefined = Array.isArray(node.children) ? node.children[step] : undefined;
      node = typeof child === "object" ? child : undefined;
    } else {
      const value = node.props?.[step];
      node = isSlotProp(value) ? value.$node : undefined;
    }
  }
  return node;
}

/** Applies `edit` to the node at `path` (immutably), returning a new root. */
function updateAt(root: SpecNode, path: NodePath, edit: (node: SpecNode) => SpecNode | null): SpecNode | null {
  if (path.length === 0) return edit(root);
  const [step, ...rest] = path;
  if (typeof step === "number") {
    if (!Array.isArray(root.children)) return root;
    const child = root.children[step];
    if (typeof child !== "object") return root;
    const next = updateAt(child, rest, edit);
    const children = [...root.children];
    if (next === null) children.splice(step, 1);
    else children[step] = next;
    return { ...root, children: children.length > 0 ? children : undefined };
  }
  const slot = root.props?.[step];
  if (!isSlotProp(slot)) return root;
  const next = updateAt(slot.$node, rest, edit);
  const props = { ...root.props };
  if (next === null) delete props[step];
  else props[step] = { $node: next };
  return { ...root, props: Object.keys(props).length > 0 ? props : undefined };
}

/** Replaces the node at `path` with what `edit` returns (a copy, other nodes shared). */
export function updateNode(root: SpecNode, path: NodePath, edit: (node: SpecNode) => SpecNode): SpecNode {
  return updateAt(root, path, edit) ?? root;
}

/** Sets the text of the `index`-th child of the node at `path` (a string child among others). */
export function setChildText(root: SpecNode, path: NodePath, index: number, text: string): SpecNode {
  return updateNode(root, path, (node) => (Array.isArray(node.children) ? { ...node, children: node.children.map((c, i) => (i === index ? text : c)) } : node));
}

/** Inserts `node` into the children of the node at `parentPath`, at `index`. */
export function insertChild(root: SpecNode, parentPath: NodePath, index: number, node: SpecNode): SpecNode {
  return updateNode(root, parentPath, (parent) => {
    const children = Array.isArray(parent.children) ? [...parent.children] : typeof parent.children === "string" ? [parent.children] : [];
    children.splice(Math.max(0, Math.min(index, children.length)), 0, node);
    return { ...parent, children };
  });
}

export function removeNode(root: SpecNode, path: NodePath): SpecNode {
  if (path.length === 0) return root; // the root can't be removed
  return updateAt(root, path, () => null) ?? root;
}

export function setProp(root: SpecNode, path: NodePath, name: string, value: unknown): SpecNode {
  return (
    updateAt(root, path, (node) => {
      const props = { ...node.props };
      if (value === undefined || value === "" || value === false) delete props[name];
      else props[name] = value;
      return { ...node, props: Object.keys(props).length > 0 ? props : undefined };
    }) ?? root
  );
}

export function setText(root: SpecNode, path: NodePath, text: string): SpecNode {
  return updateAt(root, path, (node) => ({ ...node, children: text })) ?? root;
}

/** Swaps the node's component for another. `keepProps` decides which of the
 * existing props carry over (the caller knows the target's props). */
export function replaceComponent(root: SpecNode, path: NodePath, component: string, keepProps: (name: string, value: unknown) => boolean): SpecNode {
  return (
    updateAt(root, path, (node) => {
      const props: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(node.props ?? {})) if (keepProps(name, value)) props[name] = value;
      return { ...node, component, props: Object.keys(props).length > 0 ? props : undefined };
    }) ?? root
  );
}

/** Sets (or, with undefined, clears) a node's draft position/size on a sketch frame. */
export function setSketch(root: SpecNode, path: NodePath, patch: Partial<Sketch> | undefined): SpecNode {
  return (
    updateAt(root, path, (node) => {
      if (patch === undefined) {
        const { sketch: _gone, ...rest } = node;
        return rest;
      }
      const next: Sketch = { x: 0, y: 0, ...node.sketch, ...patch };
      if (next.width === undefined) delete next.width;
      if (next.height === undefined) delete next.height;
      return { ...node, sketch: next };
    }) ?? root
  );
}

/** Appends a node to a sketch frame's root at a draft position. */
export function addSketchNode(root: SpecNode, node: SpecNode, at: Sketch): { root: SpecNode; path: NodePath } {
  const children = Array.isArray(root.children) ? root.children : [];
  const sketch: Sketch = { x: Math.max(0, Math.round(at.x)), y: Math.max(0, Math.round(at.y)) };
  if (at.width !== undefined) sketch.width = Math.round(at.width);
  if (at.height !== undefined) sketch.height = Math.round(at.height);
  const placed: SpecNode = { ...node, sketch };
  return { root: { ...root, children: [...children, placed] }, path: [children.length] };
}
