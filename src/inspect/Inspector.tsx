import { useEffect, useMemo, useState, type ReactNode } from "react";
import type React from "react";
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
import { getNode, parsePath, pathKey, removeNode, replaceComponent, setProp, setSketch, setText, type NodePath } from "../spec/ops";
import { isSlotProp, type Spec, type SpecNode } from "../spec/types";
import { useSelection } from "../state/selection";
import { PanelShell } from "./PanelShell";
import { DsSelect } from "../components/DsSelect";
import { Row, Section } from "./controls";
import { ColourSection } from "./ColourSection";
import { OtherProps } from "./OtherProps";
import {
  Button,
  Chip,
  Icon,
  PopoverPopup,
  PopoverPortal,
  PopoverPositioner,
  PopoverRoot,
  Search,
  Separator,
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
  return <DsSelect items={items} value={value || DEFAULT} onValueChange={(v) => onChange(v === DEFAULT ? "" : v)} label={label} />;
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
function LayerTree({ spec, path, onSelect }: { spec: Spec; path: NodePath; onSelect: (path: NodePath) => void }) {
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
  const [suggested, setSuggested] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setNotice(null);
    setInfo(null);
    setSimilar([]);
    setSuggested([]);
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
      // Only components that genuinely share options are offered as quick swaps.
      setSuggested(ranked.filter((x) => x.score > 0.15).slice(0, 4).map((x) => x.n));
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

  function renderProp(p: PropSpec) {
    if (!spec || !node) return null;
    // Options belong to the component that takes them: for a part of a compound component
    // (a Thumbnail's fallback) that is its root, so they are edited there.
    const path = optionsPath;
    const value = optionsNode?.props?.[p.name];
    if (p.kind === "enum")
      return (
        <Row key={p.name} label={p.name}>
          <Choice label={p.name} value={value === undefined ? "" : String(value)} options={p.options} onChange={(v) => edit(setProp(spec.root, path, p.name, v === "" ? undefined : coerce(v, p.options)))} />
        </Row>
      );
    if (p.kind === "boolean")
      return (
        <Row key={p.name} label={p.name}>
          <Switch checked={Boolean(value)} onCheckedChange={(on: boolean) => edit(setProp(spec.root, path, p.name, on ? true : undefined))} aria-label={p.name} />
        </Row>
      );
    if (p.kind === "text")
      return (
        <TextField
          key={p.name}
          label={p.name}
          value={typeof value === "string" ? value : ""}
          onChange={(e: { target: { value: string } }) => edit(setProp(spec.root, path, p.name, e.target.value))}
        />
      );
    // slot: an icon
    const slotNode = isSlotProp(value) ? value.$node : undefined;
    return (
      <Row key={p.name} label={p.name}>
        {slotNode ? (
          <Stack direction="row" gap="3" align="center">
            <Button variant="outline" size="sm" onClick={() => setSelectedNode({ specId: spec.id, path: [...path, p.name].join(".") })}>
              {displayName(slotNode.component)}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => edit(removeNode(spec.root, [...path, p.name]))}>
              Remove
            </Button>
          </Stack>
        ) : (
          <Button variant="outline" size="sm" onClick={() => edit(setProp(spec.root, path, p.name, { $node: { component: ICON_PREFIX + "Plus" } }))}>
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
  const optionsNode = spec ? getNode(spec.root, optionsPath) : undefined;
  const optionsOnRoot = optionsPath.length !== path.length;

  // Nothing selected, nothing to show: the panel exists only while a component
  // is selected (clicking the canvas, Esc, or deleting it closes it).
  if (!selectedNode || !node || !spec) return null;

  return (
    <PanelShell
      title={`Inspect ${displayName(node.component)}`}
      actions={
        <>
          <HistoryButton icon="Undo" label="Undo" disabled={!canUndo(spec.id)} onClick={() => undo(spec.id)} />
          <HistoryButton icon="Redo" label="Redo" disabled={!canRedo(spec.id)} onClick={() => redo(spec.id)} />
        </>
      }
    >
            {
              <>
                <Section title="Position">
                  <LayerTree spec={spec} path={path} onSelect={(p) => setSelectedNode({ specId: spec.id, path: pathKey(p) })} />
                  {info?.description && (
                    <Text size="xs" variant="muted">
                      {info.description}
                    </Text>
                  )}
                </Section>

                {isIcon ? (
                  <Section title="Icon">
                    <IconPicker current={node.component} onPick={(name) => edit(replaceComponent(spec.root, path, name, () => false))} />
                  </Section>
                ) : (
                  <Section title="Component">
                    <Stack gap="5">
                      <Row label="Swap for">
                        <SwapSelect current={node.component} options={similar} onPick={swapTo} />
                      </Row>
                      {suggested.length > 0 && (
                        <Stack direction="row" gap="2" wrap>
                          {suggested.map((name) => (
                            <Chip key={name} render={<button type="button" />} onClick={() => swapTo(name)}>
                              {name}
                            </Chip>
                          ))}
                        </Stack>
                      )}
                      {notice && (
                        <Text size="xs" variant="muted">
                          {notice}
                        </Text>
                      )}
                    </Stack>
                  </Section>
                )}

                {!isIcon && typeof node.children === "string" && (
                  <Section title="Text">
                    <TextField label="Content" value={node.children} onChange={(e: { target: { value: string } }) => edit(setText(spec.root, path, e.target.value))} />
                  </Section>
                )}

                {!isIcon && info && info.props.length > 0 && (
                  <Section title={optionsOnRoot && optionsNode ? `Options (${displayName(optionsNode.component)})` : "Options"}>
                    <Stack gap="5">{info.props.map(renderProp)}</Stack>
                  </Section>
                )}
                {!isIcon && (
                  <OtherProps
                    props={node.props}
                    known={new Set(optionsOnRoot ? [] : (info?.props.map((p) => p.name) ?? []))}
                    onChange={(name, value) => edit(setProp(spec.root, path, name, value))}
                  />
                )}
                {!isIcon && info && info.props.length === 0 && (
                  <Text size="xs" variant="muted">
                    {displayName(node.component)} has no options to change here.
                  </Text>
                )}

                <ColourSection
                  style={(node.props?.style ?? {}) as Record<string, unknown>}
                  onChange={(next) => edit(setProp(spec.root, path, "style", next))}
                />

                {node.sketch && (
                  <Section title="Size on the sketch">
                    <Stack direction="row" gap="5">
                      {(["width", "height"] as const).map((dim) => (
                        <TextField
                          key={dim}
                          label={dim === "width" ? "Width" : "Height"}
                          inputMode="numeric"
                          placeholder="Auto"
                          value={node.sketch?.[dim] !== undefined ? String(node.sketch[dim]) : ""}
                          onChange={(e: { target: { value: string } }) => {
                            const v = e.target.value.trim();
                            const n = Number(v);
                            edit(setSketch(spec.root, path, { [dim]: v === "" || !Number.isFinite(n) || n <= 0 ? undefined : Math.round(n) }));
                          }}
                        />
                      ))}
                    </Stack>
                  </Section>
                )}

                <Section title="Remove">
                  <Button variant="outline" disabled={isRoot} onClick={() => { edit(removeNode(spec.root, path)); setSelectedNode(null); }}>
                    Delete {displayName(node.component)}
                  </Button>
                  {isRoot && (
                    <Text size="xs" variant="muted">
                      The frame's root can't be deleted — delete the frame instead.
                    </Text>
                  )}
                </Section>
              </>
            }
    </PanelShell>
  );
}

/** The Component dropdown: current first, then the rest by similarity. */
function SwapSelect({ current, options, onPick }: { current: string; options: string[]; onPick: (name: string) => void }) {
  const items = [current, ...options].map((n) => ({ label: n, value: n }));
  return <DsSelect items={items} value={current} onValueChange={(v) => v !== current && onPick(v)} label="Swap component" />;
}

/** A numeric-looking enum value stays a string except where the meta lists
 * plain numbers — props are written exactly as the meta spells them. */
function coerce(value: string, _options: string[]): string {
  return value;
}
