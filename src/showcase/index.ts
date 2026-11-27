import { isSlotProp, type Spec, type SpecNode } from "../spec/types";
import { addSpecs, getSpecs } from "../spec/store";
import { currentName, resolveShowcase } from "./resolve";
import { SHOWCASE_SCREENS } from "./screens";

/** The example screens, resolved for the active design system. */
export function showcaseSpecs(): Spec[] {
  return resolveShowcase(SHOWCASE_SCREENS);
}

/**
 * Writes the example screens into ./specs as ordinary frames — editable,
 * deletable and exportable like any frame you compose. They're resolved
 * against the design system that's active NOW, so after switching design
 * system run this again to get them in its components.
 */
export function seedExamples(): Promise<void> {
  return addSpecs(showcaseSpecs());
}

/** The sequence of child component names an LCS aligns two sibling lists on —
 * a node has no stable id, so "same slot" is judged by component name. */
function names(children: (SpecNode | string)[]): string[] {
  return children.map((c) => (typeof c === "string" ? `"${c}` : c.component));
}

/** Longest common subsequence of two name sequences, as pairs of indices. */
function lcsPairs(a: string[], b: string[]): [number, number][] {
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Folds a freshly-resolved node into whatever is already on the canvas at
 * that slot: a changed prop or added child the design system now provides
 * flows in, but anything the existing tree set — a prop value, an edited
 * string of text, an extra node someone added — wins. Children are aligned
 * by component name (an LCS), not position, so an insertion earlier in the
 * list doesn't make every sibling after it look "changed". A slot whose
 * component type itself changed (the design system reshaped it) takes the
 * fresh node outright — there's no sensible way to carry old content into a
 * different component.
 */
function mergeNode(fresh: SpecNode, existing: SpecNode | undefined): SpecNode {
  if (!existing || existing.component !== fresh.component) return fresh;
  const merged: SpecNode = { component: existing.component };
  const props = { ...fresh.props, ...existing.props };
  if (Object.keys(props).length > 0) merged.props = props;

  const fc = fresh.children;
  const ec = existing.children;
  if (ec === undefined) merged.children = fc;
  else if (typeof fc === "string" || typeof ec === "string" || fc === undefined) merged.children = ec;
  else {
    const pairs = lcsPairs(names(fc), names(ec));
    const kids: (SpecNode | string)[] = [];
    let fi = 0, ei = 0, pi = 0;
    while (fi < fc.length || ei < ec.length) {
      const pair = pairs[pi];
      if (pair && pair[0] === fi && pair[1] === ei) {
        const f = fc[fi], e = ec[ei];
        kids.push(typeof f === "string" || typeof e === "string" ? e : mergeNode(f, e));
        fi++; ei++; pi++;
      } else if (!pair || fi < pair[0]) {
        kids.push(fc[fi]); // the design system added this one
        fi++;
      } else {
        kids.push(ec[ei]); // not in the fresh tree — kept rather than dropped
        ei++;
      }
    }
    merged.children = kids;
  }
  return merged;
}

/** A saved tree under the design system's current component names. The merge lines siblings up by
 * name, so a component left under an old name would be kept AND the renamed one added beside it. */
function renamed(node: SpecNode): SpecNode {
  const props = node.props
    ? Object.fromEntries(Object.entries(node.props).map(([key, value]) => [key, isSlotProp(value) ? { $node: renamed(value.$node) } : value]))
    : undefined;
  return {
    ...node,
    component: currentName(node.component),
    ...(props ? { props } : {}),
    ...(Array.isArray(node.children) ? { children: node.children.map((c) => (typeof c === "string" ? c : renamed(c))) } : {}),
  };
}

/**
 * Brings the showcase screens that are still on the canvas up to date with
 * the active design system: re-resolves each from screens.ts and folds in
 * whatever changed shape or got added, while keeping anything edited on top
 * (COMPOSITION above). A screen that was deleted stays deleted — this only
 * touches ids that already exist; "Add example screens" brings a missing one
 * back from scratch instead.
 */
export function syncExamples(): void {
  const current = getSpecs();
  const updated: Spec[] = [];
  for (const fresh of showcaseSpecs()) {
    const existing = current.find((s) => s.id === fresh.id);
    if (!existing) continue;
    const root = mergeNode(fresh.root, renamed(existing.root));
    if (JSON.stringify(root) !== JSON.stringify(existing.root)) updated.push({ ...existing, root });
  }
  if (updated.length > 0) void addSpecs(updated);
}
