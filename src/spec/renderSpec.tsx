import { createElement, type ComponentType, type Key, type ReactNode } from "react";
import { isFrameProp, useFrameElement } from "./frameContext";
import { pathKey, type NodePath } from "./ops";
import { getComponent } from "../ds/registry";
import { Text } from "../ui";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { isSlotProp, type SpecNode } from "./types";

const FLEX_ALIGN: Record<string, string> = { start: "flex-start", end: "flex-end", between: "space-between", around: "space-around", evenly: "space-evenly" };

/** Canvas-owned flex container for the showcase screens' Stack role, used only
 * when the design system has no Stack-like component. Pure layout: it draws
 * nothing of its own (no color, border or spacing value). */
function CanvasStack({ direction = "column", align, justify, wrap, style, children, ...rest }: any) {
  return (
    <div
      {...rest}
      style={{
        display: "flex",
        flexDirection: direction,
        alignItems: align && (FLEX_ALIGN[align] ?? align),
        justifyContent: justify && (FLEX_ALIGN[justify] ?? justify),
        flexWrap: wrap ? "wrap" : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** Neutral stand-in for the Surface role when the design system has none: a
 * flat light-grey canvas, or a white floating panel. Canvas chrome, like the
 * frame behind it — the design system's own components sit on top. */
function CanvasSurface({ tone = "floating", direction, align, justify, wrap, style, children, ...rest }: any) {
  const base =
    tone === "canvas" || tone === "page"
      ? { background: "#f4f4f5" }
      : tone === "plain" || tone === "sheet"
      ? { background: "#ffffff" }
      : tone === "card"
      ? { border: "1px solid rgba(121,121,131,0.16)", borderRadius: 12 }
      : tone === "pill"
        ? {
            background: "#ffffff",
            border: "1px solid rgba(121,121,131,0.16)",
            borderRadius: 9999,
            boxShadow: "0px 4px 16px rgba(62,65,86,0.12), 0px 0px 1px rgba(62,65,86,0.4)",
          }
      : tone === "toolbar"
        ? {
            background: "#ffffff",
            border: "1px solid rgba(121,121,131,0.16)",
            borderRadius: 10,
            boxShadow: "0px 4px 16px rgba(62,65,86,0.12), 0px 0px 1px rgba(62,65,86,0.4)",
          }
        : {
          background: "#ffffff",
          border: "1px solid rgba(121,121,131,0.16)",
          borderRadius: 12,
          boxShadow: "0px 4px 16px rgba(62,65,86,0.12), 0px 0px 1px rgba(62,65,86,0.4)",
        };
  return (
    <CanvasStack {...rest} direction={direction} align={align} justify={justify} wrap={wrap} style={{ ...base, ...style }}>
      {children}
    </CanvasStack>
  );
}

/** Line glyphs for the showcase screens' Icon role. Canvas chrome, like the
 * Stack/Surface stand-ins: drawn with currentColor and sized to fill their
 * box, so they sit inside the design system's own Icon component (which sizes
 * and colors its child svg) exactly as an icon-library svg would. */
const GLYPHS: Record<string, ReactNode> = {
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 7 8.5 6.5L20.5 7" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  star: <path d="m12 3.5 2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9 6.7 19.6l1-5.8-4.2-4.1 5.9-.9z" />,
  archive: (
    <>
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" />
    </>
  ),
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />,
  reply: <path d="M10 6 4 12l6 6M4 12h10a6 6 0 0 1 6 6" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" />,
  hand: <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V11m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4.5a1.5 1.5 0 0 1 2.3-1.8L8 15" />,
  share: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="m8.3 10.8 7.4-3.6M8.3 13.2l7.4 3.6" />
    </>
  ),
  settings: (
    <>
      <path d="M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  cursor: <path d="M6 3.5 19 10l-6 2-2 6.5z" />,
  pencil: <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3" />,
  square: <rect x="4" y="4" width="16" height="16" rx="3" />,
  text: <path d="M5 7V5h14v2M12 5v14M9 19h6" />,
};

function CanvasGlyph({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="100%"
      height="100%"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {GLYPHS[name]}
    </svg>
  );
}

/** Stand-in for the Thumbnail role (a logo/avatar tile) when the design system
 * has none: a neutral rounded square. */
function CanvasThumbnail({ style, children, ...rest }: any) {
  return (
    <div {...rest} style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 8, background: "rgba(0,0,0,0.05)", ...style }}>
      {children}
    </div>
  );
}

const ICON_PX: Record<string, number> = { sm: 16, md: 20, lg: 24 };

/** Stand-in for the Icon role when the design system has no Icon component. */
function CanvasIcon({ size = "md", children }: any) {
  const px = ICON_PX[size] ?? 20;
  return <span style={{ display: "inline-flex", width: px, height: px, flexShrink: 0 }}>{children}</span>;
}

const BUILTINS: Record<string, ComponentType<any>> = {
  "__canvas.Stack": CanvasStack,
  "__canvas.Surface": CanvasSurface,
  "__canvas.Icon": CanvasIcon,
  "__canvas.Glyph": CanvasGlyph,
  "__canvas.Thumbnail": CanvasThumbnail,
};

export function isBuiltinComponent(name: string): boolean {
  return name in BUILTINS;
}

function UnknownComponent({ name }: { name: string }) {
  return (
    <Text
      size="xs"
      variant="danger"
      style={{ display: "block", padding: "var(--sk-space-4, 8px)", border: "1.5px dashed currentColor", borderRadius: "var(--sk-radius-lg, 8px)" }}
    >
      Unknown design-system component:{" "}
      <Text size="xs" weight="semibold" variant="danger">
        {name}
      </Text>
    </Text>
  );
}

/**
 * Spec -> React tree. Every node must name a component the linked design
 * system actually exports; nodes that don't resolve render a visible error
 * instead of silently falling back to hand-authored markup. This is what
 * makes "built only from the design system" true by construction rather
 * than by convention.
 */
/** Renders a component whose props include `{ $frame: true }`, swapping in
 * the artboard element once the frame has mounted (nothing before that). */
function FrameBound({ Component, props, children }: { Component: ComponentType<any>; props: Record<string, unknown>; children?: ReactNode }) {
  const frame = useFrameElement();
  if (!frame) return null;
  const bound = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, isFrameProp(v) ? frame : v]));
  return children === undefined ? createElement(Component, bound) : createElement(Component, bound, children);
}

/** How a spec is rendered. In `edit` mode every element is tagged with its
 * place in the tree (`data-spec-path`), so a click can be mapped back to it. */
export type RenderOptions = { specId?: string; edit?: boolean };

export const SPEC_PATH_ATTR = "data-spec-path";

/**
 * A sketch item given a width or height fills its box in that direction, whatever size the
 * component has of its own (a Panel with `height: 760` on a 700-tall item), so what you see is
 * the size you set. The spec keeps its own style: clearing the sketch size brings it back.
 */
function filled(node: SpecNode): SpecNode {
  const { width, height } = node.sketch ?? {};
  if (width === undefined && height === undefined) return node;
  const fill = {
    boxSizing: "border-box",
    ...(width !== undefined ? { width: "100%", minWidth: 0, maxWidth: "none" } : {}),
    ...(height !== undefined ? { height: "100%", minHeight: 0, maxHeight: "none" } : {}),
  };
  return { ...node, props: { ...node.props, style: { ...(node.props?.style as object | undefined), ...fill } } };
}

export function renderSpecNode(node: SpecNode, key?: Key, path: NodePath = [], opts: RenderOptions = {}): ReactNode {
  const Component = BUILTINS[node.component] ?? getComponent(node.component);

  const hasSketchChildren = Array.isArray(node.children) && node.children.some((c) => typeof c === "object" && c.sketch);

  const children = Array.isArray(node.children)
    ? node.children.map((child, i) => {
        if (typeof child === "string") return child;
        const rendered = renderSpecNode(child.sketch ? filled(child) : child, i, [...path, i], opts);
        if (!child.sketch) return rendered;
        // A sketch child is placed freely: a wrapper carries its draft position
        // (and size), so it can be picked up and moved whatever it renders.
        const { x, y, width, height } = child.sketch;
        return (
          <div
            key={i}
            {...(opts.edit ? { [SPEC_PATH_ATTR]: `${opts.specId ?? ""}|${pathKey([...path, i])}`, "data-sketch-item": "" } : {})}
            style={{ position: "absolute", left: x, top: y, ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}) }}
          >
            {/* One placed piece that can't render (a part without its root) shows its own error; it doesn't blank the frame. */}
            <ErrorBoundary
              resetKey={child}
              fallback={(error) => (
                <Text size="xs" variant="danger" style={{ display: "block", padding: "var(--sk-space-4, 8px)", border: "1.5px dashed currentColor", borderRadius: "var(--sk-radius-lg, 8px)" }}>
                  {child.component} can't render here: {error.message}
                </Text>
              )}
            >
              {rendered}
            </ErrorBoundary>
          </div>
        );
      })
    : node.children;

  if (!Component) {
    return <UnknownComponent key={key} name={node.component} />;
  }

  // Slot props ({ $node }) become real elements.
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(node.props ?? {})) {
    props[name] = isSlotProp(value) ? renderSpecNode(value.$node, undefined, [...path, name], opts) : value;
  }
  if (opts.edit) props[SPEC_PATH_ATTR] = `${opts.specId ?? ""}|${pathKey(path)}`;
  // The parent of free-placed children is the positioning context for them.
  if (hasSketchChildren) props.style = { position: "relative", width: "100%", height: "100%", ...(props.style as object | undefined) };

  if (Object.values(props).some(isFrameProp)) {
    return createElement(FrameBound, { key, Component, props, children });
  }

  // children omitted entirely (not `undefined`) so an element passed through a
  // `render` slot keeps its own children.
  return children === undefined ? createElement(Component, { ...props, key }) : createElement(Component, { ...props, key }, children);
}

export function renderSpec(spec: { id?: string; root: SpecNode }, opts: RenderOptions = {}): ReactNode {
  return renderSpecNode(spec.root, undefined, [], { specId: spec.id, ...opts });
}

/** Walks a spec tree and collects every component name that isn't in the registry. */
export function collectUnknownComponents(
  node: SpecNode,
  isKnown: (name: string) => boolean,
  found: Set<string> = new Set(),
): Set<string> {
  if (!isKnown(node.component)) found.add(node.component);
  for (const value of Object.values(node.props ?? {})) {
    if (isSlotProp(value)) collectUnknownComponents(value.$node, isKnown, found);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) if (typeof child !== "string") collectUnknownComponents(child, isKnown, found);
  }
  return found;
}
