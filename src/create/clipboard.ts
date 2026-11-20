import { addSketchNode, getNode, parsePath, pathKey } from "../spec/ops";
import { commitRoot, getSpecs } from "../spec/store";
import type { Sketch, SpecNode } from "../spec/types";
import { localPoint } from "./drag";

/**
 * Copy / paste of components between frames. A copy remembers the component
 * (with everything inside it) and the box it occupies on its screen; a paste
 * into a sketch frame places it in that exact box, so the pasted piece lands
 * where the original sits.
 */

type Copied = { node: SpecNode; box: Sketch; specId: string; pastes: number };
let copied: Copied | null = null;

/** The box a node occupies in its frame, in the frame's own pixels (zoom-independent). */
function measure(specId: string, path: string): Sketch | null {
  const frame = document.querySelector<HTMLElement>(`[data-frame-id="${CSS.escape(specId)}"]`);
  const el = frame?.querySelector<HTMLElement>(`[data-spec-path="${CSS.escape(`${specId}|${path}`)}"]`);
  if (!frame || !el) return null;
  const rect = el.getBoundingClientRect();
  const { x, y, scale } = localPoint(frame, rect.left, rect.top);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(rect.width / scale), height: Math.round(rect.height / scale) };
}

/** Copies the component at `path` in frame `specId`. Returns false if there is nothing to copy. */
export function copyNode(specId: string, path: string): boolean {
  const spec = getSpecs().find((s) => s.id === specId);
  const node = spec ? getNode(spec.root, parsePath(path)) : undefined;
  const box = measure(specId, path);
  if (!spec || !node || !box) return false;
  const { sketch: _placement, ...bare } = JSON.parse(JSON.stringify(node)) as SpecNode;
  copied = { node: bare, box, specId, pastes: 0 };
  return true;
}

export const hasCopy = () => copied !== null;

/** The sketch frame a paste goes into: the selected one, else the only one there is. */
function targetFrame(selectedSpecId: string | null): string | null {
  const sketches = getSpecs().filter((s) => s.sketch);
  const selected = sketches.find((s) => s.id === selectedSpecId);
  if (selected) return selected.id;
  return sketches.length === 1 ? sketches[0].id : null;
}

/** Pastes the copy into the target sketch frame at its original position. Returns where it landed. */
export function pasteNode(selectedSpecId: string | null): { specId: string; path: string } | null {
  if (!copied) return null;
  const specId = targetFrame(selectedSpecId);
  const spec = getSpecs().find((s) => s.id === specId);
  if (!specId || !spec) return null;
  // Pasting back into the frame it came from would hide the copy under the original.
  const nudge = specId === copied.specId ? 16 * ++copied.pastes : 0;
  const clone = JSON.parse(JSON.stringify(copied.node)) as SpecNode;
  const { root, path } = addSketchNode(spec.root, clone, { ...copied.box, x: copied.box.x + nudge, y: copied.box.y + nudge });
  commitRoot(specId, root);
  return { specId, path: pathKey(path) };
}
