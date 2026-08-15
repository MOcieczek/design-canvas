import { useEffect, useRef, useState } from "react";
import { getStoredToken, storeToken, validateToken } from "../workspace/github";
import { importRepo, getWorkspaceStatus, type WorkspaceStatus } from "../workspace/api";

type TokenState =
  | { kind: "unset" }
  | { kind: "validating" }
  | { kind: "connected"; login: string }
  | { kind: "skipped" }
  | { kind: "error"; message: string };

function StepBadge({ done, active }: { done: boolean; active: boolean }) {
  return (
    <span
      className={[
        "flex items-center justify-center size-5 rounded-full text-[11px] font-semibold shrink-0",
        done
          ? "bg-(--color-success) text-white"
          : active
            ? "bg-(--color-accent-cyan) text-white"
            : "bg-(--color-ink-200) text-(--color-ink-500)",
      ].join(" ")}
    >
      {done ? "✓" : ""}
    </span>
  );
}

export function GuidedSetup({ onReady }: { onReady: () => void }) {
  const [tokenInput, setTokenInput] = useState("");
  const [tokenState, setTokenState] = useState<TokenState>(() =>
    getStoredToken() ? { kind: "connected", login: "" } : { kind: "unset" },
  );

  const [repoUrl, setRepoUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [status, setStatus] = useState<WorkspaceStatus["designSystem"] | null>(null);
  const pollRef = useRef<number | null>(null);

  // Resume progress on mount/reload — the server is the source of truth,
  // not anything we track locally.
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      const result = await getWorkspaceStatus();
      if (cancelled) return;
      if (result.ok) {
        setStatus(result.designSystem);
        if (result.designSystem?.instructions) setInstructions(result.designSystem.instructions);
        if (result.designSystem?.configured && result.designSystem?.setup.status === "ready") {
          onReady();
          return;
        }
      }
      pollRef.current = window.setTimeout(poll, 1500);
    }
    poll();
    return () => {
      cancelled = true;
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnectToken() {
    setTokenState({ kind: "validating" });
    const result = await validateToken(tokenInput.trim());
    if (result.ok) {
      storeToken(tokenInput.trim());
      setTokenState({ kind: "connected", login: result.login });
    } else {
      setTokenState({ kind: "error", message: result.error });
    }
  }

  async function handleImport() {
    setImporting(true);
    setImportError(null);
    const token = tokenState.kind === "connected" ? getStoredToken() : undefined;
    const result = await importRepo(repoUrl, token);
    setImporting(false);
    if (result.ok) {
      setInstructions(result.instructions);
    } else {
      setImportError(result.error);
    }
  }

  async function handleCopy() {
    if (!instructions) return;
    try {
      await navigator.clipboard.writeText(instructions);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked — the text is still selectable below.
    }
  }

  const tokenDone = tokenState.kind === "connected" || tokenState.kind === "skipped";
  const clonedDone = Boolean(status?.cloned);
  const configuredDone = Boolean(status?.configured);
  const readyDone = status?.setup.status === "ready";
  // Step visibility follows SERVER status, not local session state — the
  // clone/setup may have happened before this page ever loaded (a previous
  // session, or a reload mid-flow), so gating on "did I complete step N in
  // THIS render" would hide steps that are already done on the server.
  const showRepoStep = tokenDone || status !== null;
  const showWaitStep = showRepoStep && (instructions !== null || status !== null);

  return (
    <div className="h-full w-full canvas-texture overflow-y-auto">
      <div className="max-w-xl mx-auto px-6 py-12 flex flex-col gap-6">
        <div>
          <h1 className="text-[17px] font-semibold text-(--color-ink-900)">Import a design system</h1>
          <p className="text-[13px] text-(--color-ink-600) mt-1">
            Add a repo from GitHub, or a local folder anywhere on this computer — Design Canvas never
            owns or copies a local folder, it's read in place. Then hand it to Claude Code to make it
            renderable.
          </p>
        </div>

        {/* Step 1: GitHub token */}
        <div className="bg-(--color-surface) rounded-(--radius-panel) shadow-(--shadow-panel) p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <StepBadge done={tokenDone} active={!tokenDone} />
            <span className="text-[13px] font-semibold text-(--color-ink-900)">GitHub connected</span>
          </div>

          {tokenState.kind === "connected" && (
            <p className="text-[12px] text-(--color-ink-600) pl-7">
              Token stored for this session{tokenState.login ? ` — connected as ${tokenState.login}` : ""}.
            </p>
          )}
          {tokenState.kind === "skipped" && (
            <p className="text-[12px] text-(--color-ink-600) pl-7">
              Skipped — only public repos will clone.
            </p>
          )}
          {(tokenState.kind === "unset" ||
            tokenState.kind === "validating" ||
            tokenState.kind === "error") && (
            <div className="pl-7 flex flex-col gap-2">
              <p className="text-[12px] text-(--color-ink-500)">
                A personal access token, needed to clone private repos. Public repos don't need one.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="ghp_..."
                  className="flex-1 min-w-0 text-[13px] px-2.5 py-1.5 rounded-(--radius-btn) bg-(--color-ink-100) outline-none focus:ring-2 focus:ring-(--color-accent-cyan)"
                />
                <button
                  onClick={handleConnectToken}
                  disabled={!tokenInput.trim() || tokenState.kind === "validating"}
                  className="text-[13px] font-semibold text-white bg-(--color-ink-900) px-3 py-1.5 rounded-(--radius-btn) disabled:opacity-50 shrink-0"
                >
                  {tokenState.kind === "validating" ? "Checking…" : "Connect"}
                </button>
              </div>
              {tokenState.kind === "error" && (
                <p className="text-[12px] text-red-500">{tokenState.message}</p>
              )}
              <button
                onClick={() => setTokenState({ kind: "skipped" })}
                className="text-[12px] text-(--color-ink-500) underline self-start"
              >
                Skip — I only need public repos
              </button>
            </div>
          )}
        </div>

        {/* Step 2: repo URL */}
        {showRepoStep && (
          <div className="bg-(--color-surface) rounded-(--radius-panel) shadow-(--shadow-panel) p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <StepBadge done={clonedDone} active={!clonedDone} />
              <span className="text-[13px] font-semibold text-(--color-ink-900)">Source added</span>
            </div>
            <div className="pl-7 flex flex-col gap-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo or /path/to/local/folder"
                  className="flex-1 min-w-0 text-[13px] px-2.5 py-1.5 rounded-(--radius-btn) bg-(--color-ink-100) outline-none focus:ring-2 focus:ring-(--color-accent-cyan)"
                />
                <button
                  onClick={handleImport}
                  disabled={!repoUrl.trim() || importing}
                  className="text-[13px] font-semibold text-white bg-(--color-ink-900) px-3 py-1.5 rounded-(--radius-btn) disabled:opacity-50 shrink-0"
                >
                  {importing ? "Adding…" : "Add"}
                </button>
              </div>
              {importError && <p className="text-[12px] text-red-500">{importError}</p>}
              {status?.slug && (
                <p className="text-[11px] text-(--color-ink-400) font-mono">
                  {status.localPath ? `${status.localPath} (read in place)` : `${status.repoUrl} → ./repos/${status.slug}`}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Step 3: hand off to Claude Code */}
        {showWaitStep && (
          <div className="bg-(--color-surface) rounded-(--radius-panel) shadow-(--shadow-panel) p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <StepBadge done={configuredDone} active={clonedDone && !configuredDone} />
              <span className="text-[13px] font-semibold text-(--color-ink-900)">
                Claude Code set it up
              </span>
            </div>
            <div className="pl-7 flex flex-col gap-2">
              {!configuredDone && instructions && (
                <>
                  <p className="text-[12px] text-(--color-ink-500)">
                    Paste this into a Claude Code session in this workspace:
                  </p>
                  <div className="relative">
                    <pre className="text-[11px] leading-snug bg-(--color-ink-900) text-(--color-ink-100) rounded-(--radius-row) p-3 whitespace-pre-wrap max-h-64 overflow-y-auto">
                      {instructions}
                    </pre>
                    <button
                      onClick={handleCopy}
                      className="absolute top-2 right-2 text-[11px] font-medium text-white bg-white/10 hover:bg-white/20 px-2 py-1 rounded-(--radius-swatch)"
                    >
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="text-[11px] text-(--color-ink-400)">
                    Watching for render-configs/{status?.slug}.json — this updates automatically once it
                    appears.
                  </p>
                </>
              )}
              {configuredDone && status?.setup.status !== "ready" && status?.setup.status !== "error" && (
                <p className="text-[12px] text-(--color-ink-600)">
                  {status?.setup.status === "installing" && "Installing dependencies…"}
                  {status?.setup.status === "building" && "Building…"}
                  {status?.setup.status === "idle" && "Render config found, starting setup…"}
                  {typeof status?.componentCount === "number" && ` (${status.componentCount} components found)`}
                </p>
              )}
              {status?.setup.status === "error" && (
                <p className="text-[12px] text-red-500">{status.setup.message}</p>
              )}
            </div>
          </div>
        )}

        {/* Step 4: ready */}
        <div className="flex items-center gap-2 pl-1">
          <StepBadge done={readyDone} active={configuredDone && !readyDone} />
          <span className="text-[13px] font-semibold text-(--color-ink-900)">Ready</span>
        </div>
      </div>
    </div>
  );
}
