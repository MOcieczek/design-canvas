import { createContext, useContext } from "react";

/** The element a spec is rendered into (its artboard on the canvas). A prop
 * written `{ "$frame": true }` resolves to it — that's how a real overlay
 * (a Drawer, a Modal) can portal INTO its frame instead of onto the page, so
 * it opens where the screen shows it and not over the whole canvas. */
export const FrameContext = createContext<HTMLElement | null>(null);

export function useFrameElement(): HTMLElement | null {
  return useContext(FrameContext);
}

export type FrameProp = { $frame: true };

export function isFrameProp(value: unknown): value is FrameProp {
  return typeof value === "object" && value !== null && "$frame" in value && Object.keys(value).length === 1;
}
