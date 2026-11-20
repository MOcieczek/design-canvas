import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSelection } from "../state/selection";
import { Button, Stack, Text } from "../ui";
import { PanelShell } from "./PanelShell";
import { Row, Section } from "./controls";
import { TokenPicker, Swatch, type TokenGroup } from "../tokens/TokenPicker";
import { aliasLabel, currentTheme, setSemanticColor, shortName, useColorTokens, type SemanticColor } from "../tokens/colors";
import { colourSources, type ColourSource } from "../tokens/sources";

/** The attribute a swatch/row carries so a click in inspect mode selects that token, not an element. */
export const TOKEN_ATTR = "data-token";

type Box = { left: number; top: number; width: number; height: number };
const boxOf = (el: Element | null): Box | null => {
  if (!el?.isConnected) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};

function Outline({ box, strong }: { box: Box | null; strong?: boolean }) {
  if (!box) return null;
  return createPortal(
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        pointerEvents: "none",
        zIndex: 40,
        borderRadius: "var(--sk-radius-sm, 4px)",
        outline: strong ? "2px solid var(--sk-color-ring)" : "1px dashed var(--sk-color-ring)",
        outlineOffset: 1,
      }}
    />,
    document.body,
  );
}

/** The panel's body for a semantic colour: which scale colour it points at, with a picker to re-point it. */
function TokenRow({ label, token, note }: { label: string; token: SemanticColor; note?: string }) {
  const { primitives, busy } = useColorTokens();
  const theme = currentTheme();
  const alias = token.alias[theme];
  const groups = useMemo<TokenGroup[]>(
    () => [{ title: "Scale", options: primitives.map((t) => ({ id: t.path, label: shortName(t.cssVar), cssVar: t.cssVar })) }],
    [primitives],
  );
  const current = primitives.find((p) => `{${p.path}}` === alias);
  return (
    <Stack gap="3">
      <Row label={label}>
        <TokenPicker
          label={`${label}: ${shortName(token.cssVar)}`}
          currentLabel={alias ? aliasLabel(alias) : shortName(token.cssVar)}
          currentVar={current?.cssVar ?? token.cssVar}
          groups={groups}
          selectedId={current?.path}
          disabled={busy !== null}
          onPick={(option) => void setSemanticColor(token.path, option.id)}
        />
      </Row>
      <Text size="xs" variant="muted">
        {shortName(token.cssVar)}
        {note ? ` · ${note}` : ""}
      </Text>
    </Stack>
  );
}

function ColourBody({ sources, token }: { sources: ColourSource[]; token?: SemanticColor }) {
  const { semantic, busy, error } = useColorTokens();
  const byVar = new Map(semantic.map((t) => [t.cssVar, t]));
  const theme = currentTheme();
  return (
    <Section title="Colour">
      <Stack gap="6">
        {token && <TokenRow label="Points at" token={token} />}
        {sources.map((s) => {
          const t = byVar.get(s.cssVar);
          return t ? (
            <TokenRow key={s.role} label={s.role} token={t} note={s.inherited ? "inherited" : undefined} />
          ) : (
            <Row key={s.role} label={s.role}>
              <Stack direction="row" align="center" gap="4">
                <Swatch cssVar={s.cssVar} />
                <Text size="sm">{shortName(s.cssVar)}</Text>
              </Stack>
            </Row>
          );
        })}
        {!token && sources.length === 0 && (
          <Text size="sm" variant="muted">
            No colour token sets a colour on this element. Select its parent or something inside it.
          </Text>
        )}
        <Text size="xs" variant="muted">
          {busy ? "Updating the design system…" : `Changing a colour re-points the token in the design system's ${theme} theme, so every component that uses it changes.`}
        </Text>
        {error && (
          <Text size="xs" variant="danger">
            {error}
          </Text>
        )}
      </Stack>
    </Section>
  );
}

/**
 * Inspect mode for the design system page. Wraps the showcase: pointing at a
 * component outlines it, clicking selects it (nothing inside responds), and the
 * panel lists the colour tokens its CSS uses, each swappable. A swatch carrying
 * `data-token` selects that token itself.
 */
export function DsInspectLayer({ resetKey, children }: { resetKey: string; children: ReactNode }) {
  const { editMode } = useSelection();
  const { primitives, semantic, editable } = useColorTokens();
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<HTMLElement | null>(null);
  const [selected, setSelected] = useState<HTMLElement | null>(null);
  const [tokenVar, setTokenVar] = useState<string | null>(null);
  const [, bump] = useState(0);
  const active = editMode && editable;

  useEffect(() => {
    setSelected(null);
    setHover(null);
    setTokenVar(null);
  }, [resetKey, active]);

  // Outlines follow their elements through scrolling and resizing.
  useLayoutEffect(() => {
    if (!active) return;
    let raf = 0;
    const again = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => bump((n) => n + 1));
    };
    window.addEventListener("scroll", again, true);
    window.addEventListener("resize", again);
    const ro = new ResizeObserver(again);
    if (wrap.current) ro.observe(wrap.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", again, true);
      window.removeEventListener("resize", again);
      ro.disconnect();
    };
  }, [active]);

  const known = useMemo(() => new Set([...primitives, ...semantic].map((t) => t.cssVar)), [primitives, semantic]);
  const sources = useMemo(
    () => (selected && wrap.current ? colourSources(selected, known, wrap.current) : []),
    // Re-read after a token changes, since the element's rules are the same but its looks are not.
    [selected, known, semantic],
  );
  const token = tokenVar ? semantic.find((t) => t.cssVar === tokenVar) : undefined;

  const hit = useCallback((e: { clientX: number; clientY: number }): HTMLElement | null => {
    const root = wrap.current;
    if (!root) return null;
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      if (el === root) return null;
      if (el instanceof HTMLElement && root.contains(el)) return el;
    }
    return null;
  }, []);

  const swallow = (e: { stopPropagation: () => void; preventDefault?: () => void }) => e.stopPropagation();
  const handlers = active
    ? {
        onClickCapture: (e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          const target = hit(e);
          const tokenEl = target?.closest(`[${TOKEN_ATTR}]`);
          if (tokenEl) {
            setTokenVar(tokenEl.getAttribute(TOKEN_ATTR));
            setSelected(null);
          } else {
            setSelected(target);
            setTokenVar(null);
          }
        },
        onMouseMoveCapture: (e: React.MouseEvent) => setHover(hit(e)),
        onMouseLeave: () => setHover(null),
        onMouseDownCapture: (e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
        },
        onPointerDownCapture: swallow,
        onPointerUpCapture: swallow,
        onMouseUpCapture: swallow,
        onDoubleClickCapture: swallow,
        onKeyDownCapture: swallow,
        onKeyUpCapture: swallow,
        onContextMenuCapture: swallow,
      }
    : {};

  const label = selected ? selected.getAttribute("data-slot") ?? selected.tagName.toLowerCase() : null;
  const parent = selected?.parentElement && selected.parentElement !== wrap.current && wrap.current?.contains(selected.parentElement) ? selected.parentElement : null;

  // The overlays sit beside the wrapper, not inside it: events from a portal bubble
  // through the React tree, and a click in the panel must not count as a click on the page.
  return (
    <>
      <div ref={wrap} className={active ? "inspect-cursor" : undefined} style={{ display: "contents" }} {...handlers}>
        {children}
      </div>
      {active && hover && hover !== selected && <Outline box={boxOf(hover)} />}
      {active && selected && <Outline box={boxOf(selected)} strong />}
      {active && token && <Outline box={boxOf(wrap.current?.querySelector(`[${TOKEN_ATTR}="${token.cssVar}"]`) ?? null)} strong />}
      {active && (selected || token) && (
        <PanelShell title={token ? `Inspect ${shortName(token.cssVar)}` : `Inspect ${label}`}>
          {parent && (
            <Section title="Position">
              <Stack direction="row" align="center" justify="between" gap="4">
                <Text size="sm" variant="muted">
                  {label}
                </Text>
                <Button variant="outline" size="sm" onClick={() => setSelected(parent)}>
                  Select parent
                </Button>
              </Stack>
            </Section>
          )}
          <ColourBody sources={sources} token={token} />
        </PanelShell>
      )}
    </>
  );
}
