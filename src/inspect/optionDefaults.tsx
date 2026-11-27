import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { getComponent } from "../ds/registry";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { isSlotProp } from "../spec/types";

/**
 * What a component uses for an option that isn't set. A design system reflects an option on its
 * element (`size` as `data-size`), so the component is drawn once, out of sight, without it, and
 * asked. The answer is the value, `""` when the component uses none (a Thumbnail's colour), or
 * undefined when it can't be told (the option isn't reflected, or the part can't draw alone).
 */
export type OptionDefault = string | undefined;

export type OptionQuery = { key: string; component: string; props: Record<string, unknown> | undefined; name: string; options: string[] };

const PROBE = "data-option-probe";
const known = new Map<string, OptionDefault>();

/** The component alone (no children, so nothing opens or loads), as it draws with these props. */
function draw(component: string, props: Record<string, unknown>): Element | null {
  const Component = getComponent(component);
  if (!Component) return null;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.inert = true;
  host.style.cssText = "position:fixed;left:-10000px;top:0;visibility:hidden";
  document.body.appendChild(host);
  const root = createRoot(host, { onCaughtError: () => {} });
  try {
    flushSync(() =>
      root.render(
        <ErrorBoundary fallback={() => null}>
          <Component {...props} {...{ [PROBE]: "" }} />
        </ErrorBoundary>,
      ),
    );
    return host.querySelector(`[${PROBE}]`)?.cloneNode(false) as Element | null;
  } catch {
    return null;
  } finally {
    root.unmount();
    host.remove();
  }
}

function ask({ component, props, name, options }: OptionQuery): OptionDefault {
  const rest = Object.fromEntries(Object.entries(props ?? {}).filter(([key, value]) => key !== name && !isSlotProp(value)));
  const cacheKey = JSON.stringify([component, name, rest]);
  if (known.has(cacheKey)) return known.get(cacheKey);
  const attribute = `data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const bare = draw(component, rest);
  let answer: OptionDefault = bare?.getAttribute(attribute) ?? undefined;
  // Nothing there: "none" only if setting the option does show up, else we simply can't see it.
  if (bare && answer === undefined && options.length > 0 && draw(component, { ...rest, [name]: options[0] })?.getAttribute(attribute) === options[0]) answer = "";
  known.set(cacheKey, answer);
  return answer;
}

export function useOptionDefaults(queries: OptionQuery[]): Record<string, OptionDefault> {
  const [answers, setAnswers] = useState<Record<string, OptionDefault>>({});
  const asked = JSON.stringify(queries);
  useEffect(() => {
    // After this render is done: drawing the probes is a render of its own.
    const timer = window.setTimeout(() => setAnswers(Object.fromEntries((JSON.parse(asked) as OptionQuery[]).map((q) => [q.key, ask(q)]))));
    return () => window.clearTimeout(timer);
  }, [asked]);
  return answers;
}
