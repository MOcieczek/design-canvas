/**
 * The canvas's showcase screens are written in generic ROLES (Button, Text,
 * Stack, …), not in any one design system's component names. resolve.ts turns
 * a role tree into an ordinary Spec for whichever design system is active.
 */
export type RoleNode = {
  role: string;
  /** A prop value may be `{ $node: RoleNode }` — an element slot (icon, render override). */
  props?: Record<string, unknown>;
  children?: (RoleNode | string)[] | string;
};

export type ShowcaseScreen = {
  id: string;
  name: string;
  frame: { width: number; height: number };
  root: RoleNode;
};
