import { getPackageName, listComponentNames } from "../ds/registry";
import { collectUnknownComponents } from "./renderSpec";
import { isFrameProp } from "./frameContext";
import { isSlotProp, type Spec, type SpecNode } from "./types";

function toPascalCase(input: string): string {
  const words = input.match(/[A-Za-z0-9]+/g) ?? ["Screen"];
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

function serializeProps(props: Record<string, unknown> | undefined): string {
  if (!props) return "";
  // `{ $frame }` (portal into the artboard) has no meaning in exported code.
  const entries = Object.entries(props).filter(([, v]) => !isFrameProp(v));
  if (entries.length === 0) return "";
  return (
    " " +
    entries
      .map(([key, value]) => {
        if (isSlotProp(value)) return `${key}={${serializeNode(value.$node, 0)}}`;
        if (value === true) return key;
        if (typeof value === "string") return `${key}=${JSON.stringify(value)}`;
        return `${key}={${JSON.stringify(value)}}`;
      })
      .join(" ")
  );
}

function serializeNode(node: SpecNode, indent: number): string {
  const pad = "  ".repeat(indent);
  const openTag = `<${node.component}${serializeProps(node.props)}`;

  if (node.children == null || (Array.isArray(node.children) && node.children.length === 0)) {
    return `${pad}${openTag} />`;
  }

  if (typeof node.children === "string") {
    return `${pad}${openTag}>${node.children}</${node.component}>`;
  }

  const childLines = node.children.map((child) => (typeof child === "string" ? `${"  ".repeat(indent + 1)}${child}` : serializeNode(child, indent + 1))).join("\n");
  return `${pad}${openTag}>\n${childLines}\n${pad}</${node.component}>`;
}

function collectComponentNames(node: SpecNode, found: Set<string> = new Set()): Set<string> {
  found.add(node.component);
  for (const value of Object.values(node.props ?? {})) {
    if (isSlotProp(value)) collectComponentNames(value.$node, found);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) if (typeof child !== "string") collectComponentNames(child, found);
  }
  return found;
}

/**
 * Spec -> JSX source importing from the resolved design-system package.
 * Refuses to serialize a spec that references anything outside the design
 * system — this is the export-time enforcement of "built only from the
 * design system," matching the render-time guard in renderSpec.
 */
export function serializeSpecToJSX(spec: Spec): string {
  const knownNames = new Set(listComponentNames());
  const unknown = collectUnknownComponents(spec.root, (n) => knownNames.has(n));
  if (unknown.size > 0) {
    throw new Error(
      `Cannot export "${spec.name}": references components not in the design system: ${Array.from(unknown).join(", ")}`,
    );
  }

  const usedNames = Array.from(collectComponentNames(spec.root)).sort();
  // The app imports the design system by its package name (workspace.json
  // designSystem.package), resolved through the app's own link to the same
  // folder the canvas reads — never by a filesystem path.
  const importSource = getPackageName();
  if (!importSource) throw new Error("No design system configured — nothing to import exported components from.");
  const componentName = toPascalCase(spec.name);
  const body = serializeNode(spec.root, 2);

  return [
    `import { ${usedNames.join(", ")} } from "${importSource}";`,
    "",
    `export default function ${componentName}() {`,
    `  return (`,
    body,
    `  );`,
    `}`,
    "",
  ].join("\n");
}

export function specComponentName(spec: Spec): string {
  return toPascalCase(spec.name);
}

export function specFileName(spec: Spec): string {
  return `${toPascalCase(spec.name)}.tsx`;
}
