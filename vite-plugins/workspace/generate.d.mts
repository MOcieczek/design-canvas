export function loadWorkspace(root: string): {
  designSystem?: { slug: string; repoUrl?: string; localPath?: string };
  app?: { localPath: string };
};
export function renderConfigPath(root: string, slug: string): string;
export function loadRenderConfig(root: string, slug: string): any;
export function computeAliases(root: string): Record<string, string>;
export function regenerate(root: string): any;
export function activeThemeCssPath(root: string): string | null;
export function activeDesignSystemRoot(root: string): string | null;
export function designSystemRoot(root: string, slug: string, config: any): string;
