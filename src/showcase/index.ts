import type { Spec } from "../spec/types";
import { resolveShowcase } from "./resolve";
import { SHOWCASE_SCREENS } from "./screens";

/** The canvas's built-in screens, resolved for the active design system. */
export function showcaseSpecs(): Spec[] {
  return resolveShowcase(SHOWCASE_SCREENS);
}
