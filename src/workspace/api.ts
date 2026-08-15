export type WorkspaceStatus = {
  ok: true;
  designSystem: {
    slug: string;
    repoUrl: string | null;
    localPath: string | null;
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
  } | null;
};

export type ImportResult =
  | {
      ok: true;
      slug: string;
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
