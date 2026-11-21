import type { ComponentType } from "react";
import { components as rawComponents, iconsSource, iconsPackage, iconNameMap, metaSource, repoLabel, packageName, variantsSource, compositionsSource, tokensSource, spacingSource, showcaseSource, examplesSource } from "./generated";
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
const attachedParts = new Set<string>();

function buildFlatComponents(raw: Record<string, unknown>): {
  flat: Record<string, ComponentType<any>>;
  families: Record<string, string[]>;
} {
  const flat: Record<string, ComponentType<any>> = {};
  const families: Record<string, string[]> = {};
  for (const [exportName, value] of Object.entries(raw)) {
    // React components are PascalCase. Anything else exported next to them —
    // hooks (`useX`), factories (`createToastManager`), utilities — is not a
    // component, even though it's a function.
    if (!/^[A-Z]/.test(exportName)) continue;
    if (isComponentType(value)) {
      flat[exportName] = value;
      // A component with sub-components attached as statics
      // (Object.assign(Dropzone, { FileItem })) exposes each as
      // `${exportName}${Member}` — a part of this component, not a nav entry.
      for (const [memberKey, memberValue] of Object.entries(value as unknown as Record<string, unknown>)) {
        if (/^[A-Z]/.test(memberKey) && isComponentType(memberValue)) {
          flat[`${exportName}${memberKey}`] = memberValue;
          attachedParts.add(`${exportName}${memberKey}`);
        }
      }
      continue;
    }
    if (isPlainObject(value)) {
      const parts: string[] = [];
      for (const [memberKey, memberValue] of Object.entries(value)) {
        if (isComponentType(memberValue)) {
          flat[`${exportName}${memberKey}`] = memberValue;
          parts.push(`${exportName}${memberKey}`);
        }
      }
      // A compound export (Toast.Root, Toast.Title, …) is one family: the
      // navigation shows it once, not once per part.
      if (parts.length >= 2) families[exportName] = parts;
    }
  }
  return { flat, families };
}

const { flat: components, families } = buildFlatComponents(rawComponents as Record<string, unknown>);
const familyOfPart = new Map<string, string>(
  Object.entries(families).flatMap(([family, parts]) => parts.map((part) => [part, family] as const)),
);

/** Anything the design system exports by name, components or not (a hook or factory such as
 * `createToastManager`), or undefined. */
export function getDsExport<T = unknown>(name: string): T | undefined {
  return (rawComponents as Record<string, unknown>)[name] as T | undefined;
}

/** Every renderable component, parts of compound families included (FieldRoot,
 * FieldLabel…) — what a spec may name. */
export function listComponentNames(): string[] {
  return Object.keys(components).sort((a, b) => a.localeCompare(b));
}

/** Every nav-level entry before "Group" folding: standalone components by name,
 * and each compound family once under its export name ("Field", "Toast"). */
const baseNavItems = [
  ...Object.keys(components).filter((name) => !familyOfPart.has(name) && !attachedParts.has(name)),
  ...Object.keys(families),
];

/**
 * A "<X>Group" entry whose "<X>" also exists (CheckboxGroup → Checkbox,
 * RadioGroup → Radio, ToggleGroup → Toggle) is the same component in its
 * multi-item form, so it lives under its mother component instead of getting
 * a navigation entry of its own. A group with no such base stays standalone.
 */
const companionsOf: Record<string, string[]> = {};
const foldedIntoBase = new Set<string>();
for (const name of baseNavItems) {
  const base = /^(.+)Group$/.exec(name)?.[1];
  if (base && baseNavItems.includes(base)) {
    (companionsOf[base] ??= []).push(name);
    foldedIntoBase.add(name);
  }
}

/** What the Design System navigation lists: one entry per component or
 * compound family, with "<X>Group" variants folded into "<X>". */
export function listNavItems(): string[] {
  return baseNavItems.filter((name) => !foldedIntoBase.has(name)).sort((a, b) => a.localeCompare(b));
}

/** The "<X>Group" components shown together with `name` (["CheckboxGroup"] for
 * "Checkbox"); [] when there are none. */
export function getNavCompanions(name: string): string[] {
  return companionsOf[name] ?? [];
}

let reverseNames: Map<unknown, string> | null = null;

/** The spec name of a component (or icon) value — what an element's `type` is —
 * or undefined if it isn't one of the design system's. */
export function nameOfComponent(type: unknown): string | undefined {
  if (!reverseNames) {
    reverseNames = new Map();
    for (const [name, value] of Object.entries(components)) if (!reverseNames.has(value)) reverseNames.set(value, name);
    for (const [name, value] of Object.entries(iconsSource as Record<string, unknown>)) {
      if (/^[A-Z]/.test(name) && isComponentType(value) && !reverseNames.has(value)) reverseNames.set(value, ICON_PREFIX + name);
    }
  }
  return reverseNames.get(type);
}

/** The compound family a part belongs to ("SelectTrigger" → "Select"), or undefined. */
export function getFamilyOf(name: string): string | undefined {
  return familyOfPart.get(name);
}

/** The parts of a compound family ("Toast" → ToastRoot, ToastTitle…), or
 * undefined if `name` isn't a family. */
export function getFamilyParts(name: string): string[] | undefined {
  return families[name];
}

/** Spec component names for the design system's icons: "icon:NavArrowDown". */
export const ICON_PREFIX = "icon:";

export function isIconName(name: string): boolean {
  return name.startsWith(ICON_PREFIX) && isComponentType((iconsSource as Record<string, unknown>)[name.slice(ICON_PREFIX.length)]);
}

export function getComponent(name: string): ComponentType<any> | undefined {
  if (name.startsWith(ICON_PREFIX)) {
    const icon = (iconsSource as Record<string, unknown>)[name.slice(ICON_PREFIX.length)];
    return isComponentType(icon) ? icon : undefined;
  }
  return components[name];
}

/** Every icon in the design system's icon library, as spec component names. */
export function listIconNames(): string[] {
  return Object.keys(iconsSource).filter((n) => /^[A-Z]/.test(n) && isComponentType((iconsSource as Record<string, unknown>)[n])).map((n) => ICON_PREFIX + n);
}

/** The package exported code imports icons from ("" = the design system has none). */
export function getIconsPackage(): string {
  return iconsPackage;
}

/** The design system's icon for one of the canvas's neutral icon names, as a spec component name. */
export function iconForNeutralName(neutral: string): string | undefined {
  const mapped = iconNameMap[neutral];
  const name = mapped ? ICON_PREFIX + mapped : undefined;
  return name && isIconName(name) ? name : undefined;
}

/** True for anything a spec may name: a component, an icon. */
export function isKnownComponent(name: string): boolean {
  return Boolean(getComponent(name));
}

/**
 * No variant source exists yet (render-config has an optional `variants`
 * field, unused for now — see src/workspace/types.ts) so this always falls
 * back to []. Component names still render, just with no-props showcase.
 */
export function getVariants(name: string): ComponentVariant[] {
  return (variantsSource as Record<string, ComponentVariant[]>)[name] ?? [];
}

/** Display only (sidebar header): where the design system is read from. */
export function getRepoLabel(): string {
  return repoLabel;
}

/** The name an app imports the design system by (workspace.json
 * designSystem.package) — what exported code says `from "..."`. */
export function getPackageName(): string {
  return packageName;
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

/** The design system's spacing tokens (name + px), ascending. Empty when its
 * theme CSS defines none. */
export function getSpacingScale(): { name: string; px: number }[] {
  return spacingSource;
}

/** The render-config's `showcase` role mappings ({} when it has none). */
export function getShowcaseMappings() {
  return showcaseSource;
}

export type ComponentExample = { label: string; Component: ComponentType<any> };

/** "WithError" → "With error" */
function humanize(exportName: string): string {
  const spaced = exportName.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Example-file base names ("Button" for Button.examples.tsx), longest first. */
const exampleFiles = Object.keys(examplesSource)
  .map((path) => ({ base: /([^/]+)\.examples\.[tj]sx?$/.exec(path)?.[1] ?? "", path }))
  .filter((f) => f.base)
  .sort((a, b) => b.base.length - a.base.length);

/**
 * The design system's own examples for a component, or null if it ships none.
 * A part of a compound family (FieldLabel, SelectItem…) finds its family's
 * file by prefix (Field.examples.tsx) — the longest matching base wins, so
 * ToggleGroup doesn't fall into Toggle's.
 */
function loadOwnExamples(name: string): Promise<ComponentExample[]> | null {
  const file = exampleFiles.find((f) => name === f.base || name.startsWith(f.base));
  if (!file) return null;
  return examplesSource[file.path]().then((mod) =>
    Object.entries(mod)
      .filter(([, value]) => typeof value === "function")
      .map(([exportName, value]) => ({ label: humanize(exportName), Component: value as ComponentType<any> }))
      .sort((a, b) => exampleRank(a.label) - exampleRank(b.label) || a.label.localeCompare(b.label)),
  );
}

/**
 * Examples for a navigation entry: its own, followed by those of its
 * "<X>Group" companions (Checkbox → Checkbox's, then CheckboxGroup's, whose
 * labels carry the group's name so "Basic" and "CheckboxGroup · Basic" stay
 * distinguishable). Null when none of them ship examples.
 */
export function loadExamples(name: string): Promise<ComponentExample[]> | null {
  const own = loadOwnExamples(name);
  const companions = getNavCompanions(name).flatMap((companion) => {
    const pending = loadOwnExamples(companion);
    return pending
      ? [pending.then((list) => list.map((ex) => ({ ...ex, label: `${companion} · ${ex.label}` })))]
      : [];
  });
  if (!own && companions.length === 0) return null;
  return Promise.all([own ?? Promise.resolve([] as ComponentExample[]), ...companions]).then((lists) => lists.flat());
}

/** A module's exports come back alphabetical, not in source order — so order
 * them by what they usually are: the basic/variants views first, sizes next,
 * then the rest, with disabled/loading/error states last. */
function exampleRank(label: string): number {
  const l = label.toLowerCase();
  if (/^(standalone|basic|default|variants|levels|column)/.test(l)) return 0;
  if (/^(sizes|weights|row)/.test(l)) return 1;
  if (/(disabled|loading|error|invalid|indeterminate)/.test(l)) return 3;
  return 2;
}

// ───────────────────────── Component metadata ─────────────────────────

/** One editable prop of a component, as its design system describes it. */
export type PropSpec = { name: string } & (
  | { kind: "enum"; options: string[] }
  | { kind: "boolean" }
  | { kind: "text" }
  | { kind: "slot" } // an element (an icon)
);

/** One node of a design system's `defaultSpec`: a part name in dot notation ("Select.Trigger"), how many siblings, and what's inside. */
export type DefaultSpecNode = { part: string; count?: number; children?: DefaultSpecNode[] };

export type ComponentInfo = {
  name: string;
  description: string;
  props: PropSpec[];
  usage?: { do: string[]; dont: string[] };
  /** The design system's own grouping for a palette (action, input, layout…), if it declares one. */
  category?: string;
  /** The example export that best shows this component's default look in a tile. */
  thumbnailExample?: string;
  /** The design system's minimal composition for a default instance. */
  defaultSpec?: DefaultSpecNode;
};

const metaFiles = Object.keys(metaSource)
  .map((path) => ({ base: /([^/]+)\.meta\.[tj]sx?$/.exec(path)?.[1] ?? "", path }))
  .filter((f) => f.base)
  .sort((a, b) => b.base.length - a.base.length);

const infoCache = new Map<string, Promise<ComponentInfo | null>>();

/** Reads one `props` entry of a design system's meta: an array lists the
 * allowed values; "boolean…" / "string…" describe the type; "ReactNode" is an
 * element slot. Anything else (callbacks, objects) isn't editable here. */
function toPropSpec(name: string, raw: unknown): PropSpec | null {
  if (Array.isArray(raw)) return { name, kind: "enum", options: raw.map(String) };
  if (typeof raw !== "string") return null;
  const type = raw.trim().toLowerCase();
  if (type.startsWith("boolean")) return { name, kind: "boolean" };
  if (type.startsWith("string")) return { name, kind: "text" };
  if (type === "reactnode" || type.startsWith("reactnode")) return { name, kind: "slot" };
  return null;
}

/**
 * What the design system says about a component (its editable props and usage
 * notes), read from its `*.meta.ts`. A part of a compound family (SelectTrigger)
 * finds its family's file by prefix, like examples do. Null when none exists.
 */
export function loadComponentInfo(name: string): Promise<ComponentInfo | null> {
  const key = name;
  const cached = infoCache.get(key);
  if (cached) return cached;
  const file = metaFiles.find((f) => name === f.base || name.startsWith(f.base));
  const pending: Promise<ComponentInfo | null> = file
    ? metaSource[file.path]().then((mod) => {
        const meta = (mod.meta ?? mod.default) as
          | (Pick<ComponentInfo, "category" | "thumbnailExample" | "defaultSpec" | "usage"> & { name?: string; description?: string; props?: Record<string, unknown> })
          | undefined;
        if (!meta) return null;
        const props = Object.entries(meta.props ?? {})
          .map(([propName, raw]) => toPropSpec(propName, raw))
          .filter((p): p is PropSpec => p !== null);
        return {
          name: meta.name ?? name,
          description: meta.description ?? "",
          props,
          usage: meta.usage,
          category: meta.category,
          thumbnailExample: meta.thumbnailExample,
          defaultSpec: meta.defaultSpec,
        };
      })
    : Promise.resolve(null);
  infoCache.set(key, pending);
  return pending;
}
