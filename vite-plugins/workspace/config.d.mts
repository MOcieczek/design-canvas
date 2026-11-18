export type ResolvedWorkspace = {
  name: string;
  toolRoot: string;
  file: string;
  designSystem: {
    /** Absolute folder the design system is read from, in place. */
    path: string;
    /** Absolute path to its render-config (HOW to read it). */
    renderConfig: string;
    /** renderConfig exactly as written in workspace.json. */
    renderConfigRel: string;
    /** Name an app imports it as. */
    package: string;
    url?: string;
  };
  app?: { path: string; screensDir: string };
};

export const WORKSPACE_FILE: string;
export function workspaceFilePath(toolRoot: string): string;
export function cloneDestination(toolRoot: string, slug: string): string;
export function defaultRenderConfigRel(slug: string): string;
export function slugify(input: string): string;
export function expandHome(p: string): string;
export function readPackageName(dir: string): string | null;
export function readWorkspace(toolRoot: string): { config: ResolvedWorkspace | null; error: string | null };
export function loadWorkspaceOrThrow(toolRoot: string): ResolvedWorkspace | null;
export function requireDesignSystemPath(config: ResolvedWorkspace): string;
export function requireApp(config: ResolvedWorkspace): { path: string; screensDir: string };
export function writeWorkspace(
  toolRoot: string,
  next: {
    name?: string;
    designSystem: { path: string; renderConfig: string; package: string; url?: string };
    app?: { path: string; screensDir?: string };
  },
): void;
