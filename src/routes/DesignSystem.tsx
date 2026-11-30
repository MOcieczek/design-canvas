import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  getComponent,
  getVariants,
  getRepoLabel,
  listNavItems,
  getFamilyParts,
  getNavCompanions,
  findComposition,
  loadExamples,
  getThemeTokens,
  type ComponentExample,
  type CompositionNode,
  type ThemeToken,
  type ThemeTokenGroup,
} from "../ds/registry";
import { GuidedSetup } from "./GuidedSetup";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Button, Icon, NavItem, NavRoot, Scroll, Separator, Text } from "../ui";
import { DsInspectLayer, TOKEN_ATTR } from "../inspect/DsInspector";
import { OverlayStage } from "./OverlayStage";
import { Swatch } from "../tokens/TokenPicker";
import { aliasLabel, currentTheme, shortName, useColorTokens } from "../tokens/colors";
import { useSelection } from "../state/selection";

function RenderError({ error }: { error: Error }) {
  return (
    <Text
      size="xs"
      variant="danger"
      style={{ display: "block", maxWidth: 240, padding: "var(--sk-space-4, 8px)", border: "1.5px dashed currentColor", borderRadius: "var(--sk-radius-lg, 8px)" }}
    >
      Threw when rendered standalone: {error.message}
    </Text>
  );
}

/** The folder the design system is read from. */
function FolderIcon() {
  return (
    <Icon size="md" style={{ color: "var(--sk-color-fg-muted)" }}>
      <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      </svg>
    </Icon>
  );
}

const THEME_GROUPS: { id: ThemeTokenGroup; label: string }[] = [
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Typography" },
  { id: "shadows", label: "Shadows" },
  { id: "spacing", label: "Spacing" },
  { id: "radii", label: "Radii" },
];

type Selection = { kind: "component"; name: string } | { kind: "theme"; group: ThemeTokenGroup } | { kind: "colors" };

/** One entry in the side panel: the design system's Nav item, text only, as a button
 * (the entries switch what the page shows rather than linking anywhere). */
function NavButton({
  label,
  isSelected,
  onClick,
}: {
  label: string;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <NavItem render={<button type="button" />} active={isSelected} onClick={onClick}>
      {label}
    </NavItem>
  );
}

/** A small caption above a block (an example's name, a token group). */
function Caption({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text size="xs" weight="semibold" variant="subtle" className={className} style={{ display: "block" }}>
      {children}
    </Text>
  );
}

function Sidebar({
  repoLabel,
  themeGroups,
  tokenColors,
  componentNames,
  selection,
  onSelect,
}: {
  repoLabel: string;
  themeGroups: ThemeTokenGroup[];
  /** The design system's colour tokens come from its token source (no Colors group in its theme CSS). */
  tokenColors: boolean;
  componentNames: string[];
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  return (
    <aside className="w-64 shrink-0 m-4 rounded-(--radius-panel) bg-(--color-surface) shadow-(--shadow-panel) overflow-hidden flex flex-col">
      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2 border-b border-(--color-divider)">
        <FolderIcon />
        <Text size="xs" variant="muted" className="truncate" >
          {repoLabel}
        </Text>
      </div>

      <div className="flex-1 min-h-0">
        <Scroll>
      {(themeGroups.length > 0 || tokenColors) && (
        <>
          <NavRoot aria-label="Tokens" className="px-2 pb-2">
            {tokenColors && <NavButton label="Colors" isSelected={selection?.kind === "colors"} onClick={() => onSelect({ kind: "colors" })} />}
            {THEME_GROUPS.filter((g) => themeGroups.includes(g.id)).map((g) => (
              <NavButton
                key={g.id}
                label={g.label}
                isSelected={selection?.kind === "theme" && selection.group === g.id}
                onClick={() => onSelect({ kind: "theme", group: g.id })}
              />
            ))}
          </NavRoot>
          <div className="mx-3 mb-1">
            <Separator />
          </div>
        </>
      )}

      <NavRoot aria-label="Components" className="p-2">
        {componentNames.map((name) => (
          <NavButton
            key={name}
            label={name}
            isSelected={selection?.kind === "component" && selection.name === name}
            onClick={() => onSelect({ kind: "component", name })}
          />
        ))}
      </NavRoot>
        </Scroll>
      </div>
    </aside>
  );
}

function renderCompositionNode(node: CompositionNode): ReactNode {
  const Component = getComponent(node.component);
  if (!Component) return null;
  const content: ReactNode = node.text ?? node.children?.map((child, i) => (
    <Fragment key={i}>{renderCompositionNode(child)}</Fragment>
  ));
  return <Component>{content}</Component>;
}

/** What the design system itself ships to demonstrate a component (its
 * variants, sizes, states…), each example labeled by its export name. */
function ExamplesView({ name, examples }: { name: string; examples: ComponentExample[] }) {
  // A family with a portal part (Modal, Drawer, Popover…) shows its popup open, in place.
  const opensOnInteraction = getFamilyParts(name)?.some((p) => /Portal$/.test(p)) ?? false;
  return (
    <div className={`flex flex-col gap-10 w-full ${opensOnInteraction ? "max-w-[1280px]" : "max-w-3xl"}`}>
      {examples.map(({ label, Component }) => (
        <section key={label} className="flex flex-col gap-3">
          <Text size="xs" weight="semibold" variant="subtle">
            {label}
          </Text>
          <ErrorBoundary key={name + label} fallback={(error) => <RenderError error={error} />}>
            {opensOnInteraction ? (
              <OverlayStage
                id={name + label}
                build={() => (Component as unknown as () => ReactNode)()}
                fallback={
                  <div className="flex flex-wrap items-center gap-3">
                    <Component />
                  </div>
                }
              />
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Component />
              </div>
            )}
          </ErrorBoundary>
        </section>
      ))}
    </div>
  );
}

function ComponentShowcase({ name }: { name: string }) {
  // undefined = still loading the design system's example module; null = it
  // ships none for this component (falls back to variants / composition / bare).
  const [examples, setExamples] = useState<ComponentExample[] | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setExamples(undefined);
    const pending = loadExamples(name);
    if (!pending) {
      setExamples(null);
      return;
    }
    pending
      .then((list) => !cancelled && setExamples(list.length > 0 ? list : null))
      .catch(() => !cancelled && setExamples(null));
    return () => {
      cancelled = true;
    };
  }, [name]);

  if (examples === undefined) return null;
  if (examples) return <ExamplesView name={name} examples={examples} />;
  // No design-system examples: the entry itself, then any "<X>Group" companion
  // that has something authored to show (variants or a composition) — a bare
  // group with no items would just render empty.
  const companions = getNavCompanions(name).filter(
    (c) => getVariants(c).length > 0 || findComposition(c) !== undefined,
  );
  return (
    <div className="flex flex-col gap-10">
      <FallbackShowcase name={name} />
      {companions.map((c) => (
        <section key={c} className="flex flex-col gap-3">
          <Caption>{c}</Caption>
          <FallbackShowcase name={c} />
        </section>
      ))}
    </div>
  );
}

function FallbackShowcase({ name }: { name: string }) {
  const parts = getFamilyParts(name);
  // A compound family's composition demo is found through any of its parts.
  const composition = parts ? parts.map((p) => findComposition(p)).find(Boolean) : findComposition(name);
  const variants = getVariants(name);
  const Component = getComponent(name);

  // render-config `variants` (hand-authored per component) come first — a
  // family's composition demo is the fallback for a part with none.
  if (variants.length > 0 && Component) {
    return (
      <div className="flex flex-wrap gap-8">
        {variants.map((variant) => (
          <div key={variant.label} className="flex flex-col items-center gap-2">
            <ErrorBoundary key={name + variant.label} fallback={(error) => <RenderError error={error} />}>
              <Component {...variant.props} />
            </ErrorBoundary>
            <Text size="xs" variant="muted">{variant.label}</Text>
          </div>
        ))}
      </div>
    );
  }

  if (composition) {
    return (
      <ErrorBoundary key={composition.name} fallback={(error) => <RenderError error={error} />}>
        <OverlayStage id={composition.name} build={() => renderCompositionNode(composition.root)} fallback={renderCompositionNode(composition.root)} />
      </ErrorBoundary>
    );
  }

  if (parts) {
    return (
      <Text size="sm" variant="muted" style={{ display: "block", maxWidth: 384, textAlign: "center" }}>
        {name} is a compound component ({parts.length} parts) with no examples or composition demo yet — its parts
        can't render alone.
      </Text>
    );
  }

  if (!Component) return null;
  return (
    <ErrorBoundary key={name} fallback={(error) => <RenderError error={error} />}>
      <Component />
    </ErrorBoundary>
  );
}

function TokenLabel({ token }: { token: ThemeToken }) {
  return (
    <div className="flex flex-col">
      <Text size="xs" >{token.name}</Text>
      <Text size="xs" variant="subtle" >
        {token.resolved}
        {token.value !== token.resolved ? ` (${token.value})` : ""}
      </Text>
    </div>
  );
}

function ColorSwatchGrid({ tokens }: { tokens: ThemeToken[] }) {
  return (
    <div className="grid grid-cols-4 gap-5">
      {tokens.map((t) => (
        <div key={t.name} className="flex flex-col gap-1.5">
          <div
            className="h-14 rounded-(--radius-btn) border border-(--color-hairline)"
            style={{ background: t.resolved }}
          />
          <TokenLabel token={t} />
        </div>
      ))}
    </div>
  );
}

function ColorsView({ tokens }: { tokens: ThemeToken[] }) {
  // Generic split, no hardcoded token names: a semantic token's declared
  // value is a var() reference to another token; a scale token's is a
  // literal color.
  const scale = tokens.filter((t) => !t.value.trim().startsWith("var("));
  const semantic = tokens.filter((t) => t.value.trim().startsWith("var("));
  return (
    <div className="flex flex-col gap-8 w-full max-w-2xl">
      {scale.length > 0 && (
        <div>
          <Caption className="mb-3">Scale</Caption>
          <ColorSwatchGrid tokens={scale} />
        </div>
      )}
      {semantic.length > 0 && (
        <div>
          <Caption className="mb-3">Semantic</Caption>
          <ColorSwatchGrid tokens={semantic} />
        </div>
      )}
    </div>
  );
}

function TypographyRow({ token, baseFamily }: { token: ThemeToken; baseFamily?: string }) {
  const { name, resolved } = token;
  const isFamily = /[,"]/.test(resolved);
  const isWeight = name.startsWith("--font-") && !isFamily;
  const isSize = name.startsWith("--text-");
  const isLeading = name.startsWith("--leading-");

  const style: CSSProperties = { fontFamily: baseFamily };
  let sample = "The quick brown fox jumps over the lazy dog";
  if (isFamily) {
    style.fontFamily = resolved;
  } else if (isWeight) {
    style.fontWeight = resolved;
    style.fontSize = "1rem";
  } else if (isSize) {
    style.fontSize = resolved;
  } else if (isLeading) {
    style.lineHeight = resolved;
    style.fontSize = "0.9375rem";
    sample =
      "Line height sample — enough text here to wrap across a couple of lines so the leading is visible.";
  }

  return (
    <div className="flex items-baseline gap-6 pb-4 border-b border-(--color-divider) last:border-b-0">
      <div className="w-36 shrink-0">
        <TokenLabel token={token} />
      </div>
      <div style={style} className="text-(--color-ink-900) max-w-md">
        {sample}
      </div>
    </div>
  );
}

function TypographyView({ tokens }: { tokens: ThemeToken[] }) {
  const familyToken = tokens.find((t) => /[,"]/.test(t.resolved));
  return (
    <div className="flex flex-col gap-4 w-full max-w-2xl">
      {tokens.map((t) => (
        <TypographyRow key={t.name} token={t} baseFamily={familyToken?.resolved} />
      ))}
    </div>
  );
}

function ShadowsView({ tokens }: { tokens: ThemeToken[] }) {
  return (
    <div className="flex flex-wrap gap-10">
      {tokens.map((t) => (
        <div key={t.name} className="flex flex-col items-center gap-3">
          <div
            className="w-24 h-24 rounded-(--radius-btn) bg-(--color-surface)"
            style={{ boxShadow: t.resolved }}
          />
          <TokenLabel token={t} />
        </div>
      ))}
    </div>
  );
}

function SpacingView({ tokens }: { tokens: ThemeToken[] }) {
  return (
    <div className="flex flex-col gap-3 w-full max-w-xl">
      {tokens.map((t) => (
        <div key={t.name} className="flex items-center gap-4">
          <div className="w-32 shrink-0 text-[length:var(--sk-font-size-xs,0.75rem)] text-(--color-ink-800)">{t.name}</div>
          <div className="w-16 shrink-0 text-[length:var(--sk-font-size-xs,0.75rem)] text-(--color-ink-400)">{t.resolved}</div>
          <div
            className="h-4 shrink-0 bg-(--color-accent-cyan-fill) border border-(--color-accent-cyan)"
            style={{ width: t.resolved || 1 }}
          />
        </div>
      ))}
    </div>
  );
}

function RadiiView({ tokens }: { tokens: ThemeToken[] }) {
  return (
    <div className="flex flex-wrap gap-10">
      {tokens.map((t) => (
        <div key={t.name} className="flex flex-col items-center gap-3">
          <div
            className="w-20 h-20 bg-(--color-ink-100) border border-(--color-hairline)"
            style={{ borderRadius: t.resolved }}
          />
          <TokenLabel token={t} />
        </div>
      ))}
    </div>
  );
}

/**
 * The colour tokens as the design system's token source declares them: the
 * semantic colours with the scale colour each points at (in the theme showing),
 * then the scale itself. Swatches are painted by the live CSS variables, so they
 * follow a token change as it happens. In inspect mode a semantic row selects
 * that token for re-pointing.
 */
function ColorTokensView() {
  const { primitives, semantic } = useColorTokens();
  const { editMode } = useSelection();
  const theme = currentTheme();
  return (
    <div className="flex flex-col gap-8 w-full max-w-3xl self-start mt-8 pb-8">
      <div>
        <Caption className="mb-3">Semantic</Caption>
        <div className="grid grid-cols-4 gap-5">
          {semantic.map((t) => (
            <div key={t.path} {...{ [TOKEN_ATTR]: t.cssVar }} className="flex flex-col gap-1.5 min-w-0" style={{ cursor: editMode ? "pointer" : undefined }}>
              <Swatch cssVar={t.cssVar} size={56} />
              <div className="flex flex-col min-w-0">
                <Text size="xs" className="truncate">{shortName(t.cssVar)}</Text>
                <Text size="xs" variant="subtle" className="truncate" title={aliasLabel(t.alias[theme])}>
                  {aliasLabel(t.alias[theme])}
                </Text>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div>
        <Caption className="mb-3">Scale</Caption>
        <div className="grid grid-cols-4 gap-5">
          {primitives.map((t) => (
            <div key={t.path} className="flex flex-col gap-1.5 min-w-0">
              <Swatch cssVar={t.cssVar} size={56} />
              <Text size="xs" className="truncate" title={aliasLabel(`{${t.path}}`)}>{aliasLabel(`{${t.path}}`)}</Text>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ThemeGroupView({ group }: { group: ThemeTokenGroup }) {
  const tokens = getThemeTokens(group);
  if (tokens.length === 0) {
    return (
      <Text size="sm" variant="muted">
        No tokens found for this group.
      </Text>
    );
  }
  switch (group) {
    case "colors":
      return <ColorsView tokens={tokens} />;
    case "typography":
      return <TypographyView tokens={tokens} />;
    case "shadows":
      return <ShadowsView tokens={tokens} />;
    case "spacing":
      return <SpacingView tokens={tokens} />;
    case "radii":
      return <RadiiView tokens={tokens} />;
  }
}

export function DesignSystem() {
  const names = listNavItems();
  const repoLabel = getRepoLabel();
  const allTokens = getThemeTokens();
  const themeGroups = THEME_GROUPS.map((g) => g.id).filter((id) => allTokens.some((t) => t.group === id));
  const [selection, setSelection] = useState<Selection | null>(names[0] ? { kind: "component", name: names[0] } : null);
  const { editable: hasTokenSource } = useColorTokens();
  const tokenColors = hasTokenSource && !themeGroups.includes("colors");

  // No components resolved yet — either nothing's been imported, or import/
  // setup is still in progress. The workspace plugin restarts the dev
  // server once setup finishes, which reloads this page with real data, so
  // there's no separate "loading" state to manage here.
  if (names.length === 0) {
    return <GuidedSetup onReady={() => window.location.reload()} />;
  }

  // A flat grey canvas edge to edge, with the component list floating on it as
  // a panel on the left.
  return (
    <div className="h-full flex">
      <Sidebar
        repoLabel={repoLabel}
        themeGroups={themeGroups}
        tokenColors={tokenColors}
        componentNames={names}
        selection={selection}
        onSelect={setSelection}
      />
      <div className="flex-1 min-w-0 canvas-texture">
        <DsInspectLayer resetKey={selection ? JSON.stringify(selection) : ""}>
        <Scroll className="ds-showcase min-h-full flex items-center justify-center p-8">
          {selection?.kind === "colors" ? (
            <ColorTokensView />
          ) : selection?.kind === "theme" ? (
            <ThemeGroupView group={selection.group} />
          ) : selection?.kind === "component" ? (
            <ComponentShowcase name={selection.name} />
          ) : (
            <Text size="sm" variant="muted">
              No components found.
            </Text>
          )}
        </Scroll>
        </DsInspectLayer>
      </div>
    </div>
  );
}
