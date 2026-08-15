import type { ComponentType } from "react";
import { components as rawComponents, repoLabel, variantsSource, compositionsSource, tokensSource } from "./generated";
import type { Composition, CompositionNode, ThemeToken, ThemeTokenGroup } from "./generated";

export type { Composition, CompositionNode, ThemeToken, ThemeTokenGroup };

export type ComponentVariant = {
  label: string;
  props: Record<string, unknown>;
};

// React's well-known internal symbols for wrapped component types. A plain
// function isn't the only valid JSX element type — React.forwardRef and
// React.memo both return an *object* (with one of these $$typeof markers),
// not a function. Checking only `typeof === "function"` silently rejects
// any component built with either — real libraries use forwardRef often
// (Base UI's compound components all do; shadcn's plain-function style
// happened not to exercise this).
const REACT_FORWARD_REF = Symbol.for("react.forward_ref");
const REACT_MEMO = Symbol.for("react.memo");

function isComponentType(value: unknown): value is ComponentType<any> {
  if (typeof value === "function") return true;
  if (value && typeof value === "object") {
    const marker = (value as { $$typeof?: symbol }).$$typeof;
    return marker === REACT_FORWARD_REF || marker === REACT_MEMO;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !isComponentType(value);
}

/**
 * generated.js's `components` is one of two raw shapes, depending on the
 * active render-config: an already-flat, pre-named map (the `components[]`
 * fallback path — every value already a real component) or the RAW
 * namespace object of a design system's entry point (the preferred
 * `entryPoint` path — everything it actually exports, unfiltered,
 * unclassified). This is the one place that turns either into what the
 * rest of the app renders from, using real, executed values — not
 * source-text guessing:
 *  - a real component value (isComponentType) → kept under its export name.
 *  - a plain object containing component values (e.g. `Field.Root`) →
 *    expanded to `${exportName}${MemberKey}` per component member, exactly
 *    reproducing the naming convention render-configs already hand-picked
 *    (`Field` + `Root` → "FieldRoot") — so nothing downstream (compositions,
 *    variants) has to change to match.
 *  - anything else (types are already absent at runtime, hooks named
 *    `use*`, plain constants/utilities) → excluded.
 * For the fallback path this is a no-op pass-through: every value is
 * already a flat, real component under its final name, so it just hits the
 * first branch unchanged.
 */
function buildFlatComponents(raw: Record<string, unknown>): Record<string, ComponentType<any>> {
  const flat: Record<string, ComponentType<any>> = {};
  for (const [exportName, value] of Object.entries(raw)) {
    if (/^use[A-Z]/.test(exportName)) continue; // hook safety net
    if (isComponentType(value)) {
      flat[exportName] = value;
      continue;
    }
    if (isPlainObject(value)) {
      for (const [memberKey, memberValue] of Object.entries(value)) {
        if (isComponentType(memberValue)) {
          flat[`${exportName}${memberKey}`] = memberValue;
        }
      }
    }
  }
  return flat;
}

const components = buildFlatComponents(rawComponents as Record<string, unknown>);

export function listComponentNames(): string[] {
  return Object.keys(components).sort((a, b) => a.localeCompare(b));
}

export function getComponent(name: string): ComponentType<any> | undefined {
  return components[name];
}

/**
 * No variant source exists yet (render-config has an optional `variants`
 * field, unused for now — see src/workspace/types.ts) so this always falls
 * back to []. Component names still render, just with no-props showcase.
 */
export function getVariants(name: string): ComponentVariant[] {
  return (variantsSource as Record<string, ComponentVariant[]>)[name] ?? [];
}

export function getRepoLabel(): string {
  return repoLabel;
}

function nodeContains(node: CompositionNode, name: string): boolean {
  if (node.component === name) return true;
  return node.children?.some((child) => nodeContains(child, name)) ?? false;
}

/**
 * A compound part (e.g. Base UI's AccordionTrigger) throws or renders
 * nothing shown alone — it needs its ancestor parts. If `name` belongs to
 * an authored composition, the whole family should be shown together
 * instead of just this one part.
 */
export function findComposition(name: string): Composition | undefined {
  return (compositionsSource as Composition[]).find((c) => nodeContains(c.root, name));
}

/** Reads straight from generated.js's tokensSource, which is re-parsed from
 * the design system's real CSS file on every regenerate() — never a
 * hardcoded copy. Optionally filtered to one group (colors/typography/…). */
export function getThemeTokens(group?: ThemeTokenGroup): ThemeToken[] {
  const all = tokensSource as ThemeToken[];
  return group ? all.filter((t) => t.group === group) : all;
}
