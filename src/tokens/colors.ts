import { useSyncExternalStore } from "react";

/**
 * The design system's colour tokens, as its own token source describes them:
 * the scale (gray-900, blue-500…) and the semantic layer (primary, fg-muted…)
 * whose aliases point into the scale. Read from /api/tokens/colors; changing a
 * semantic token's alias rewrites the design system's token file and rebuilds
 * its CSS.
 */

export type ScaleColor = { path: string; cssVar: string };
export type SemanticColor = { path: string; cssVar: string; alias: Partial<Record<"light" | "dark", string>> };

type State = { ready: boolean; editable: boolean; primitives: ScaleColor[]; semantic: SemanticColor[]; busy: string | null; error: string | null };

let state: State = { ready: false, editable: false, primitives: [], semantic: [], busy: null, error: null };
const listeners = new Set<() => void>();
const publish = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

let loading: Promise<void> | null = null;
export function loadColorTokens(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = fetch("/api/tokens/colors")
    .then((r) => r.json())
    .then((body) => publish({ ready: true, editable: !!body.editable, primitives: body.primitives ?? [], semantic: body.semantic ?? [] }))
    .catch(() => publish({ ready: true }));
  return loading;
}

export function useColorTokens(): State {
  if (!state.ready && !loading) void loadColorTokens();
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

/** Which of the design system's colour modes the page is showing. */
export function currentTheme(): "light" | "dark" {
  const set = document.documentElement.getAttribute("data-theme");
  if (set === "light" || set === "dark") return set;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** "--sk-color-fg-muted" → "fg-muted"; "--sk-palette-danger" → "palette-danger" */
export const shortName = (cssVar: string) => cssVar.replace(/^--[a-z0-9]+-(?:color-)?/, "");

/** "{color.gray.900}" → "gray.900" (an alias to something that isn't a plain scale entry stays as written). */
export const aliasLabel = (alias: string | undefined) => (alias ? alias.replace(/^\{(?:color\.)?|\}$/g, "") : "custom");

export const asVar = (cssVar: string) => `var(${cssVar})`;

/** Points a semantic colour at another scale colour, then waits for the design system's CSS to rebuild. */
export async function setSemanticColor(token: string, to: string): Promise<boolean> {
  publish({ busy: token, error: null });
  try {
    const res = await fetch("/api/tokens/set", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, to, theme: currentTheme() }),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(body.error ?? "Couldn't change the token");
    await loadColorTokens(true);
    publish({ busy: null });
    return true;
  } catch (err) {
    publish({ busy: null, error: err instanceof Error ? err.message : String(err) });
    return false;
  }
}
