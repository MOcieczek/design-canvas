import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { getStoredToken, storeToken, validateToken } from "../workspace/github";
import { Badge, Button, Heading, Scroll, Stack, Text, Textarea, TextField } from "../ui";
import { importRepo, getWorkspaceStatus, type WorkspaceStatus } from "../workspace/api";

type TokenState =
  | { kind: "unset" }
  | { kind: "validating" }
  | { kind: "connected"; login: string }
  | { kind: "skipped" }
  | { kind: "error"; message: string };

/** A step's state, as a design-system Badge: done / current / waiting. */
function StepBadge({ done, active }: { done: boolean; active: boolean }) {
  return (
    <Badge variant="tag" color={done ? "green" : active ? "blue" : "gray"}>
      {done ? "Done" : active ? "Now" : "Next"}
    </Badge>
  );
}

function StepCard({ children }: { children: ReactNode }) {
  return (
    <Stack gap="6" className="rounded-(--radius-panel) border border-(--color-divider) p-4">
      {children}
    </Stack>
  );
}

function StepTitle({ done, active, children }: { done: boolean; active: boolean; children: ReactNode }) {
  return (
    <Stack direction="row" align="center" gap="4">
      <StepBadge done={done} active={active} />
      <Text size="sm" weight="semibold">
        {children}
      </Text>
    </Stack>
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
  const [configError, setConfigError] = useState<string | null>(null);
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
        setConfigError(result.error);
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
    <div className="h-full w-full pt-16 pb-2 px-2">
      <div className="h-full rounded-t-(--radius-panel) bg-(--color-surface) overflow-hidden">
      <Scroll className="px-6 py-12">
        {/* A single 672px column; sections sit far apart, a heading close to its content. */}
        <Stack gap="8" style={{ width: "100%", maxWidth: 672, margin: "0 auto", gap: "var(--sk-space-10, 40px)" }}>
          <Stack gap="2">
            <Heading level={1} size={3}>
              Import a design system
            </Heading>
            <Text size="sm" variant="muted">
              Add a repo from GitHub, or a local folder anywhere on this computer — Design Canvas never owns or copies a
              local folder, it's read in place. Then hand it to Claude Code to make it renderable.
            </Text>
          </Stack>

          {configError && (
            <StepCard>
              <Text size="xs" variant="danger">
                workspace.json: {configError}
              </Text>
            </StepCard>
          )}

          {/* Step 1: GitHub token */}
          <StepCard>
            <StepTitle done={tokenDone} active={!tokenDone}>
              GitHub connected
            </StepTitle>
            {tokenState.kind === "connected" && (
              <Text size="xs" variant="muted">
                Token stored for this session{tokenState.login ? ` — connected as ${tokenState.login}` : ""}.
              </Text>
            )}
            {tokenState.kind === "skipped" && (
              <Text size="xs" variant="muted">
                Skipped — only public repos will clone.
              </Text>
            )}
            {(tokenState.kind === "unset" || tokenState.kind === "validating" || tokenState.kind === "error") && (
              <Stack gap="4">
                <Text size="xs" variant="muted">
                  A personal access token, needed to clone private repos. Public repos don't need one.
                </Text>
                <Stack direction="row" gap="4">
                  <TextField
                    type="password"
                    value={tokenInput}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setTokenInput(e.target.value)}
                    placeholder="ghp_..."
                    aria-label="GitHub personal access token"
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <Button onClick={handleConnectToken} disabled={!tokenInput.trim() || tokenState.kind === "validating"} style={{ flexShrink: 0 }}>
                    {tokenState.kind === "validating" ? "Checking…" : "Connect"}
                  </Button>
                </Stack>
                {tokenState.kind === "error" && (
                  <Text size="xs" variant="danger">
                    {tokenState.message}
                  </Text>
                )}
                <Button variant="ghost" size="sm" onClick={() => setTokenState({ kind: "skipped" })} style={{ alignSelf: "flex-start" }}>
                  Skip — I only need public repos
                </Button>
              </Stack>
            )}
          </StepCard>

          {/* Step 2: repo URL */}
          {showRepoStep && (
            <StepCard>
              <StepTitle done={clonedDone} active={!clonedDone}>
                Source added
              </StepTitle>
              <Stack gap="4">
                <Stack direction="row" gap="4">
                  <TextField
                    type="text"
                    value={repoUrl}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setRepoUrl(e.target.value)}
                    placeholder="https://github.com/owner/repo or /path/to/local/folder"
                    aria-label="Repository URL or local folder"
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <Button onClick={handleImport} disabled={!repoUrl.trim() || importing} style={{ flexShrink: 0 }}>
                    {importing ? "Adding…" : "Add"}
                  </Button>
                </Stack>
                {importError && (
                  <Text size="xs" variant="danger">
                    {importError}
                  </Text>
                )}
                {status?.path && (
                  <Text size="xs" variant="subtle">
                    {status.url ? `${status.url} → ${status.path}` : `${status.path} (read in place)`}
                  </Text>
                )}
              </Stack>
            </StepCard>
          )}

          {/* Step 3: hand off to Claude Code */}
          {showWaitStep && (
            <StepCard>
              <StepTitle done={configuredDone} active={clonedDone && !configuredDone}>
                Claude Code set it up
              </StepTitle>
              <Stack gap="4">
                {!configuredDone && instructions && (
                  <>
                    <Text size="xs" variant="muted">
                      Paste this into a Claude Code session in this workspace:
                    </Text>
                    <Textarea readOnly value={instructions} aria-label="Instructions for Claude Code" rows={10} style={{ width: "100%", boxSizing: "border-box" }} />
                    <Stack direction="row" align="center" justify="between" gap="4">
                      <Text size="xs" variant="subtle">
                        Watching for {status?.renderConfig} — this updates automatically once it appears.
                      </Text>
                      <Button variant="secondary" size="sm" onClick={handleCopy} style={{ flexShrink: 0 }}>
                        {copied ? "Copied" : "Copy"}
                      </Button>
                    </Stack>
                  </>
                )}
                {configuredDone && status?.setup.status !== "ready" && status?.setup.status !== "error" && (
                  <Text size="xs" variant="muted">
                    {status?.setup.status === "installing" && "Installing dependencies…"}
                    {status?.setup.status === "building" && "Building…"}
                    {status?.setup.status === "idle" && "Render config found, starting setup…"}
                    {typeof status?.componentCount === "number" && ` (${status.componentCount} components found)`}
                  </Text>
                )}
                {status?.setup.status === "error" && (
                  <Text size="xs" variant="danger">
                    {status.setup.message}
                  </Text>
                )}
              </Stack>
            </StepCard>
          )}

          {/* Step 4: ready */}
          <StepTitle done={readyDone} active={configuredDone && !readyDone}>
            Ready
          </StepTitle>
        </Stack>
      </Scroll>
      </div>
    </div>
  );
}
