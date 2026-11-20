import { Children, cloneElement, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { nameOfComponent } from "../ds/registry";

/**
 * Components that only appear on interaction (Modal, Drawer, Popover, Tooltip)
 * are shown as they look open: the example's element tree is taken, every
 * disclosure root is held open, and every portal is pointed at a stage on the
 * page instead of the document body. The stage is a transformed box, so the
 * popup's fixed positioning is relative to it and the popup stays inside the
 * page, where it can be inspected like anything else.
 */

const noop = () => {};

type Result = { node: ReactNode; portal: boolean; opaque: boolean; declared: boolean };

/**
 * Walks an element tree. A component that isn't from the design system (an
 * example's own helper) is expanded by calling it; one that can't be called
 * plainly (it uses hooks) makes the tree `opaque`: its popup can't be held open, so the
 * trigger is pressed once instead.
 * With a `stage`, portals get it as their container and roots are held open.
 */
function transform(node: ReactNode, stage: HTMLElement | null): Result {
  if (Array.isArray(node)) {
    const parts = node.map((n) => transform(n, stage));
    return {
      node: parts.map((p, i) => (isValidElement(p.node) ? cloneElement(p.node, { key: i }) : p.node)),
      portal: parts.some((p) => p.portal),
      opaque: parts.some((p) => p.opaque),
      declared: parts.some((p) => p.declared),
    };
  }
  if (!isValidElement(node)) return { node, portal: false, opaque: false, declared: false };

  const type = node.type as unknown;
  const name = typeof type === "string" || typeof type === "symbol" ? null : nameOfComponent(type);
  if (typeof type === "function" && !name) {
    try {
      return transform((type as (p: unknown) => ReactNode)(node.props), stage);
    } catch {
      return { node, portal: false, opaque: true, declared: false };
    }
  }

  const props = node.props as Record<string, unknown>;
  const kids = props.children === undefined ? null : transform(Children.toArray(props.children as ReactNode), stage);
  let portal = kids?.portal ?? false;
  const next: Record<string, unknown> = {};

  if (name && /Portal$/.test(name)) {
    portal = true;
    if (stage) next.container = stage;
  }
  // A root whose subtree has a portal is the disclosure: held open, never dismissed, never modal.
  if (name && /Root$/.test(name) && kids?.portal && stage) {
    if ("defaultOpen" in props) {
      next.defaultOpen = undefined;
      next.modal = false;
    }
    next.open = true;
    next.onOpenChange = noop;
  }
  return {
    node: kids ? cloneElement(node, next, ...(kids.node as ReactNode[])) : cloneElement(node, next),
    portal,
    opaque: kids?.opaque ?? false,
    // The design system's own example opens it by default.
    declared: Boolean(props.defaultOpen || props.open) || (kids?.declared ?? false),
  };
}

/**
 * `build` produces the component's element tree (called once, outside of
 * rendering, so a hook-using example fails cleanly and falls back). If the tree
 * has a portal it is shown open in a stage; otherwise `fallback` is shown.
 * `onlyIfOpenByDefault`: stage only an example that the design system opens by default.
 */
export function OverlayStage({ id, build, fallback, onlyIfOpenByDefault }: { id: string; build: () => ReactNode; fallback: ReactNode; onlyIfOpenByDefault?: boolean }) {
  const [stage, setStage] = useState<HTMLElement | null>(null);
  // undefined: not looked at yet; null: not an overlay. `act`: the tree uses hooks, so what makes it
  // appear (a trigger that adds a toast) has to be pressed once, as a visitor would.
  const [raw, setRaw] = useState<{ tree: ReactNode; act: boolean } | null | undefined>(undefined);
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    try {
      const tree = buildRef.current();
      const scanned = transform(tree, null);
      // An example that doesn't open by default (a Select's list) positions its popup against the
      // viewport, which a stage can't hold: it is shown as the design system shows it, closed.
      const stageIt = scanned.portal && (scanned.opaque || scanned.declared || !onlyIfOpenByDefault);
      setRaw(stageIt ? { tree, act: scanned.opaque } : null);
    } catch {
      setRaw(null);
    }
  }, [id]);

  useEffect(() => {
    if (!stage || !raw?.act) return;
    const timer = window.setTimeout(() => stage.querySelector<HTMLButtonElement>("button")?.click(), 150);
    return () => window.clearTimeout(timer);
  }, [stage, raw]);

  if (raw === undefined) return null;
  if (raw === null) return <>{fallback}</>;
  return (
    <div
      ref={setStage}
      style={{
        position: "relative",
        transform: "translateZ(0)",
        width: 720,
        maxWidth: "100%",
        height: 440,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "var(--sk-radius-xxl, 16px)",
        border: "1px solid var(--sk-color-border-subtle)",
        background: "var(--sk-color-bg-subtle)",
      }}
    >
      {stage && transform(raw.tree, stage).node}
    </div>
  );
}
