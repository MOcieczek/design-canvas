import type { ResolvedWorkspace } from "./config.mjs";

export function loadRenderConfig(config: ResolvedWorkspace): any;
export function computeAliases(toolRoot: string): Record<string, string>;
export function regenerate(toolRoot: string): any;
export function activeThemeCssPath(toolRoot: string): string | null;
export function activeDesignSystemRoot(toolRoot: string): string | null;
