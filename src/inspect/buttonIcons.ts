import { ICON_PREFIX } from "../ds/registry";
import type { SpecNode } from "../spec/types";

/**
 * A button's icons, composed the way the design system documents it: an `Icon` child before or
 * after the text, or, for an icon-only button (`icon` + `label`), the icon alone.
 */
export type Side = "left" | "right";
type Child = SpecNode | string;

const DEFAULT_ICON = `${ICON_PREFIX}Plus`;

const childList = (node: SpecNode): Child[] => (Array.isArray(node.children) ? node.children : typeof node.children === "string" ? [node.children] : []);

/** The icon a child draws ("icon:Check"), if it is an icon: wrapped in `Icon` or bare. */
function iconOf(child: Child | undefined): string | undefined {
  if (!child || typeof child === "string") return undefined;
  if (child.component.startsWith(ICON_PREFIX)) return child.component;
  if (child.component !== "Icon" || !Array.isArray(child.children)) return undefined;
  const glyph = child.children[0];
  return typeof glyph === "object" && glyph.component.startsWith(ICON_PREFIX) ? glyph.component : undefined;
}

const iconChild = (icon: string, size: string): SpecNode => ({ component: "Icon", props: { size }, children: [{ component: icon }] });

/** Where the icon on that side is among the children (-1: none). An icon is on a side only if
 * something else is on the other side of it. */
function indexOn(children: Child[], side: Side): number {
  const at = side === "left" ? 0 : children.length - 1;
  return children.length > 1 && iconOf(children[at]) ? at : -1;
}

export function buttonIcon(node: SpecNode, side: Side): string | undefined {
  const children = childList(node);
  return iconOf(children[indexOn(children, side)]);
}

/** Adds, changes (`icon`) or removes (`undefined`) the icon on one side of the text. */
export function setButtonIcon(node: SpecNode, side: Side, icon: string | undefined): SpecNode {
  const children = [...childList(node)];
  const at = indexOn(children, side);
  if (at >= 0) {
    const current = children[at] as SpecNode;
    if (!icon) children.splice(at, 1);
    else children[at] = current.component === "Icon" ? { ...current, children: [{ component: icon }] } : { component: icon };
  } else if (icon) {
    const next = iconChild(icon, "sm");
    if (side === "left") children.unshift(next);
    else children.push(next);
  }
  return { ...node, children };
}

/**
 * Turns a button icon-only and back. The text becomes the `label` (its accessible name) and the
 * icon it had stays; going back, the label is the text again, with that icon to its left.
 */
export function setIconOnly(node: SpecNode, on: boolean): SpecNode {
  const children = childList(node);
  const props: Record<string, unknown> = { ...node.props };
  const icon = children.map(iconOf).find(Boolean);
  const text = children.filter((c): c is string => typeof c === "string").join(" ").trim();
  if (on) {
    props.icon = true;
    props.label = text || (typeof props.label === "string" ? props.label : "") || "Button";
    return { ...node, props, children: [iconChild(icon ?? DEFAULT_ICON, "md")] };
  }
  const label = typeof props.label === "string" && props.label ? props.label : "Button";
  delete props.icon;
  delete props.label;
  return { ...node, props: Object.keys(props).length > 0 ? props : undefined, children: icon ? [iconChild(icon, "sm"), label] : [label] };
}

/** The icon of an icon-only button, and setting it. */
export const soleIcon = (node: SpecNode): string | undefined => childList(node).map(iconOf).find(Boolean);

export function setSoleIcon(node: SpecNode, icon: string): SpecNode {
  const children = childList(node);
  const at = children.findIndex((c) => iconOf(c));
  if (at < 0) return { ...node, children: [iconChild(icon, "md")] };
  const current = children[at] as SpecNode;
  return { ...node, children: children.map((c, i) => (i !== at ? c : current.component === "Icon" ? { ...current, children: [{ component: icon }] } : { component: icon })) };
}
