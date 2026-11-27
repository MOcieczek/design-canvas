import { DEMO_PHOTO } from "../create/exampleToSpec";
import { getNode, updateNode, type NodePath } from "../spec/ops";
import type { SpecNode } from "../spec/types";

/**
 * The two kinds of Avatar the design system shows: with a photo, or its fallback initials. It
 * isn't a prop: it is which parts the avatar has. (Size and colour are props, with their own
 * menus.) "empty" is an avatar that has lost both and draws nothing.
 */
export type AvatarVariant = "photo" | "initials" | "empty";

const parts = (node: SpecNode): SpecNode[] => (Array.isArray(node.children) ? node.children.filter((c): c is SpecNode => typeof c === "object") : []);

/** The avatar the selection belongs to (itself, its image, its fallback or something inside that). */
export function avatarRoot(spec: SpecNode, path: NodePath): NodePath | null {
  for (let up = 0; up <= 2 && up <= path.length; up++) {
    const at = path.slice(0, path.length - up);
    if (getNode(spec, at)?.component === "AvatarRoot") return at;
  }
  return null;
}

export function avatarVariant(spec: SpecNode, root: NodePath): AvatarVariant {
  const node = getNode(spec, root);
  const children = node ? parts(node) : [];
  if (children.some((c) => c.component === "AvatarImage" && c.props?.src)) return "photo";
  return children.some((c) => c.component === "AvatarFallback") ? "initials" : "empty";
}

/** The design system's rule is that the fallback is always there, so both variants have it. A
 * photo starts as the demo picture, to be removed and replaced by an upload. */
export function setAvatarVariant(spec: SpecNode, root: NodePath, variant: "photo" | "initials"): SpecNode {
  return updateNode(spec, root, (node) => {
    const children = parts(node);
    const image = children.find((c) => c.component === "AvatarImage");
    const fallback = children.find((c) => c.component === "AvatarFallback") ?? { component: "AvatarFallback", children: "AB" };
    const photo = { ...image, component: "AvatarImage", props: { ...image?.props, src: image?.props?.src || DEMO_PHOTO } };
    return { ...node, children: variant === "photo" ? [photo, fallback] : [fallback] };
  });
}
