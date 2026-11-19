/**
 * The render-config is the contract between this web app and Claude Code.
 * The web app only ever reads this file — it never inspects a design
 * system's source to infer structure. Claude Code (a human running it, per
 * the handoff instructions) writes it after analyzing the source.
 *
 * It says HOW to read a design system, never WHERE it lives: no paths to the
 * design system itself, no repo/slug block. Every path inside is relative to
 * the design system's folder, which workspace.json (see WorkspaceConfig)
 * declares in exactly one place.
 */
export type RenderConfigComponent = {
  /** Display name in the Design System tab and in specs (e.g. "AccordionRoot"). */
  name: string;
  /** Path to the real file, relative to the clone root. Never copied. */
  file: string;
  /** Named export to use, or "default" for a default export. */
  export: string;
  /**
   * Optional — for libraries that export compound components as a namespace
   * object rather than flat named exports (e.g. Base UI's
   * `export * as Accordion from './index.parts'`, used as `Accordion.Root`,
   * `Accordion.Trigger`, ...). When set, `export` names the namespace import
   * and `member` is the property read off it — still just referencing the
   * real export, never renaming or restructuring it.
   */
  member?: string;
};

export type RenderConfig = {
  $schema?: "design-canvas/render-config@1";
  role: "design-system";
  /** Run once after the config is detected, before rendering. Optional. */
  install?: {
    /** Relative to clone root. */
    cwd?: string;
    command: string;
  };
  build?: {
    cwd?: string;
    command: string;
  };
  /**
   * Import specifiers used INSIDE the component files (e.g. "@/lib/utils")
   * mapped to their real target, relative to clone root. Resolved via Vite
   * resolve.alias — the component files themselves are never edited.
   */
  aliases?: Record<string, string>;
  /** A real CSS file from the clone (theme tokens etc.), imported as-is. */
  theme?: {
    cssEntry: string;
    /** More real stylesheets to import after `cssEntry`, in order (e.g. a
     * separate component-rules sheet that assumes the tokens exist). */
    stylesheets?: string[];
  };
  /**
   * Preferred over `components`. Path (relative to the design system's
   * root) to its real package entry point — what `package.json`'s
   * `main`/`exports["."]` conceptually resolves to (the actual TS/JS
   * source, not a built dist output). When set, the showcase component list
   * is DERIVED from this file's real exports at render time (see
   * registry.ts's classification), not hand-maintained — a newly-exported
   * component appears with no render-config edit.
   *
   * Not every design system has one: shadcn/ui-style repos with no barrel
   * file (each component is its own standalone file meant to be imported
   * directly) have nothing to point this at. For those, use `components`
   * instead — it remains fully supported as a fallback, not deprecated.
   */
  entryPoint?: string;
  /**
   * Fallback for design systems with no real entry point to derive from
   * (see `entryPoint`). Hand-maintained: a component added to the design
   * system won't appear here until this list is edited too. Prefer
   * `entryPoint` whenever the design system actually has one.
   */
  components?: RenderConfigComponent[];
  /**
   * Not used yet (v1 always falls back to no-props rendering). Reserved so a
   * variant source can be added later without changing this type's shape or
   * how registry.ts consumes it.
   */
  variants?: Record<string, { label: string; props: Record<string, unknown> }[]>;
  /**
   * Glob (relative to the design system's root) for the design system's OWN
   * example files — modules whose named exports are standalone components
   * demonstrating a component's variants, sizes and states (e.g.
   * "packages/ui/src/components/**\/*.examples.tsx"). The file's base name
   * before ".examples" names the component (Button.examples.tsx → Button).
   * The Design System tab renders these for the selected component; it's
   * preferred over `variants` because the design system's authors wrote them.
   */
  examples?: string;
  /**
   * Glob (relative to the design system root) of its component metadata
   * modules, e.g. "packages/ui/src/components/**\/*.meta.ts". Each exports a
   * `meta` object with the component's `name` and `props` (an array of allowed
   * values for an enumerated prop, or a short "boolean…"/"string…" description).
   * The inspector builds its option lists from these.
   */
  meta?: string;
  /**
   * The design system's icon library: the npm `package` (e.g. "iconoir-react"),
   * `resolveFrom` (a folder under the design system root whose node_modules
   * holds it), and optionally `names` mapping the canvas's neutral icon names
   * (chevron-down, settings, …) to that library's export names.
   */
  icons?: { package: string; resolveFrom?: string; names?: Record<string, string> };
  /**
   * For compound component families (e.g. Base UI's Accordion.Root/Item/
   * Header/Trigger/Panel) where a single part throws or renders nothing when
   * shown standalone — it needs its ancestor parts. A composition is a demo
   * tree of real `components[].name` values showing how the family actually
   * nests, with literal `text` for parts that render user-facing content.
   * Any part named anywhere in the tree shows the whole tree when selected.
   */
  compositions?: RenderConfigComposition[];
  /**
   * How the canvas's built-in showcase screens (Inbox, Log in — written in
   * generic roles like Button/Text/Stack) map onto THIS design system. Every
   * key is a role; omitted roles/props use the same name and value, which is
   * right for design systems that follow the common conventions. Add an entry
   * only where this design system differs (see src/showcase/).
   */
  showcase?: Record<string, ShowcaseRoleMapping>;
};

export type ShowcaseRoleMapping = {
  /** The design system's component for this role (a registry name). */
  component?: string;
  /** Props always added to it. */
  fixedProps?: Record<string, unknown>;
  /** Per canonical prop: rename it and/or translate its values. A value
   * mapped to null drops the prop. */
  props?: Record<string, { prop?: string; values?: Record<string, unknown> }>;
};

export type RenderConfigCompositionNode = {
  /** Must match a `components[].name`. */
  component: string;
  /** Literal demo text content, for parts like Trigger/Label/Panel. */
  text?: string;
  children?: RenderConfigCompositionNode[];
};

export type RenderConfigComposition = {
  /** Display label, e.g. "Accordion". */
  name: string;
  root: RenderConfigCompositionNode;
};

/**
 * ./workspace.json — the ONE place locations are declared. Written for the
 * current client; later this becomes a list of clients with one active, and
 * nothing that reads it changes (consumers get the resolved active entry from
 * vite-plugins/workspace/config.mjs, never the raw file).
 */
export type WorkspaceConfig = {
  /** The client this workspace is for. */
  name: string;
  designSystem: {
    /** Absolute folder it's read from, in place — never copied or owned. */
    path: string;
    /** Path to its render-config (HOW to read it), relative to the tool root. */
    renderConfig: string;
    /** The name an app imports it as (what exported code says `from "..."`). */
    package: string;
    /** Optional provenance only; never used to locate anything. */
    url?: string;
  };
  /** The Open PR target, and the app whose design-system link the tool checks. */
  app?: {
    /** Absolute folder of the app repo, read in place. */
    path: string;
    /** Where exports land inside the app. Default "src/screens". */
    screensDir?: string;
  };
};
