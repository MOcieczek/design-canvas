export type AppLinkReport = {
  configured: boolean;
  ok: boolean;
  package?: string;
  expected?: string;
  declared?: string | null;
  canvasReads?: string | null;
  appResolves?: string | null;
  version?: { commit: string; dirty: boolean } | null;
  problems: string[];
};

export type WorkspaceStatus = {
  ok: true;
  /** workspace.json exists but is invalid — what's wrong with it. */
  error: string | null;
  designSystem: {
    name: string;
    path: string;
    url: string | null;
    /** render-config path as written in workspace.json. */
    renderConfig: string;
    package: string;
    /** The configured folder exists on disk. */
    cloned: boolean;
    configured: boolean;
    /** null for an entryPoint-based config — the real count is only known
     * once the browser evaluates the module (see registry.ts). */
    componentCount: number | null;
    instructions: string | null;
    setup:
      | { status: "idle" }
      | { status: "installing" }
      | { status: "building" }
      | { status: "ready" }
      | { status: "error"; message: string };
    appLink: AppLinkReport | null;
  } | null;
};

export type ImportResult =
  | {
      ok: true;
      name: string;
      alreadyCloned: boolean;
      alreadyConfigured: boolean;
      instructions: string;
    }
  | { ok: false; error: string };

/** `source` is either a GitHub URL/`owner/repo`, or an absolute (or `~/...`)
 * local folder path — the server tells them apart and skips cloning
 * entirely for a local path, reading it in place instead. */
export async function importRepo(source: string, token?: string): Promise<ImportResult> {
  const res = await fetch("/api/workspace/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repoUrl: source, token: token || undefined }),
  });
  return res.json();
}

export async function getWorkspaceStatus(): Promise<WorkspaceStatus> {
  const res = await fetch("/api/workspace/status");
  return res.json();
}
