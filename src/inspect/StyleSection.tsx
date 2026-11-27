import { useEffect, useMemo, useState } from "react";
import { Row, Section } from "./controls";
import { RadiusPreview, ShadowPreview, SpacePreview, TokenPicker, TypePreview, type Preview, type TokenGroup, type TokenOption } from "../tokens/TokenPicker";
import { aliasLabel, asVar, currentTheme, shortName, useColorTokens } from "../tokens/colors";
import { useScale } from "../tokens/scales";
import { defaultTokens } from "../tokens/sources";

/** Nothing: the component has no token for this property (a background it doesn't paint). */
const NONE = "__none__";
/** Switched off: a shadow the component has by itself, taken away. */
const OFF = "__off__";

type Kind = "colour" | "radius" | "typography" | "spacing" | "shadow";
type Field = { label: string; key: string; kind: Kind; props: string[] };

/** What each field sets (a style property) and where the design system's CSS says it comes from. */
const FIELDS: { title: string; kind: Kind; fields: Field[] }[] = [
  {
    title: "Colour",
    kind: "colour",
    fields: [
      { label: "Background", key: "background", kind: "colour", props: ["background-color", "background"] },
      { label: "Text", key: "color", kind: "colour", props: ["color"] },
      { label: "Border", key: "borderColor", kind: "colour", props: ["border-color", "border-top-color", "border-bottom-color", "border", "outline-color"] },
    ],
  },
  { title: "Radius", kind: "radius", fields: [{ label: "Radius", key: "borderRadius", kind: "radius", props: ["border-radius", "border-top-left-radius"] }] },
  { title: "Shadow", kind: "shadow", fields: [{ label: "Shadow", key: "boxShadow", kind: "shadow", props: ["box-shadow"] }] },
  { title: "Typography", kind: "typography", fields: [{ label: "Font", key: "font", kind: "typography", props: ["font"] }] },
  {
    title: "Spacing",
    kind: "spacing",
    fields: [
      { label: "Padding", key: "padding", kind: "spacing", props: ["padding", "padding-inline", "padding-block"] },
      { label: "Gap", key: "gap", kind: "spacing", props: ["gap", "column-gap", "row-gap"] },
    ],
  },
];

const PREVIEWS: Partial<Record<Kind, Preview>> = { radius: RadiusPreview, typography: TypePreview, spacing: SpacePreview, shadow: ShadowPreview };

const varOf = (value: unknown) => (typeof value === "string" ? /^var\(\s*(--[a-z0-9-]+)\s*\)$/.exec(value.trim())?.[1] : undefined);

/** The element drawn for a node (or the first thing drawn inside it). */
function elementOf(specId: string, path: string): { el: Element; frame: Element | null } | null {
  const frame = document.querySelector(`[data-frame-id="${CSS.escape(specId)}"]`);
  const el = frame?.querySelector(`[data-spec-path="${CSS.escape(`${specId}|${path}`)}"]`) ?? frame?.querySelector(`[data-spec-path^="${CSS.escape(`${specId}|${path}.`)}"]`);
  return el ? { el, frame } : null;
}

/**
 * Colour, radius, shadow, typography and spacing of the selected component, each set from the design
 * system's tokens. A field shows the token in effect: the override if there is one, else the one
 * the design system's own CSS gives the component, marked Default. Choosing the default token
 * removes the override.
 */
export function StyleSection({ specId, path, component, options, style, onChange }: { specId: string; path: string; component: string; options: string; style: Record<string, unknown>; onChange: (next: Record<string, unknown> | undefined) => void }) {
  const colours = useColorTokens();
  const radius = useScale("radius");
  const typography = useScale("typography");
  const spacing = useScale("spacing");
  const shadow = useScale("shadow");

  const colourGroups = useMemo<TokenGroup[]>(
    () => [
      { title: "Semantic", options: colours.semantic.map((t) => ({ id: t.cssVar, label: shortName(t.cssVar), cssVar: t.cssVar, detail: aliasLabel(t.alias[currentTheme()]) })) },
      { title: "Scale", options: colours.primitives.map((t) => ({ id: t.cssVar, label: shortName(t.cssVar), cssVar: t.cssVar })) },
    ],
    [colours.semantic, colours.primitives],
  );
  const scaleOptions = (tokens: { cssVar: string; label: string; detail: string }[]): TokenOption[] => tokens.map((t) => ({ id: t.cssVar, label: t.label, cssVar: t.cssVar, detail: t.detail }));
  const byKind: Record<Kind, TokenGroup[]> = {
    colour: colourGroups,
    radius: [{ title: "", options: scaleOptions(radius) }],
    typography: [{ title: "", options: scaleOptions(typography) }],
    spacing: [{ title: "", options: scaleOptions(spacing) }],
    shadow: [{ title: "", options: scaleOptions(shadow) }],
  };

  // What the design system's CSS gives this component for each field, read from the real element.
  const known = useMemo(() => new Set([...colours.semantic, ...colours.primitives].map((t) => t.cssVar).concat(radius.map((t) => t.cssVar), typography.map((t) => t.cssVar), spacing.map((t) => t.cssVar), shadow.map((t) => t.cssVar))), [colours.semantic, colours.primitives, radius, typography, spacing, shadow]);
  const [defaults, setDefaults] = useState<Record<string, string[]>>({});
  useEffect(() => {
    const found = elementOf(specId, path);
    let next: Record<string, string[]> = {};
    if (found) {
      const wanted = Object.fromEntries(FIELDS.flatMap((g) => g.fields).map((f) => [f.key, f.props]));
      next = defaultTokens(found.el, wanted, known, ["color", "font"], found.frame ?? undefined);
    }
    // Only a different answer re-renders (an equal one is a new object, and would loop).
    setDefaults((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    // `options`: another variant or size is another set of rules.
  }, [specId, path, component, options, known]);

  // A border colour shows only if there is a border. Where the component draws none, give it a
  // hairline along with the colour (and take it away again when the colour is reset).
  const applyBorderBox = (next: Record<string, unknown>, coloured: boolean) => {
    if (!coloured) {
      if (next.borderStyle === "solid" && next.borderWidth === 1) {
        delete next.borderStyle;
        delete next.borderWidth;
        if (next.borderRadius === "inherit") delete next.borderRadius;
      }
      return;
    }
    const el = elementOf(specId, path)?.el;
    if (!el || next.border !== undefined || next.borderWidth !== undefined) return;
    const own = getComputedStyle(el);
    if (own.borderTopStyle !== "none" && parseFloat(own.borderTopWidth) > 0) return;
    next.borderStyle = "solid";
    next.borderWidth = 1;
    // Inside a rounded box that clips (a Thumbnail's image), follow its corners or they are cut off.
    const parent = el.parentElement ? getComputedStyle(el.parentElement) : null;
    if (next.borderRadius === undefined && parseFloat(own.borderTopLeftRadius) === 0 && parent && parent.overflow === "hidden" && parseFloat(parent.borderTopLeftRadius) > 0) {
      next.borderRadius = "inherit";
    }
  };

  const apply = (field: Field, cssVar: string | null) => {
    const next = { ...style };
    if (cssVar === OFF) next[field.key] = "none";
    else if (cssVar) next[field.key] = asVar(cssVar);
    else delete next[field.key];
    if (field.key === "borderColor") applyBorderBox(next, !!cssVar);
    if (field.kind === "typography") {
      // A type style may come with its own tracking (--*-letter-spacing-<name>).
      const tracking = cssVar ? cssVar.replace(/^(--[a-z0-9]+)-typography-/, "$1-letter-spacing-") : "";
      if (cssVar && getComputedStyle(document.documentElement).getPropertyValue(tracking).trim()) next.letterSpacing = asVar(tracking);
      else delete next.letterSpacing;
    }
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };

  const renderField = (field: Field) => {
    const override = field.kind === "shadow" && style[field.key] === "none" ? OFF : varOf(style[field.key]);
    const found = defaults[field.key] ?? [];
    const defaultVar = found[0];
    // With no token behind the default, "None" stands for it.
    // A shadow of the component's own can also be switched off.
    const none = !defaultVar ? { id: NONE, label: "None", cssVar: "" } : field.kind === "shadow" ? { id: OFF, label: "None", cssVar: OFF } : null;
    const groups = none ? [{ title: "", options: [none] }, ...byKind[field.kind]] : byKind[field.kind];
    const defaultId = defaultVar ?? NONE;
    const shownVar = override ?? defaultVar;
    const shownLabel = override === OFF ? "None" : override ? shortName(override) : found.length > 0 ? found.map(shortName).join(" ") : "None";
    return (
      <Row key={field.key} label={field.label}>
        <TokenPicker
          label={field.label}
          currentLabel={shownLabel}
          currentVar={shownVar === OFF ? undefined : shownVar}
          isDefault={!override}
          groups={groups}
          selectedId={override ?? defaultId}
          defaultId={defaultId}
          preview={PREVIEWS[field.kind]}
          onPick={(option) => apply(field, option.cssVar)}
          onReset={() => apply(field, null)}
        />
      </Row>
    );
  };

  return (
    <>
      {FIELDS.map((group) => {
        const available = group.kind === "colour" ? colours.editable : byKind[group.kind][0].options.length > 0;
        if (!available) return null;
        return (
          <Section key={group.title} title={group.title}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--sk-space-4)" }}>{group.fields.map(renderField)}</div>
          </Section>
        );
      })}
    </>
  );
}
