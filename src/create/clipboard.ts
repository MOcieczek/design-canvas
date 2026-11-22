import { getFamilyOf } from "../ds/registry";
import { addSketchNode, getNode, parsePath, pathKey, type NodePath } from "../spec/ops";
import { commitRoot, getSpecs } from "../spec/store";
import type { Sketch, SpecNode } from "../spec/types";
import { notify } from "../state/notice";
import { localPoint } from "./drag";

/**
 * Copy / paste of components between frames. A copy remembers the component
 * (with everything inside it) and the box it occupies on its screen; a paste
 * into a sketch frame places it in that exact box, so the pasted piece lands
 * where the original sits.
 *
 * Both always say what happened (a notice), and a copy that can't be made leaves
 * the clipboard empty rather than keeping an older copy that a paste would
 * then bring back.
 */

type Copied = { node: SpecNode; name: string; box: Sketch; specId: string; pastes: number };
let copied: Copied | null = null;

/** The clipboard lives on the server too, so it survives switching project (a page reload) and
 * works between canvases on different ports. */
const saveClip = (clip: Copied) =>
  void fetch("/api/clipboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clip) }).catch(() => {});

async function loadClip(): Promise<Copied | null> {
  try {
    const body = (await (await fetch("/api/clipboard")).json()) as { ok: boolean; clip: Copied | null };
    if (body.ok && body.clip) {
      // A different copy than this page's: it starts fresh (no nudge count).
      if (!copied || JSON.stringify(copied.node) !== JSON.stringify(body.clip.node) || copied.specId !== body.clip.specId) copied = { ...body.clip, pastes: 0 };
    }
  } catch {
    // no server answer: whatever this page copied
  }
  return copied;
}

const q = (value: string) => CSS.escape(value);

function frameOf(specId: string) {
  return document.querySelector<HTMLElement>(`[data-frame-id="${q(specId)}"]`);
}

/** The box a node occupies in its frame, in the frame's own pixels (zoom-independent). */
function measure(specId: string, path: string): Sketch | null {
  const frame = frameOf(specId);
  if (!frame) return null;
  // The node's own element, else (a part that draws nothing itself, like a Root) the first
  // thing drawn inside it.
  const el =
    frame.querySelector<HTMLElement>(`[data-spec-path="${q(`${specId}|${path}`)}"]`) ??
    frame.querySelector<HTMLElement>(`[data-spec-path^="${q(`${specId}|${path}.`)}"]`);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  const { x, y, scale } = localPoint(frame, rect.left, rect.top);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(rect.width / scale), height: Math.round(rect.height / scale) };
}

/**
 * A part of a compound component (a Thumbnail's Image, a Select's Trigger) can't stand on its
 * own: pasted alone it throws. A copy therefore starts from the whole component the part
 * belongs to. (Never the screen's own root.)
 */
function wholeComponent(root: SpecNode, path: NodePath): NodePath {
  let at = path;
  while (at.length > 1) {
    const node = getNode(root, at);
    const parent = getNode(root, at.slice(0, -1));
    const family = node && getFamilyOf(node.component);
    if (!family || !parent || getFamilyOf(parent.component) !== family) break;
    at = at.slice(0, -1);
  }
  return at;
}

/** Copies the selected component from frame `specId`. */
export function copyNode(specId: string, pathText: string): boolean {
  const spec = getSpecs().find((s) => s.id === specId);
  const picked = spec ? getNode(spec.root, parsePath(pathText)) : undefined;
  if (!spec || !picked) {
    copied = null;
    notify("Nothing to copy: that component is gone.");
    return false;
  }
  const at = wholeComponent(spec.root, parsePath(pathText));
  const node = getNode(spec.root, at)!;
  // Where it sits. A node with a placement already has one; otherwise it's measured, and when
  // nothing of it is drawn it still copies, to a default spot.
  const key = pathKey(at);
  const box = node.sketch ? { ...node.sketch } : measure(specId, key) ?? { x: 24, y: 24 };
  if (node.sketch && (node.sketch.width === undefined || node.sketch.height === undefined)) {
    const m = measure(specId, key);
    if (m) Object.assign(box, { width: node.sketch.width ?? m.width, height: node.sketch.height ?? m.height });
  }
  const { sketch: _placement, ...bare } = JSON.parse(JSON.stringify(node)) as SpecNode;
  copied = { node: bare, name: node.component.replace(/^icon:/, ""), box, specId, pastes: 0 };
  saveClip(copied);
  notify(at.length < parsePath(pathText).length ? `Copied the whole ${copied.name}` : `Copied ${copied.name}`);
  return true;
}

/** The sketch frame a paste goes into: the selected one, else the only one there is. */
function targetFrame(selectedSpecId: string | null): string | null {
  const sketches = getSpecs().filter((s) => s.sketch);
  const selected = sketches.find((s) => s.id === selectedSpecId);
  if (selected) return selected.id;
  return sketches.length === 1 ? sketches[0].id : null;
}

/** Pastes the copy into the target sketch frame at its original position. Returns where it landed. */
export async function pasteNode(selectedSpecId: string | null): Promise<{ specId: string; path: string } | null> {
  await loadClip();
  if (!copied) {
    notify("Nothing copied yet. Select a component and press Cmd/Ctrl+C.");
    return null;
  }
  const specId = targetFrame(selectedSpecId);
  const spec = getSpecs().find((s) => s.id === specId);
  if (!specId || !spec) {
    notify("Select a sketch screen to paste into (click its empty area).");
    return null;
  }
  // Pasting back into the frame it came from would hide the copy under the original.
  const nudge = specId === copied.specId ? 16 * ++copied.pastes : 0;
  const clone = JSON.parse(JSON.stringify(copied.node)) as SpecNode;
  const { root, path } = addSketchNode(spec.root, clone, { ...copied.box, x: copied.box.x + nudge, y: copied.box.y + nudge });
  commitRoot(specId, root);
  notify(`Pasted ${copied.name}`);
  return { specId, path: pathKey(path) };
}
