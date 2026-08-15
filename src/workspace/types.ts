/**
 * The render-config is the contract between this web app and Claude Code.
 * The web app only ever reads this file — it never inspects a design
 * system's source to infer structure. Claude Code (a human running it, per
 * the handoff instructions) writes it after analyzing the source.
 *
 * All component/alias/theme paths are relative to the design system's root
 * — either `./repos/<slug>/` for a GitHub import, or `repo.localPath`
 * verbatim for a local-folder import. The web app never owns or copies a
 * local folder; it's read in place, wherever it actually lives on disk.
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
  repo: {
    slug: string;
    /** GitHub origin — required unless `localPath` is set. Kept even for a
     * local import if the folder originated from a repo, purely as
     * provenance/display; path resolution never depends on it once
     * `localPath` is present. */
    url?: string;
    /** Absolute path to a design-system folder living anywhere on disk —
     * not cloned, not copied, not owned by this app. When set, this is the
     * root every other path in this config (aliases, theme.cssEntry,
     * components[].file) resolves against, instead of `./repos/<slug>/`. */
    localPath?: string;
  };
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
   * For compound component families (e.g. Base UI's Accordion.Root/Item/
   * Header/Trigger/Panel) where a single part throws or renders nothing when
   * shown standalone — it needs its ancestor parts. A composition is a demo
   * tree of real `components[].name` values showing how the family actually
   * nests, with literal `text` for parts that render user-facing content.
   * Any part named anywhere in the tree shows the whole tree when selected.
   */
  compositions?: RenderConfigComposition[];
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

/** ./workspace.json — which design system is currently active per role.
 * Exactly one of repoUrl/localPath is set — this is the pre-render-config
 * bootstrap record (written the moment a source is added, before Claude
 * Code has analyzed it), mirrored into the render-config's own `repo` field
 * once that's written. */
export type WorkspaceState = {
  designSystem?: {
    slug: string;
    repoUrl?: string;
    localPath?: string;
  };
  /**
   * The PR-export target — a real, separate local clone of the consuming
   * app, not owned or cloned by this tool (same "read in place" contract as
   * a local-folder design system). Open PR (vite-plugins/exportApi.ts)
   * refuses to run without this set; there's no bundled fallback app.
   */
  app?: {
    localPath: string;
  };
};
