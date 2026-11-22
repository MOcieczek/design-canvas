import { getNode, insertChild, removeNode, type NodePath } from "../spec/ops";
import { isSlotProp, type SpecNode } from "../spec/types";
import type { ComponentInfo } from "../ds/registry";

/**
 * A design system documents a component's options per family, not per part. The part that takes
 * an option is named in its description ("Drawer.Popup's `variant` prop"); an option with no such
 * mention belongs to the family's Root (a Thumbnail's size). Returns the exported part name
 * ("DrawerPopup"), or null when it is the node's own.
 */
export function ownerOf(info: ComponentInfo | null, prop: string): string | null {
  const text = `${info?.description ?? ""} ${(info?.usage?.do ?? []).join(" ")}`;
  const match = new RegExp("\\b([A-Z]\\w*)\\.([A-Z]\\w*)['’]s `?" + prop + "`?").exec(text);
  return match ? `${match[1]}${match[2]}` : null;
}

/** The path of the nearest node called `component`: the selection itself, an ancestor, else something inside it. */
export function findPart(root: SpecNode, from: NodePath, component: string): NodePath | null {
  for (let at = from; ; at = at.slice(0, -1)) {
    if (getNode(root, at)?.component === component) return at;
    if (at.length === 0) break;
  }
  const queue: NodePath[] = [from];
  while (queue.length > 0) {
    const at = queue.shift()!;
    const node = getNode(root, at);
    if (!node) continue;
    if (node.component === component) return at;
    if (Array.isArray(node.children)) node.children.forEach((c, i) => typeof c === "object" && queue.push([...at, i]));
    for (const [name, value] of Object.entries(node.props ?? {})) if (isSlotProp(value)) queue.push([...at, name]);
  }
  return null;
}

/**
 * What switching a variant has to change besides the prop, per the design system's own rules.
 * A Drawer's `floating` variant is non-blocking: no backdrop; `edge` is the blocking one:
 * a backdrop before the popup. (Placed on a screen, a drawer's root is never modal, in either
 * variant, so the canvas stays usable.)
 */
export function afterVariantChange(root: SpecNode, ownerPath: NodePath, prop: string, value: unknown): SpecNode {
  const owner = getNode(root, ownerPath);
  if (!owner || prop !== "variant" || owner.component !== "DrawerPopup") return root;
  const portalPath = ownerPath.slice(0, -1);
  if (getNode(root, portalPath)?.component !== "DrawerPortal") return root;
  const floating = value === "floating";
  let next = root;

  const siblings = getNode(next, portalPath)?.children;
  if (floating) {
    // Remove backdrops (from the end, so earlier paths stay valid).
    if (Array.isArray(siblings)) for (let i = siblings.length - 1; i >= 0; i--) if (typeof siblings[i] === "object" && (siblings[i] as SpecNode).component === "DrawerBackdrop") next = removeNode(next, [...portalPath, i]);
  } else if (Array.isArray(siblings) && !siblings.some((c) => typeof c === "object" && c.component === "DrawerBackdrop")) {
    const at = siblings.findIndex((c) => typeof c === "object" && c.component === "DrawerPopup");
    next = insertChild(next, portalPath, Math.max(0, at), { component: "DrawerBackdrop" });
  }

  return next;
}
