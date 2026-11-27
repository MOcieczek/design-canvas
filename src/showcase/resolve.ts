import { getComponent, getShowcaseMappings, getSpacingScale, iconForNeutralName } from "../ds/registry";
import { isSlotProp, type Spec, type SpecNode } from "../spec/types";
import type { RoleNode, ShowcaseScreen } from "./types";

// Style keys whose numeric values are spacing in px. They are converted to the
// design system's own spacing tokens (see space()); every other style value
// passes through untouched.
const SPACING_KEYS = new Set([
  "gap", "rowGap", "columnGap",
  "padding", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "margin", "marginTop", "marginRight", "marginBottom", "marginLeft",
  "top", "right", "bottom", "left",
]);

/** Canvas-owned stand-ins, used for a role only when the design system has no
 * component to map it to. Stack is pure layout (draws nothing). Surface is a
 * neutral grey canvas / floating panel, so the editor-style screen still reads
 * correctly on a design system with no surface component (a render-config
 * `showcase` mapping onto the design system's own tokens replaces it). */
const BUILTIN_FALLBACKS: Record<string, string> = {
  Stack: "__canvas.Stack",
  Surface: "__canvas.Surface",
  Icon: "__canvas.Icon",
  Thumbnail: "__canvas.Thumbnail",
};

/** For a role the design system has no component for (and no render-config
 * mapping): the closest more-basic role, with the extra props renamed
 * (string) or dropped (null). Chip → Badge, Search → Input, … so a design
 * system without the richer component still shows a sensible screen. Roles
 * with no sensible stand-in (Tabs, Tooltip…) still show as "unknown". */
const ROLE_FALLBACKS: Record<string, { component: string; props?: Record<string, string | null>; fixed?: Record<string, unknown> }> = {
  Chip: { component: "Badge", props: { leadingIcon: null, trailingIcon: null, selected: null, onRemove: null } },
  Search: { component: "Input", props: { label: "aria-label" }, fixed: { type: "search" } },
  TextField: { component: "Input", props: { label: "aria-label", icon: null, optional: null, helperText: null, infoText: null, errorMessage: null, error: null } },
  RichTextarea: { component: "Textarea", props: { label: "aria-label", optional: null, helperText: null } },
  Switch: { component: "Checkbox" },
  AvatarRoot: { component: "ThumbnailRoot" },
  AvatarImage: { component: "ThumbnailImage" },
  AvatarFallback: { component: "ThumbnailFallback" },
  // A design system without these gets plain layout in their place.
  Card: { component: "Stack" },
  Toolbar: { component: "Stack" },
};

/** A component's name in the active design system: one that has since become a compound family
 * (Card → CardRoot, CardMedia) is its Root. */
export function currentName(component: string): string {
  return !getComponent(component) && getComponent(`${component}Root`) ? `${component}Root` : component;
}

/**
 * Snaps a pixel size to the nearest spacing token of the active design system
 * (ties go to the smaller). With no spacing tokens at all it falls back to
 * Tailwind's `--spacing` multiplier, which the canvas itself defines.
 */
export function space(px: number): string {
  if (px === 0) return "0";
  const scale = getSpacingScale();
  if (scale.length === 0) return `calc(var(--spacing) * ${px / 4})`;
  // Beyond the scale's largest step it isn't a spacing value any more (an
  // absolutely positioned offset, say) — keep it as plain px.
  if (px > scale[scale.length - 1].px) return `${px}px`;
  let best = scale[0];
  for (const t of scale) {
    if (Math.abs(t.px - px) < Math.abs(best.px - px)) best = t;
  }
  return `var(${best.name})`;
}

function convertStyle(style: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) {
    if (SPACING_KEYS.has(key)) {
      if (typeof value === "number") out[key] = space(value);
      // [vertical, horizontal] or [top, right, bottom, left], in px
      else if (Array.isArray(value)) out[key] = value.map((v) => (typeof v === "number" ? space(v) : v)).join(" ");
      else out[key] = value;
    } else {
      out[key] = value;
    }
  }
  return out;
}

function mergeStyle(base: unknown, extra: unknown): unknown {
  if (extra && typeof extra === "object") return { ...(extra as object), ...((base as object) ?? {}) };
  return base ?? extra;
}

function resolveNode(node: RoleNode): SpecNode {
  // Glyph{name} is a neutral icon. With the design system's icon library
  // available it becomes the real icon (its own export); otherwise the
  // canvas's drawn stand-in.
  if (node.role === "Glyph") {
    const real = iconForNeutralName(String(node.props?.name));
    if (real) return { component: real };
  }
  const mapping = getShowcaseMappings()[node.role];
  // The Glyph role is canvas-owned (an svg icon-library stand-in): it has no
  // design-system equivalent, and always sits inside the Icon role.
  let component = node.role === "Glyph" ? "__canvas.Glyph" : currentName(mapping?.component ?? node.role);
  if (!getComponent(component) && BUILTIN_FALLBACKS[node.role]) component = BUILTIN_FALLBACKS[node.role];

  const fallback = !mapping && !getComponent(component) ? ROLE_FALLBACKS[node.role] : undefined;
  if (fallback && getComponent(fallback.component)) component = fallback.component;

  const props: Record<string, unknown> = { ...(fallback ? fallback.fixed : {}) };
  for (const [rawKey, value] of Object.entries(node.props ?? {})) {
    const renamed = fallback?.props && rawKey in fallback.props ? fallback.props[rawKey] : rawKey;
    if (renamed === null) continue;
    const key = renamed;
    if (isSlotProp(value)) {
      props[key] = { $node: resolveNode(value.$node as unknown as RoleNode) };
      continue;
    }
    if (key === "style") {
      // The screen's own style wins over one a mapping already contributed.
      props.style = mergeStyle(convertStyle(value as Record<string, unknown>), props.style);
      continue;
    }
    const rule = mapping?.props?.[key];
    const target = rule?.prop ?? key;
    const mapped = rule?.values && String(value) in rule.values ? rule.values[String(value)] : value;
    if (mapped === null) continue;
    // A value map can target `style` (e.g. a Surface tone → the design
    // system's own background/shadow tokens): merge into any style already set.
    props[target] = target === "style" ? mergeStyle(props.style, mapped) : mapped;
  }
  for (const [key, value] of Object.entries(mapping?.fixedProps ?? {})) {
    props[key] = key === "style" ? mergeStyle(props.style, value) : value;
  }

  const children = Array.isArray(node.children) ? node.children.map((c) => (typeof c === "string" ? c : resolveNode(c))) : node.children;
  const out: SpecNode = { component };
  if (Object.keys(props).length > 0) out.props = props;
  if (children !== undefined) out.children = children;
  return out;
}

/** The built-in screens, resolved against the active design system. */
export function resolveShowcase(screens: ShowcaseScreen[]): Spec[] {
  return screens.map((s) => ({ id: s.id, name: s.name, frame: s.frame, root: resolveNode(s.root) }));
}
