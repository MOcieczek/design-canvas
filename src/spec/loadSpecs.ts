import type { Spec } from "./types";

// ./specs/ at the project root IS the canvas state — authored/edited as files.
const modules = import.meta.glob<{ default: Spec }>("/specs/*.json", { eager: true });

export function loadSpecs(): Spec[] {
  return Object.values(modules)
    .map((m) => m.default)
    .sort((a, b) => a.name.localeCompare(b.name));
}
