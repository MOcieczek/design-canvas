import { Fragment, isValidElement, type ReactNode } from "react";
import { findComposition, getComponent, getFamilyParts, loadComponentInfo, loadExamples, nameOfComponent } from "../ds/registry";
import type { Composition, CompositionNode, DefaultSpecNode } from "../ds/registry";
import type { SpecNode } from "../spec/types";

/**
 * What a component becomes when you drop it on a sketch: the design system's
 * own default example, read as a spec tree. An example is React code, so it's
 * evaluated (not mounted) and its element tree converted — each element's type
 * back to the design system name it came from, props kept when they're plain
 * data. An example that can't be read that way (it uses hooks) falls back to a
 * render-config composition, then to the bare component.
 */

/** Families whose examples open a popup by default — the trigger stays, the
 * `defaultOpen`/`open` props never make it into a spec. */
const DROPPED_PROPS = new Set(["children", "key", "ref", "defaultOpen", "open", "modal", "disablePointerDismissal", "container", "onOpenChange"]);

/** Text for components that are blank without any. */
export const DEFAULT_TEXT: Record<string, string> = {
  Button: "Button",
  Badge: "Badge",
  Chip: "Chip",
  Heading: "Heading",
  Text: "Text",
  Toggle: "Toggle",
  FieldLabel: "Label",
};

/** Examples that lay several variants, sizes or states out together — never
 * what a component "is" by default. */
const MULTI_EXAMPLE = /(variants|sizes|levels|weights|states|colou?rs|column|row|disabled|loading|error|invalid|indeterminate)/i;

/** The one example that shows a component as a single default instance: a
 * default-labelled one, else the first that isn't a side-by-side comparison.
 * Undefined when there is none (the bare component is used instead). */
export function pickDefaultExample<T extends { label: string }>(examples: T[]): T | undefined {
  return examples.find((e) => /^(standalone|basic|default)/i.test(e.label)) ?? examples.find((e) => !MULTI_EXAMPLE.test(e.label));
}

function jsonValue(value: unknown, depth = 0): unknown | undefined {
  if (depth > 6) return undefined;
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    const out = value.map((v) => jsonValue(v, depth + 1));
    return out.some((v) => v === undefined) ? undefined : out;
  }
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const j = jsonValue(v, depth + 1);
      if (j === undefined) return undefined;
      out[k] = j;
    }
    return out;
  }
  return undefined; // functions, dates, class instances…
}

type Converted = SpecNode | string;

function convertChildren(children: ReactNode, depth: number): Converted[] {
  const out: Converted[] = [];
  const walk = (c: ReactNode) => {
    if (c === null || c === undefined || typeof c === "boolean") return;
    if (Array.isArray(c)) return c.forEach(walk);
    if (typeof c === "string" || typeof c === "number") return void out.push(String(c));
    if (isValidElement(c)) {
      const converted = convertElement(c, depth + 1);
      if (Array.isArray(converted)) out.push(...converted);
      else if (converted) out.push(converted);
    }
  };
  walk(children);
  return out;
}

function convertElement(el: ReturnType<typeof Object>, depth: number): Converted | Converted[] | undefined {
  if (depth > 14 || !isValidElement(el)) return undefined;
  const type = el.type as unknown;
  const props = (el.props ?? {}) as Record<string, unknown>;

  if (type === Fragment) return convertChildren(props.children as ReactNode, depth);

  // A plain element (a layout wrapper in an example): a Stack stands in for it.
  if (typeof type === "string") {
    if (!["div", "label", "span", "section", "p", "form", "fieldset"].includes(type)) return undefined;
    const kids = convertChildren(props.children as ReactNode, depth);
    return { component: "Stack", props: { direction: type === "div" || type === "section" || type === "form" ? "column" : "row", align: "center", gap: "4" }, children: kids.length > 0 ? kids : undefined };
  }

  const name = nameOfComponent(type);
  if (!name) {
    // An example's own helper component: expand it, if it can be called plainly.
    if (typeof type === "function") {
      try {
        const rendered = (type as (p: unknown) => ReactNode)(props);
        return Array.isArray(rendered) ? convertChildren(rendered, depth) : isValidElement(rendered) ? convertElement(rendered, depth + 1) : undefined;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  const outProps: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (DROPPED_PROPS.has(key)) continue;
    if (isValidElement(value)) {
      const slot = convertElement(value, depth + 1);
      if (slot && !Array.isArray(slot) && typeof slot === "object") outProps[key] = { $node: slot };
      continue;
    }
    const j = jsonValue(value);
    if (j !== undefined) outProps[key] = j;
  }
  const kids = convertChildren(props.children as ReactNode, depth);
  const node: SpecNode = { component: name };
  if (Object.keys(outProps).length > 0) node.props = outProps;
  if (kids.length > 0) node.children = kids.length === 1 && typeof kids[0] === "string" ? (kids[0] as string) : kids;
  else if (DEFAULT_TEXT[name]) node.children = DEFAULT_TEXT[name];
  return node;
}

function compositionNode(node: CompositionNode): SpecNode {
  return {
    component: node.component,
    ...(node.children ? { children: node.children.map(compositionNode) } : node.text ? { children: node.text } : {}),
  };
}

/** "Select.Trigger" → "SelectTrigger": a part's name as the design system exports it. */
const partName = (part: string) => part.replace(/\./g, "");

/** Every node of a converted tree (and its slot nodes), in document order, grouped by component. */
function poolByComponent(root: SpecNode): Map<string, SpecNode[]> {
  const pool = new Map<string, SpecNode[]>();
  const walk = (n: SpecNode) => {
    pool.set(n.component, [...(pool.get(n.component) ?? []), n]);
    for (const v of Object.values(n.props ?? {})) if (v && typeof v === "object" && "$node" in (v as object)) walk((v as { $node: SpecNode }).$node);
    if (Array.isArray(n.children)) for (const c of n.children) if (typeof c === "object") walk(c);
  };
  walk(root);
  return pool;
}

/** The words a part of a compound component shows when nothing else gives it text. */
const PART_TEXT: [RegExp, string][] = [
  [/ItemText$/, "Option"],
  [/Trigger$/, "Open"],
  [/Title$/, "Title"],
  [/Description$/, "Description"],
  [/Label$/, "Label"],
  [/Tab$/, "Tab"],
  [/Panel$/, "Panel"],
  [/Item$/, "Item"],
  [/Close$/, "Close"],
  [/Action$/, "Action"],
];
const textForPart = (component: string) => PART_TEXT.find(([re]) => re.test(component))?.[1];

/**
 * The design system's own minimal composition (`defaultSpec`) as a spec tree.
 * It says which parts make up a default instance and how many of each. What it
 * doesn't carry — a part's props, its text, what's inside a part it lists as a
 * leaf (an icon in a Select's chevron) — is taken from the matching part of the
 * example's tree, in order. With no example (it needs hooks, say) the parts are
 * built on their own with plain words for text. Null if it names something that isn't exported.
 */
function fromDefaultSpec(def: DefaultSpecNode, example: SpecNode | null): SpecNode | null {
  const pool = example ? poolByComponent(example) : new Map<string, SpecNode[]>();
  const used = new Map<string, number>();
  const build = (d: DefaultSpecNode): SpecNode[] | null => {
    const component = partName(d.part);
    if (!getComponent(component)) return null;
    const out: SpecNode[] = [];
    for (let i = 0; i < (d.count ?? 1); i++) {
      const at = used.get(component) ?? 0;
      used.set(component, at + 1);
      const list = pool.get(component) ?? [];
      const source = list[Math.min(at, list.length - 1)];
      const node: SpecNode = { component };
      if (source?.props) node.props = JSON.parse(JSON.stringify(source.props));
      const kids: Converted[] = [];
      for (const child of d.children ?? []) {
        const built = build(child);
        if (!built) return null;
        kids.push(...built);
      }
      if (kids.length > 0) node.children = kids;
      else if (source?.children !== undefined) node.children = JSON.parse(JSON.stringify(source.children));
      else if (DEFAULT_TEXT[component]) node.children = DEFAULT_TEXT[component];
      else if (!example && textForPart(component)) node.children = textForPart(component);
      out.push(node);
    }
    return out;
  };
  const built = build(def);
  return built?.[0] ?? null;
}

/**
 * A popup is placed open, inside the screen it's dropped on: its root is held open (and not
 * modal, so the canvas stays usable), and its portal points at the screen, so the popup is laid
 * out against the screen rather than the browser window. Without this only its trigger shows.
 */
function openOverlays(node: SpecNode): SpecNode {
  const hasPortal = (n: SpecNode): boolean => /Portal$/.test(n.component) || (Array.isArray(n.children) && n.children.some((c) => typeof c === "object" && hasPortal(c)));
  const walk = (n: SpecNode): SpecNode => {
    const next: SpecNode = { ...n };
    if (/Portal$/.test(n.component)) next.props = { ...n.props, container: { $frame: true } };
    // A Select's list aligns itself to its trigger against the browser window; placed like any
    // other popup it follows the screen instead.
    else if (/SelectPositioner$/.test(n.component)) next.props = { ...n.props, alignItemWithTrigger: false };
    else if (/Root$/.test(n.component) && hasPortal(n)) next.props = { ...n.props, defaultOpen: true, modal: false, disablePointerDismissal: true };
    if (Array.isArray(n.children)) next.children = n.children.map((c) => (typeof c === "object" ? walk(c) : c));
    return next;
  };
  return hasPortal(node) ? walk(node) : node;
}

/** The design system's demo pictures, served from its public folder (render-config `theme.publicDirs`). */
export const DEMO_PHOTO = "/demo/avatar.webp";
const DEMO_LOGO = "/demo/skeptic-icon.png";

/**
 * A placed Thumbnail shows a real picture, not the placeholder an example draws it with: a round
 * one (a person) the profile photo, a square one the logo mark.
 */
function withDemoPictures(node: SpecNode, shape?: unknown): SpecNode {
  const here = /Root$/.test(node.component) && node.component.startsWith("Thumbnail") ? (node.props?.shape ?? "square") : shape;
  if (node.component === "ThumbnailImage" && typeof node.props?.src === "string" && node.props.src.startsWith("data:")) {
    return { ...node, props: { ...node.props, src: here === "circle" ? DEMO_PHOTO : DEMO_LOGO } };
  }
  if (!Array.isArray(node.children)) return node;
  return { ...node, children: node.children.map((c) => (typeof c === "object" ? withDemoPictures(c, here) : c)) };
}

/** The node to drop for a navigation entry (a component or a compound family). */
export async function nodeForComponent(name: string): Promise<SpecNode> {
  return withDemoPictures(openOverlays(await dropNode(name)));
}

async function dropNode(name: string): Promise<SpecNode> {
  // A plain text component drops in as itself with its default text — the
  // default variant, as its thumbnail shows (not the example that lays every
  // variant out together).
  if (DEFAULT_TEXT[name] && getComponent(name)) return { component: name, children: DEFAULT_TEXT[name] };
  const info = await loadComponentInfo(name);

  // 1. The design system's own default example.
  const pending = loadExamples(name);
  if (pending) {
    try {
      const examples = await pending;
      const pick = pickDefaultExample(examples);
      if (pick) {
        const rendered = (pick.Component as unknown as () => ReactNode)();
        const converted = convertChildren(rendered, 0);
        // A compound component: the design system's own minimal composition decides
        // which parts there are; the example supplies their props and text.
        if (info?.defaultSpec?.children?.length && converted.length === 1 && typeof converted[0] === "object") {
          const fromSpec = fromDefaultSpec(info.defaultSpec, converted[0]);
          if (fromSpec) return fromSpec;
        }
        if (converted.length === 1 && typeof converted[0] === "object") return converted[0];
        if (converted.length > 1) return { component: "Stack", props: { direction: "column", gap: "4" }, children: converted };
      }
    } catch {
      // hooks, or something else only React can run — fall through
    }
  }
  // 2. The design system's own composition, built on its own (an example that needs hooks).
  if (info?.defaultSpec?.children?.length) {
    const fromSpec = fromDefaultSpec(info.defaultSpec, null);
    if (fromSpec) return fromSpec;
  }
  // 3. A hand-written composition for a compound family.
  const parts = getFamilyParts(name);
  const composition: Composition | undefined = parts ? parts.map((p) => findComposition(p)).find(Boolean) : findComposition(name);
  if (composition) return compositionNode(composition.root);
  // 4. The component itself; a compound family that isn't a component is placed as its root.
  const component = getComponent(name) ? name : parts?.find((p) => /Root$/.test(p)) ?? name;
  return { component, ...(DEFAULT_TEXT[component] ? { children: DEFAULT_TEXT[component] } : {}) };
}
