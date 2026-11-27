import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { getComponent, ICON_PREFIX, listNavItems, loadComponentInfo, loadExamples } from "../ds/registry";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Button, Chip, Scroll, Search, Separator, Stack, Text } from "../ui";
import { createBlankScreen, commitRoot, getSpecs } from "../spec/store";
import { addSketchNode } from "../spec/ops";
import { useSelection } from "../state/selection";
import { DEFAULT_TEXT, nodeForComponent, pickDefaultExample } from "./exampleToSpec";
import { startPaletteDrag, usePaletteDrag } from "./drag";

/** Components whose examples open a popup by default: shown as an icon, never rendered live. */
const OVERLAYS = new Set(["Modal", "Drawer", "Popover", "Toast", "Tooltip"]);
const OVERLAY_ICON: Record<string, string> = { Modal: "Square", Drawer: "SidebarCollapse", Popover: "ChatBubble", Toast: "Bell", Tooltip: "InfoCircle" };

// ───────────────────────── Thumbnails ─────────────────────────

/**
 * The design system's own default example, rendered small inside the tile and
 * scaled down to fit. Rendered only once the tile scrolls into view, and never
 * interactive.
 */
function Thumbnail({ name }: { name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [Example, setExample] = useState<ComponentType | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && (setVisible(true), io.disconnect()), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || OVERLAYS.has(name)) return;
    // A plain text component shows as itself with its default text: the default
    // variant, rather than the example that lays every variant side by side.
    const Direct = getComponent(name);
    if (Direct && DEFAULT_TEXT[name]) {
      setExample(() => () => <Direct>{DEFAULT_TEXT[name]}</Direct>);
      return;
    }
    let cancelled = false;
    Promise.all([loadExamples(name) ?? Promise.resolve([]), loadComponentInfo(name)])
      .then(([list, info]) => {
        if (cancelled) return;
        // The design system names the example that shows a component's default look,
        // unless that one lays several variants or sizes side by side.
        const wanted = info?.thumbnailExample?.toLowerCase();
        const named = wanted ? list.find((e) => e.label.replace(/\s/g, "").toLowerCase() === wanted) : undefined;
        const pick = named && pickDefaultExample([named]) ? named : pickDefaultExample(list);
        if (pick) {
          setExample(() => pick.Component as ComponentType);
        } else if (Direct) {
          // No single-instance example: the component itself, as the design system defaults it.
          setExample(() => () => <Direct />);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible, name]);

  // Fit whatever the example renders into the tile (never scaled up).
  useLayoutEffect(() => {
    const outer = box.current;
    const content = inner.current;
    if (!outer || !content || !Example) return;
    const fit = () => {
      if (!outer.clientWidth) return; // hidden by the panel's search
      const w = content.scrollWidth || 1;
      const h = content.scrollHeight || 1;
      setScale(Math.min(1, (outer.clientWidth - 16) / w, (outer.clientHeight - 16) / h));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(content);
    return () => ro.disconnect();
  }, [Example]);

  const Fallback = OVERLAYS.has(name) ? getComponent(`${ICON_PREFIX}${OVERLAY_ICON[name] ?? "Square"}`) : undefined;

  return (
    <div
      ref={box}
      aria-hidden="true"
      style={{
        position: "relative",
        height: 104,
        overflow: "hidden",
        borderRadius: "var(--sk-radius-xl, 12px)",
        background: "var(--color-ink-100)",
        pointerEvents: "none",
      }}
    >
      {Example ? (
        <div style={{ position: "absolute", left: "50%", top: "50%", width: "max-content", transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: "center center" }}>
          <div ref={inner} style={{ display: "inline-block", maxWidth: 560 }}>
            <ErrorBoundary fallback={() => null}>
              <Example />
            </ErrorBoundary>
          </div>
        </div>
      ) : Fallback ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--color-ink-400)" }}>
          <span style={{ width: 28, height: 28, display: "inline-flex" }}>
            <Fallback width="100%" height="100%" />
          </span>
        </div>
      ) : null}
    </div>
  );
}

// ───────────────────────── The panel ─────────────────────────

/** The drag in progress, as a chip that follows the pointer. */
export function PaletteGhost() {
  const drag = usePaletteDrag();
  if (!drag) return null;
  return (
    <div style={{ position: "fixed", left: drag.x + 12, top: drag.y + 12, zIndex: 100, pointerEvents: "none", opacity: drag.overFrame ? 1 : 0.6 }}>
      <Chip selected>{drag.name}</Chip>
    </div>
  );
}

export function ComponentPanel() {
  const names = listNavItems();
  const [query, setQuery] = useState("");
  // Spaces don't count, so "date picker" finds DatePicker.
  const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  const matches = new Set(names.filter((name) => squash(name).includes(squash(query))));
  // A new search starts at the top. The scroll area only measures again on a scroll, so tell it
  // of one even if it was already there, or its scrollbar keeps the old list's length.
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = list.current?.closest('[data-slot="scroll-area-viewport"]');
    if (!viewport) return;
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event("scroll"));
  }, [query]);
  const { setFocusRequest, setSelectedNode, setSelectedSpecId } = useSelection();

  const newScreen = async () => {
    const spec = await createBlankScreen();
    setSelectedSpecId(spec.id);
    setFocusRequest(spec.id); // the canvas brings it into view
  };

  const drop = async (name: string, frameId: string, at: { x: number; y: number }) => {
    const spec = getSpecs().find((s) => s.id === frameId);
    if (!spec) return;
    const node = await nodeForComponent(name);
    const latest = getSpecs().find((s) => s.id === frameId) ?? spec;
    const { root, path } = addSketchNode(latest.root, node, at);
    commitRoot(frameId, root);
    setSelectedSpecId(frameId);
    setSelectedNode({ specId: frameId, path: path.join(".") });
  };

  return (
    <aside
      className="absolute z-30 flex flex-col overflow-hidden"
      style={{
        top: "calc(3rem + var(--sk-space-4, 8px))",
        left: "var(--sk-space-6, 16px)",
        bottom: "var(--sk-space-6, 16px)",
        width: 304,
        background: "var(--color-surface)",
        borderRadius: "var(--radius-panel)",
        boxShadow: "var(--shadow-panel)",
      }}
      data-canvas-ignore-wheel=""
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div style={{ padding: "var(--sk-space-6, 16px)" }}>
        <Button variant="secondary" size="lg" onClick={newScreen} style={{ width: "100%" }}>
          New screen
        </Button>
      </div>
      <Separator />
      <div style={{ padding: "var(--sk-space-6, 16px)" }}>
        <Search label="Search components" placeholder="Search components" value={query} onChange={(e: { target: { value: string } }) => setQuery(e.target.value)} />
      </div>
      <div className="flex-1 min-h-0">
        <Scroll>
          {matches.size === 0 && (
            <Text size="sm" variant="muted" style={{ display: "block", textAlign: "center", padding: "0 var(--sk-space-6, 16px)" }}>
              No components match
            </Text>
          )}
          <div
            ref={list}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "var(--sk-space-6, 16px) var(--sk-space-5, 12px)",
              padding: "0 var(--sk-space-6, 16px) var(--sk-space-6, 16px)",
            }}
          >
            {names.map((name) => (
              <Stack
                key={name}
                gap="4"
                draggable={false}
                onDragStart={(e: React.DragEvent) => e.preventDefault()}
                onPointerDown={(e: React.PointerEvent) => {
                  e.preventDefault(); // no text selection, no native drag — the pointer is tracked by hand
                  startPaletteDrag(name, e, drop);
                }}
                // Hidden, not unmounted, so a tile's preview isn't rebuilt as you type.
                style={{ cursor: "grab", userSelect: "none", touchAction: "none", display: matches.has(name) ? undefined : "none" }}
              >
                <Thumbnail name={name} />
                <Text size="sm" variant="muted" style={{ textAlign: "center" }}>
                  {name}
                </Text>
              </Stack>
            ))}
          </div>
        </Scroll>
      </div>
    </aside>
  );
}
