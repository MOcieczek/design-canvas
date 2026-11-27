import { getNode, insertChild, removeNode, setProp, type NodePath } from "../spec/ops";
import type { SpecNode } from "../spec/types";

/**
 * Which picture the selection stands for: an Image, or a tile's (a Thumbnail or an Avatar,
 * selected as itself, its image, its fallback or something inside that).
 */
export type ImageTarget = { kind: "image"; path: NodePath } | { kind: "tile"; root: NodePath; image: NodePath | null; part: string };

/** Each tile's root, and the part that holds its picture. */
const TILES: Record<string, string> = { ThumbnailRoot: "ThumbnailImage", AvatarRoot: "AvatarImage" };

export function imageTarget(spec: SpecNode, path: NodePath): ImageTarget | null {
  const component = getNode(spec, path)?.component;
  if (component === "Image") return { kind: "image", path };
  // Up from the selection to the tile it belongs to (a fallback's initials are two levels in).
  for (let up = 0; up <= 2 && up <= path.length; up++) {
    const root = path.slice(0, path.length - up);
    const node = getNode(spec, root);
    const part = node ? TILES[node.component] : undefined;
    if (!node || !part) continue;
    const at = Array.isArray(node.children) ? node.children.findIndex((c) => typeof c === "object" && c.component === part) : -1;
    return { kind: "tile", root, image: at >= 0 ? [...root, at] : null, part };
  }
  return null;
}

/** The design system's own stand-in picture (its Image examples): a grey box with a circle. */
const PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='400'%3E%3Crect width='640' height='400' fill='%23a1a1aa'/%3E%3Ccircle cx='320' cy='200' r='90' fill='%23e9e9ec'/%3E%3C/svg%3E";

/** The picture there is, if any: a placeholder (a drawn-inline SVG) doesn't count. */
export function imageSource(spec: SpecNode, target: ImageTarget): string | undefined {
  const path = target.kind === "image" ? target.path : target.image;
  const src = path ? getNode(spec, path)?.props?.src : undefined;
  return typeof src === "string" && src && !src.startsWith("data:image/svg+xml") ? src : undefined;
}

/** The spec with the picture set; a tile without an image part gets one, ahead of its fallback. */
export function setImageSource(spec: SpecNode, target: ImageTarget, src: string, name: string): SpecNode {
  if (target.kind === "image") {
    const next = setProp(spec, target.path, "src", src);
    // An Image must have a description; keep one that's there.
    return getNode(spec, target.path)?.props?.alt === undefined ? setProp(next, target.path, "alt", name) : next;
  }
  if (target.image) return setProp(spec, target.image, "src", src);
  return insertChild(spec, target.root, 0, { component: target.part, props: { src } });
}

/** Takes the picture out: an Image goes back to the placeholder, a tile to its initials or icon. */
export function removeImage(spec: SpecNode, target: ImageTarget): SpecNode {
  if (target.kind === "image") return setProp(spec, target.path, "src", PLACEHOLDER);
  return target.image ? removeNode(spec, target.image) : spec;
}
