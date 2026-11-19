import type { Spec } from "../spec/types";
import { addSpecs } from "../spec/store";
import { resolveShowcase } from "./resolve";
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
