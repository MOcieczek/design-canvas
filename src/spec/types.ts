/** A prop whose value is itself an element (an icon slot like Chip's
 * `leadingIcon`, or a `render={<Button/>}` override): `{ "$node": <SpecNode> }`. */
export type SlotProp = { $node: SpecNode };

export function isSlotProp(value: unknown): value is SlotProp {
  return typeof value === "object" && value !== null && "$node" in value && Object.keys(value).length === 1;
}

export type SpecNode = {
  component: string;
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
  /** Canvas-owned showcase screen (not a file in ./specs): always shown, can't be deleted. */
  builtin?: boolean;
  root: SpecNode;
};
