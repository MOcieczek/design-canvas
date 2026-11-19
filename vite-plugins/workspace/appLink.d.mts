import type { ResolvedWorkspace } from "./config.mjs";

export type AppLinkReport = {
  configured: boolean;
  ok: boolean;
  package?: string;
  expected?: string;
  declared?: string | null;
  /** Real folder the canvas reads the design system from. */
  canvasReads?: string | null;
  /** Real folder the app resolves the design system from. */
  appResolves?: string | null;
  version?: { commit: string; dirty: boolean } | null;
  problems: string[];
};

export function expectedDependencySpec(config: ResolvedWorkspace): string;
export function describeAppLink(config: ResolvedWorkspace): Promise<AppLinkReport>;
export function linkApp(config: ResolvedWorkspace): Promise<AppLinkReport>;
