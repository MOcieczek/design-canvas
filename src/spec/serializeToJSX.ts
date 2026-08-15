import { getRepoLabel, listComponentNames } from "../ds/registry";
import { collectUnknownComponents } from "./renderSpec";
import type { Spec, SpecNode } from "./types";

function toPascalCase(input: string): string {
  const words = input.match(/[A-Za-z0-9]+/g) ?? ["Screen"];
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

function serializeProps(props: Record<string, unknown> | undefined): string {
  if (!props) return "";
  const entries = Object.entries(props);
  if (entries.length === 0) return "";
  return (
    " " +
    entries
      .map(([key, value]) => {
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

  const childLines = node.children.map((child) => serializeNode(child, indent + 1)).join("\n");
  return `${pad}${openTag}>\n${childLines}\n${pad}</${node.component}>`;
}

function collectComponentNames(node: SpecNode, found: Set<string> = new Set()): Set<string> {
  found.add(node.component);
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectComponentNames(child, found);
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
  // There's no npm package to import from anymore (components render from a
  // real clone via direct file paths, not a package) — this import specifier
  // is a placeholder that won't resolve in a real app as-is. Fixing that
  // properly is follow-up work for the App-role side of this loop.
  const importSource = getRepoLabel();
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
