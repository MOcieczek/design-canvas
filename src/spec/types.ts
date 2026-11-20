/** A prop whose value is itself an element (an icon slot like Chip's
 * `leadingIcon`, or a `render={<Button/>}` override): `{ "$node": <SpecNode> }`. */
export type SlotProp = { $node: SpecNode };

export function isSlotProp(value: unknown): value is SlotProp {
  return typeof value === "object" && value !== null && "$node" in value && Object.keys(value).length === 1;
}

/** Where a node sits on a sketch frame: a draft position (px from the frame's
 * top-left) and optional size. Draft metadata, not styling — composing the frame
 * replaces it with real layout. */
export type Sketch = { x: number; y: number; width?: number; height?: number };

export type SpecNode = {
  component: string;
  /** Present on the direct children of a sketch frame's root. */
  sketch?: Sketch;
  props?: Record<string, unknown>;
  /** Child nodes, or text; an array may mix both (an icon followed by a label). */
  children?: (SpecNode | string)[] | string;
};

export type Spec = {
  id: string;
  name: string;
  /** Initial frame size on the canvas (px). Omitted → the default frame size.
   * Only used until a frame has been placed/resized (that lives in the
   * browser's layout storage, not in the spec). */
  frame?: { width: number; height: number };
  /** A rough, free-form screen (components placed anywhere) waiting to be
   * composed into proper layout; it can't be exported as it is. */
  sketch?: boolean;
  /** Canvas-owned showcase screen (not a file in ./specs): always shown, can't be deleted. */
  builtin?: boolean;
  root: SpecNode;
};
