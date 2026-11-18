// Hand-written, NOT generated — pairs with the auto-generated generated.js
// (classic foo.js + foo.d.ts pairing, matched by tsc on basename). This is
// the type boundary that stops tsc from following generated.js's real
// imports into a cloned repo's own source tree. See the comment above
// regenerate() in vite-plugins/workspace/generate.mjs for why.
export const components: Record<string, unknown>;
export const repoLabel: string;
export const packageName: string;
export const variantsSource: Record<string, { label: string; props: Record<string, unknown> }[]>;

export type CompositionNode = {
  component: string;
  text?: string;
  children?: CompositionNode[];
};
export type Composition = { name: string; root: CompositionNode };
export const compositionsSource: Composition[];

export type ThemeTokenGroup = "colors" | "typography" | "shadows" | "spacing" | "radii";
export type ThemeToken = {
  name: string;
  value: string;
  resolved: string;
  group: ThemeTokenGroup;
};
export const tokensSource: ThemeToken[];

/** The design system's own spacing tokens, resolved to px, ascending. */
export type SpacingToken = { name: string; px: number };
export const spacingSource: SpacingToken[];

export const showcaseSource: Record<
  string,
  {
    component?: string;
    fixedProps?: Record<string, unknown>;
    props?: Record<string, { prop?: string; values?: Record<string, unknown> }>;
  }
>;

/** The design system's example modules, keyed by path, each a lazy loader. */
export const examplesSource: Record<string, () => Promise<Record<string, unknown>>>;
