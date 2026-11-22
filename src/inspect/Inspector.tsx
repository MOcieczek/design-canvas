import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  getComponent,
  getFamilyOf,
  ICON_PREFIX,
  listComponentNames,
  listIconNames,
  loadComponentInfo,
  type ComponentInfo,
  type PropSpec,
} from "../ds/registry";
import { canRedo, canUndo, commitRoot, redo, undo } from "../spec/store";
import { getNode, parsePath, pathKey, removeNode, replaceComponent, setChildText, setProp, setSketch, setText, type NodePath } from "../spec/ops";
import { isSlotProp, type Spec, type SpecNode } from "../spec/types";
import { useSelection } from "../state/selection";
import { PanelShell } from "./PanelShell";
import { DsSelect } from "../components/DsSelect";
import { Row, Section } from "./controls";
import { StyleSection } from "./StyleSection";
import { OtherProps } from "./OtherProps";
import { afterVariantChange, findPart, ownerOf } from "./variants";
import {
  Button,
  Icon,
  PopoverPopup,
  PopoverPortal,
  PopoverPositioner,
  PopoverRoot,
  Search,
  Stack,
  Switch,
  Text,
  TextField,
} from "../ui";

const DEFAULT = "__default__";

const displayName = (component: string) => component.replace(ICON_PREFIX, "");

// ───────────────────────── Option lists ─────────────────────────

/** Everything a node can be swapped for: the design system's components,
 * most similar first (by how many props they share with the current one). */
let allInfo: Promise<Map<string, ComponentInfo | null>> | null = null;
function loadAllInfo() {
  allInfo ??= Promise.all(listComponentNames().map(async (n) => [n, await loadComponentInfo(n)] as const)).then((entries) => new Map(entries));
  return allInfo;
}

function similarity(a: ComponentInfo | null | undefined, b: ComponentInfo | null | undefined): number {
  if (!a || !b) return 0;
  const names = new Set(a.props.map((p) => p.name));
  const shared = b.props.filter((p) => names.has(p.name)).length;
  return shared / Math.max(1, new Set([...names, ...b.props.map((p) => p.name)]).size);
}

// ───────────────────────── Small controls ─────────────────────────

function Choice({ value, options, onChange, label }: { value: string; options: string[]; onChange: (value: string) => void; label: string }) {
  const items = [{ label: "Default", value: DEFAULT }, ...options.map((o) => ({ label: o, value: o }))];
  return <DsSelect block items={items} value={value || DEFAULT} onValueChange={(v) => onChange(v === DEFAULT ? "" : v)} label={label} />;
}

/** An icon-only history action (undo / redo). */
function HistoryButton({ icon, label, disabled, onClick }: { icon: string; label: string; disabled: boolean; onClick: () => void }) {
  const Glyph = getComponent(`${ICON_PREFIX}${icon}`);
  return (
    <Button icon label={label} variant="ghost" size="sm" disabled={disabled} onClick={onClick}>
      {Glyph ? <Glyph /> : label}
    </Button>
  );
}

/**
 * Pick an icon from the design system's own icon library. Nothing is listed
 * until you start typing: the matches then open in a popover under the search
 * field, and choosing one closes it.
 */
function IconPicker({ current, onPick }: { current?: string; onPick: (icon: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const names = useMemo(() => listIconNames(), []);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // Best matches first: names starting with the query, then any that contain it.
    const rank = (n: string) => (displayName(n).toLowerCase().startsWith(q) ? 0 : 1);
    return names
      .filter((n) => displayName(n).toLowerCase().includes(q))
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      .slice(0, 40);
  }, [names, query]);

  const pick = (name: string) => {
    onPick(name);
    setQuery("");
    setOpen(false);
  };

  return (
    <Stack gap="5">
      <div ref={setAnchor}>
        <Search
          label="Search icons"
          placeholder={`Search ${names.length} icons`}
          value={query}
          onChange={(e: { target: { value: string } }) => {
            setQuery(e.target.value);
            setOpen(e.target.value.trim().length > 0);
          }}
        />
      </div>
      <PopoverRoot
        open={open}
        onOpenChange={(next: boolean, details?: { reason?: string }) => {
          // Clicking back into the search field isn't "outside"; only Esc closes it.
          if (!next && details?.reason === "outside-press") return;
          setOpen(next);
        }}
      >
        <PopoverPortal>
          <PopoverPositioner anchor={anchor} side="bottom" align="start" sideOffset={8}>
            <PopoverPopup initialFocus={false} aria-label="Matching icons" style={{ width: anchor?.offsetWidth ?? 280 }}>
              <Stack gap="1" style={{ maxHeight: 280, overflowY: "auto" }}>
                {results.map((name) => {
                  const Glyph = getComponent(name)!;
                  return (
                    <Button key={name} variant={name === current ? "secondary" : "ghost"} size="sm" onClick={() => pick(name)} style={{ justifyContent: "flex-start", gap: "var(--sk-space-4, 8px)" }}>
                      <Icon size="sm">
                        <Glyph />
                      </Icon>
                      {displayName(name)}
                    </Button>
                  );
                })}
                {results.length === 0 && query.trim() !== "" && (
                  <Text size="sm" variant="muted" style={{ padding: "var(--sk-space-4, 8px)" }}>
                    No icons match.
                  </Text>
                )}
              </Stack>
            </PopoverPopup>
          </PopoverPositioner>
        </PopoverPortal>
      </PopoverRoot>
    </Stack>
  );
}

/**
 * Where the selected component sits, as a tree like a folder structure: its
 * ancestors from the root, each one level in from the last, then the component
 * itself and what's inside it. Pick any row to select it.
 */
const ROW_HEIGHT = 32;
const VISIBLE_ROWS = 4;

function LayerTree({ spec, path, onSelect }: { spec: Spec; path: NodePath; onSelect: (path: NodePath) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Only a few levels are shown: a deeper stack scrolls, kept at the selected component (the
  // outer levels are above it).
  useLayoutEffect(() => {
    const el = box.current;
    const current = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && current) el.scrollTop = Math.max(0, current.offsetTop + current.offsetHeight - el.clientHeight);
  });
  type Row = { path: NodePath; depth: number; label: string; expandable: boolean; open: boolean; current: boolean };
  const rows: Row[] = [];
  const childrenOf = (n: SpecNode, at: NodePath): { path: NodePath; node: SpecNode; slot?: string }[] => {
    const out: { path: NodePath; node: SpecNode; slot?: string }[] = [];
    if (Array.isArray(n.children)) n.children.forEach((c, i) => typeof c === "object" && out.push({ path: [...at, i], node: c }));
    for (const [name, value] of Object.entries(n.props ?? {})) if (isSlotProp(value)) out.push({ path: [...at, name], node: value.$node, slot: name });
    return out;
  };
  for (let i = 0; i <= path.length; i++) {
    const at = path.slice(0, i);
    const n = getNode(spec.root, at);
    if (!n) continue;
    const kids = childrenOf(n, at);
    rows.push({ path: at, depth: i, label: displayName(n.component), expandable: kids.length > 0, open: kids.length > 0, current: i === path.length });
  }
  const self = getNode(spec.root, path);
  if (self) {
    for (const kid of childrenOf(self, path).slice(0, 24)) {
      const grandKids = childrenOf(kid.node, kid.path);
      rows.push({
        path: kid.path,
        depth: path.length + 1,
        label: `${kid.slot ? `${kid.slot}: ` : ""}${displayName(kid.node.component)}`,
        expandable: grandKids.length > 0,
        open: false,
        current: false,
      });
    }
  }
  const Down = getComponent(`${ICON_PREFIX}NavArrowDown`);
  const Right = getComponent(`${ICON_PREFIX}NavArrowRight`);
  return (
    <div ref={box} style={{ maxHeight: ROW_HEIGHT * VISIBLE_ROWS, overflowY: "auto" }}>
    <Stack gap="0" role="tree" aria-label="Component tree">
      {rows.map((row) => {
        const Chevron = row.expandable ? (row.open ? Down : Right) : undefined;
        return (
          <Button
            key={pathKey(row.path) + row.label}
            variant={row.current ? "secondary" : "ghost"}
            size="sm"
            role="treeitem"
            aria-selected={row.current}
            aria-level={row.depth + 1}
            onClick={() => onSelect(row.path)}
            style={{
              justifyContent: "flex-start",
              gap: "var(--sk-space-3, 6px)",
              // The tree sits on grey: the selected row is lifted onto the surface colour.
              ...(row.current ? { background: "var(--sk-color-surface)" } : {}),
              marginLeft: `calc(${row.depth} * var(--sk-space-6, 16px))`,
              width: `calc(100% - ${row.depth} * var(--sk-space-6, 16px))`,
            }}
          >
            <span style={{ display: "inline-flex", width: 16, height: 16, flexShrink: 0 }}>{Chevron ? <Chevron width="100%" height="100%" /> : null}</span>
            {row.label}
          </Button>
        );
      })}
    </Stack>
    </div>
  );
}

// ───────────────────────── The panel ─────────────────────────

export function Inspector({ specs }: { specs: Spec[] }) {
  const { selectedNode, setSelectedNode } = useSelection();
  const spec = specs.find((s) => s.id === selectedNode?.specId);
  const path: NodePath = selectedNode ? parsePath(selectedNode.path) : [];
  const node = spec && selectedNode ? getNode(spec.root, path) : undefined;

  const [info, setInfo] = useState<ComponentInfo | null>(null);
  const [similar, setSimilar] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setNotice(null);
    setInfo(null);
    setSimilar([]);
    if (!node || node.component.startsWith(ICON_PREFIX)) return;
    let cancelled = false;
    (async () => {
      const [mine, all] = await Promise.all([loadComponentInfo(node.component), loadAllInfo()]);
      if (cancelled) return;
      setInfo(mine);
      // A part of some OTHER compound family (DrawerBackdrop for a Button) isn't a
      // sensible swap: such parts sort last, after standalone components and
      // parts of this node's own family.
      const mineFamily = getFamilyOf(node.component);
      const fits = (n: string) => !getFamilyOf(n) || getFamilyOf(n) === mineFamily;
      const ranked = listComponentNames()
        .filter((n) => n !== node.component)
        .map((n) => ({ n, score: fits(n) ? similarity(mine, all.get(n)) : -1 }))
        .sort((a, b) => b.score - a.score || a.n.localeCompare(b.n));
      setSimilar(ranked.map((x) => x.n));
    })();
    return () => {
      cancelled = true;
    };
  }, [node?.component]);

  const edit = (next: SpecNode) => spec && commitRoot(spec.id, next);

  async function swapTo(component: string) {
    if (!spec || !node) return;
    const target = await loadComponentInfo(component);
    const dropped: string[] = [];
    const next = replaceComponent(spec.root, path, component, (name, value) => {
      // Layout, accessibility and element slots always carry over; a prop is
      // kept only if the new component declares it (and accepts the value).
      if (name === "style" || name.startsWith("aria-") || name.startsWith("data-") || isSlotProp(value)) return true;
      const declared = target?.props.find((p) => p.name === name);
      const ok = Boolean(declared && (declared.kind !== "enum" || declared.options.includes(String(value))));
      if (!ok) dropped.push(name);
      return ok;
    });
    setNotice(dropped.length > 0 ? `Swapped. Dropped ${dropped.join(", ")} — ${displayName(component)} doesn't take ${dropped.length === 1 ? "it" : "them"}.` : "Swapped.");
    edit(next);
  }

  /** Where an option is set: the part its description names ("Drawer.Popup's `variant`"), found
   * from the selection (itself, above it, or inside it); else the compound component's Root for a
   * part, else the node itself. */
  function targetFor(name: string): NodePath | null {
    if (!spec || !node) return null;
    const owner = ownerOf(info, name);
    return owner ? findPart(spec.root, path, owner) : optionsPath;
  }

  function renderProp(p: PropSpec) {
    if (!spec || !node) return null;
    const target = targetFor(p.name);
    if (!target) return null; // the part that takes this option isn't in this component
    const targetNode = getNode(spec.root, target);
    const value = targetNode?.props?.[p.name];
    // Sets the option on its part, plus whatever the design system's rules tie to it (a floating
    // drawer has no backdrop), and keeps the selection on the same component.
    const apply = (v: unknown) => {
      let next = setProp(spec.root, target, p.name, v);
      next = afterVariantChange(next, target, p.name, v);
      edit(next);
      if (next !== spec.root && targetNode) {
        const keep = findPart(next, target.slice(0, -1), targetNode.component);
        if (keep && pathKey(keep) !== pathKey(path)) setSelectedNode({ specId: spec.id, path: pathKey(keep) });
      }
    };
    if (p.kind === "enum")
      return (
        <Row key={p.name} label={p.name}>
          <Choice label={p.name} value={value === undefined ? "" : String(value)} options={p.options} onChange={(v) => apply(v === "" ? undefined : coerce(v, p.options))} />
        </Row>
      );
    if (p.kind === "boolean")
      return (
        <Row key={p.name} label={p.name}>
          <Switch checked={Boolean(value)} onCheckedChange={(on: boolean) => apply(on ? true : undefined)} aria-label={p.name} />
        </Row>
      );
    if (p.kind === "text")
      return (
        <Row key={p.name} label={p.name}>
          <TextField aria-label={p.name} value={typeof value === "string" ? value : ""} onChange={(e: { target: { value: string } }) => apply(e.target.value)} />
        </Row>
      );
    // slot: an icon
    const slotNode = isSlotProp(value) ? value.$node : undefined;
    return (
      <Row key={p.name} label={p.name}>
        {slotNode ? (
          <Stack direction="row" gap="3" align="center">
            <Button variant="outline" size="sm" onClick={() => setSelectedNode({ specId: spec.id, path: [...target, p.name].join(".") })}>
              {displayName(slotNode.component)}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => edit(removeNode(spec.root, [...target, p.name]))}>
              Remove
            </Button>
          </Stack>
        ) : (
          <Button variant="outline" size="sm" onClick={() => edit(setProp(spec.root, target, p.name, { $node: { component: ICON_PREFIX + "Plus" } }))}>
            Add icon
          </Button>
        )}
      </Row>
    );
  }

  const isIcon = node?.component.startsWith(ICON_PREFIX);
  const isRoot = path.length === 0;

  // Where the design system's options live: on the nearest ancestor Root of the same compound
  // family when this node is one of its parts, else on the node itself.
  let optionsPath = path;
  if (spec && node && !/Root$/.test(node.component)) {
    const family = getFamilyOf(node.component);
    for (let at = path.slice(0, -1); family && at.length >= 0; at = at.slice(0, -1)) {
      const ancestor = getNode(spec.root, at);
      if (ancestor && getFamilyOf(ancestor.component) === family && /Root$/.test(ancestor.component)) {
        optionsPath = at;
        break;
      }
      if (at.length === 0) break;
    }
  }
    // Which other parts take this component's options (shown in the section title).
  const otherOwners = spec && node && info
    ? [...new Set(info.props.map((p) => targetFor(p.name)).filter((t): t is NodePath => !!t && pathKey(t) !== pathKey(path)).map((t) => displayName(getNode(spec.root, t)!.component)))]
    : [];
  const ownOptions = new Set(spec && node && info ? info.props.filter((p) => { const t = targetFor(p.name); return t && pathKey(t) === pathKey(path); }).map((p) => p.name) : []);

  // Nothing selected, nothing to show: the panel exists only while a component
  // is selected (clicking the canvas, Esc, or deleting it closes it).
  if (!selectedNode || !node || !spec) return null;

  const TrashGlyph = getComponent(`${ICON_PREFIX}Trash`);
  const style = (node.props?.style ?? {}) as Record<string, unknown>;
  const stringChildren = Array.isArray(node.children) ? node.children.map((c, i) => ({ c, i })).filter((x): x is { c: string; i: number } => typeof x.c === "string") : [];

  return (
    <PanelShell
      title={displayName(node.component)}
      actions={
        <>
          <HistoryButton icon="Undo" label="Undo" disabled={!canUndo(spec.id)} onClick={() => undo(spec.id)} />
          <HistoryButton icon="Redo" label="Redo" disabled={!canRedo(spec.id)} onClick={() => redo(spec.id)} />
          <Button
            icon
            label={isRoot ? "The frame's root can't be deleted" : `Delete ${displayName(node.component)}`}
            variant="ghost"
            size="sm"
            disabled={isRoot}
            onClick={() => {
              edit(removeNode(spec.root, path));
              setSelectedNode(null);
            }}
          >
            {TrashGlyph ? <TrashGlyph /> : "Delete"}
          </Button>
        </>
      }
    >
      {!isIcon && info?.description && (
        <Section title="Description" defaultOpen={false}>
          <Text size="sm" variant="muted">
            {info.description}
          </Text>
        </Section>
      )}

      <Section title="Position">
        <div style={{ background: "var(--sk-color-surface-subtle)", borderRadius: "var(--sk-radius-lg)", padding: "var(--sk-space-2)" }}>
          <LayerTree spec={spec} path={path} onSelect={(p) => setSelectedNode({ specId: spec.id, path: pathKey(p) })} />
        </div>
      </Section>

      <>
        <Stack gap="4">
          {isIcon ? (
            <Row label="Icon">
              <IconPicker current={node.component} onPick={(name) => edit(replaceComponent(spec.root, path, name, () => false))} />
            </Row>
          ) : (
            <Stack gap="3">
              <Row label="Component">
                <SwapSelect current={node.component} options={similar} onPick={swapTo} />
              </Row>
              {notice && (
                <Text size="xs" variant="muted">
                  {notice}
                </Text>
              )}
            </Stack>
          )}

          {!isIcon && typeof node.children === "string" && (
            <Row label="Text">
              <TextField aria-label="Text" value={node.children} onChange={(e: { target: { value: string } }) => edit(setText(spec.root, path, e.target.value))} />
            </Row>
          )}
          {!isIcon &&
            stringChildren.map(({ c, i }, n) => (
              <Row key={i} label={stringChildren.length > 1 ? `Text ${n + 1}` : "Text"}>
                <TextField aria-label={`Text ${n + 1}`} value={c} onChange={(e: { target: { value: string } }) => edit(setChildText(spec.root, path, i, e.target.value))} />
              </Row>
            ))}
        </Stack>

          {!isIcon && info && info.props.length > 0 && (
            <Section title={otherOwners.length > 0 ? `Options · ${otherOwners.join(", ")}` : "Options"}>
              <Stack gap="4">{info.props.map(renderProp)}</Stack>
            </Section>
          )}
          {!isIcon && <OtherProps props={node.props} known={ownOptions} onChange={(name, value) => edit(setProp(spec.root, path, name, value))} />}
          <StyleSection specId={spec.id} path={pathKey(path)} component={node.component} style={style} onChange={(next) => edit(setProp(spec.root, path, "style", next))} />
          {!node.sketch && (
            <Section title="Size">
              <Stack gap="4">
                {(["width", "height"] as const).map((dim) => (
                  <Row key={dim} label={dim === "width" ? "Width" : "Height"}>
                    <TextField
                      aria-label={dim}
                      placeholder="Auto"
                      value={style[dim] === undefined ? "" : String(style[dim])}
                      onChange={(e: { target: { value: string } }) => {
                        const v = e.target.value.trim();
                        // A bare number is pixels; anything else (100%, 20rem) is kept as typed.
                        const n = Number(v);
                        const next = { ...style };
                        if (v === "") delete next[dim];
                        else next[dim] = Number.isFinite(n) ? n : v;
                        edit(setProp(spec.root, path, "style", Object.keys(next).length > 0 ? next : undefined));
                      }}
                    />
                  </Row>
                ))}
              </Stack>
            </Section>
          )}
          {node.sketch && (
            <Section title="Size on the sketch">
              <Stack gap="4">
                {(["width", "height"] as const).map((dim) => (
                  <Row key={dim} label={dim === "width" ? "Width" : "Height"}>
                    <TextField
                      aria-label={dim}
                      inputMode="numeric"
                      placeholder="Auto"
                      value={node.sketch?.[dim] !== undefined ? String(node.sketch[dim]) : ""}
                      onChange={(e: { target: { value: string } }) => {
                        const v = e.target.value.trim();
                        const n = Number(v);
                        edit(setSketch(spec.root, path, { [dim]: v === "" || !Number.isFinite(n) || n <= 0 ? undefined : Math.round(n) }));
                      }}
                    />
                  </Row>
                ))}
              </Stack>
            </Section>
          )}
      </>
    </PanelShell>
  );
}

/** The Component dropdown: current first, then the rest by similarity. */
function SwapSelect({ current, options, onPick }: { current: string; options: string[]; onPick: (name: string) => void }) {
  const items = [current, ...options].map((n) => ({ label: n, value: n }));
  return <DsSelect block items={items} value={current} onValueChange={(v) => v !== current && onPick(v)} label="Swap component" />;
}

/** A numeric-looking enum value stays a string except where the meta lists
 * plain numbers — props are written exactly as the meta spells them. */
function coerce(value: string, _options: string[]): string {
  return value;
}
