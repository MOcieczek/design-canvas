import { useMemo, useSyncExternalStore } from "react";
import { getSpacingScale } from "../ds/registry";

/**
 * The design system's non-colour token scales a style can point at: radius, typography, spacing, shadow.
 * Their names come from the design system's token source (/api/tokens/scale); how a value looks is
 * read live from the page's CSS variables, so it is always what the design system renders.
 */
export type ScaleKind = "radius" | "typography" | "spacing" | "shadow";
export type ScaleToken = { cssVar: string; label: string; detail: string };

const store: Record<string, string[] | undefined> = {};
const listeners = new Set<() => void>();
const loading = new Set<string>();

function load(kind: Exclude<ScaleKind, "spacing">) {
  if (store[kind] || loading.has(kind)) return;
  loading.add(kind);
  fetch(`/api/tokens/scale?kind=${kind}`)
    .then((r) => r.json())
    .then((body: { ok: boolean; tokens: { cssVar: string }[] }) => {
      store[kind] = body.ok ? body.tokens.map((t) => t.cssVar) : [];
    })
    .catch(() => (store[kind] = []))
    .finally(() => listeners.forEach((l) => l()));
}

/** "--sk-radius-xl" → "radius-xl" */
const shortName = (cssVar: string) => cssVar.replace(/^--[a-z0-9]+-/, "");

/** A value as the page resolves it ("12px"; for a font, "500 14px/21px"). */
function liveValue(kind: ScaleKind, cssVar: string): string {
  if (kind === "shadow") return ""; // a list of offsets and colours: the preview shows it better
  const raw = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
  if (kind !== "typography") return raw;
  const [weight, size] = raw.split(/\s+/);
  return [weight, size].filter(Boolean).join(" ");
}

/** Every token of a scale (empty until it has loaded, or when the design system has none). */
export function useScale(kind: ScaleKind): ScaleToken[] {
  if (kind !== "spacing") load(kind);
  const names = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => (kind === "spacing" ? undefined : store[kind]),
  );
  // Memoized: a new array every render would make everything that depends on it re-run forever.
  return useMemo(() => {
    if (kind === "spacing") return getSpacingScale().map((t) => ({ cssVar: t.name, label: shortName(t.name), detail: `${t.px}px` }));
    return (names ?? []).map((cssVar) => ({ cssVar, label: shortName(cssVar), detail: liveValue(kind, cssVar) }));
  }, [kind, names]);
}
