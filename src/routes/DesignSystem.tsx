import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import {
  getComponent,
  getVariants,
  getRepoLabel,
  listComponentNames,
  findComposition,
  getThemeTokens,
  type CompositionNode,
  type ThemeToken,
  type ThemeTokenGroup,
} from "../ds/registry";
import { GuidedSetup } from "./GuidedSetup";
import { ErrorBoundary } from "../components/ErrorBoundary";

function RenderError({ error }: { error: Error }) {
  return (
    <div
      style={{
        border: "1.5px dashed #e2483f",
        borderRadius: 8,
        padding: 8,
        color: "#e2483f",
        fontFamily: "Inter, sans-serif",
        fontSize: 11,
        maxWidth: 240,
      }}
    >
      Threw when rendered standalone: {error.message}
    </div>
  );
}

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

const THEME_GROUPS: { id: ThemeTokenGroup; label: string }[] = [
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Typography" },
  { id: "shadows", label: "Shadows" },
  { id: "spacing", label: "Spacing" },
  { id: "radii", label: "Radii" },
];

type Selection = { kind: "component"; name: string } | { kind: "theme"; group: ThemeTokenGroup };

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
    <button
      onClick={onClick}
      className={[
        "text-left text-[13px] px-2.5 py-1.5 transition-colors",
        isSelected
          ? "rounded-(--radius-row-active) border-[1.5px] border-(--color-accent-cyan) bg-(--color-accent-cyan-fill) text-(--color-ink-900) font-medium"
          : "rounded-(--radius-row) border-[1.5px] border-transparent text-(--color-ink-700) hover:bg-(--color-ink-100)",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

function NavSectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pt-3 pb-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-(--color-ink-400)">{children}</span>
    </div>
  );
}

function Sidebar({
  repoLabel,
  themeGroups,
  componentNames,
  selection,
  onSelect,
}: {
  repoLabel: string;
  themeGroups: ThemeTokenGroup[];
  componentNames: string[];
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
}) {
  return (
    <aside className="w-64 shrink-0 m-4 rounded-(--radius-panel) bg-(--color-surface) shadow-(--shadow-panel) overflow-y-auto">
      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2 border-b border-(--color-divider)">
        <GitHubIcon className="w-3.5 h-3.5 text-(--color-ink-500) shrink-0" />
        <span className="text-[11px] text-(--color-ink-500) font-mono truncate">{repoLabel}</span>
      </div>

      {themeGroups.length > 0 && (
        <>
          <NavSectionLabel>Theme</NavSectionLabel>
          <nav className="flex flex-col gap-0.5 px-2 pb-2">
            {THEME_GROUPS.filter((g) => themeGroups.includes(g.id)).map((g) => (
              <NavButton
                key={g.id}
                label={g.label}
                isSelected={selection?.kind === "theme" && selection.group === g.id}
                onClick={() => onSelect({ kind: "theme", group: g.id })}
              />
            ))}
          </nav>
          <div className="mx-3 mb-1 border-t border-(--color-divider)" />
        </>
      )}

      <NavSectionLabel>Components</NavSectionLabel>
      <nav className="flex flex-col gap-0.5 px-2 pb-3">
        {componentNames.map((name) => (
          <NavButton
            key={name}
            label={name}
            isSelected={selection?.kind === "component" && selection.name === name}
            onClick={() => onSelect({ kind: "component", name })}
          />
        ))}
      </nav>
    </aside>
  );
}

function renderCompositionNode(node: CompositionNode): ReactNode {
  const Component = getComponent(node.component);
  if (!Component) return null;
  const content: ReactNode = node.text ?? node.children?.map((child) => (
    <Fragment key={child.component}>{renderCompositionNode(child)}</Fragment>
  ));
  return <Component>{content}</Component>;
}

function ComponentShowcase({ name }: { name: string }) {
  const composition = findComposition(name);
  const variants = getVariants(name);

  if (composition) {
    return (
      <ErrorBoundary key={composition.name} fallback={(error) => <RenderError error={error} />}>
        {renderCompositionNode(composition.root)}
      </ErrorBoundary>
    );
  }

  const Component = getComponent(name);
  if (!Component) return null;

  if (variants.length === 0) {
    return (
      <ErrorBoundary key={name} fallback={(error) => <RenderError error={error} />}>
        <Component />
      </ErrorBoundary>
    );
  }

  return (
    <div className="flex flex-wrap gap-8">
      {variants.map((variant) => (
        <div key={variant.label} className="flex flex-col items-center gap-2">
          <ErrorBoundary key={name + variant.label} fallback={(error) => <RenderError error={error} />}>
            <Component {...variant.props} />
          </ErrorBoundary>
          <span className="text-[11px] text-(--color-ink-500)">{variant.label}</span>
        </div>
      ))}
    </div>
  );
}

function TokenLabel({ token }: { token: ThemeToken }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] font-mono text-(--color-ink-800)">{token.name}</span>
      <span className="text-[11px] font-mono text-(--color-ink-400)">
        {token.resolved}
        {token.value !== token.resolved ? ` (${token.value})` : ""}
      </span>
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
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-(--color-ink-400) mb-3">Scale</h2>
          <ColorSwatchGrid tokens={scale} />
        </div>
      )}
      {semantic.length > 0 && (
        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-(--color-ink-400) mb-3">
            Semantic
          </h2>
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
          <div className="w-32 shrink-0 text-[11px] font-mono text-(--color-ink-800)">{t.name}</div>
          <div className="w-16 shrink-0 text-[11px] font-mono text-(--color-ink-400)">{t.resolved}</div>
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

function ThemeGroupView({ group }: { group: ThemeTokenGroup }) {
  const tokens = getThemeTokens(group);
  if (tokens.length === 0) {
    return <p className="text-[13px] text-(--color-ink-500)">No tokens found for this group.</p>;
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
  const names = listComponentNames();
  const repoLabel = getRepoLabel();
  const allTokens = getThemeTokens();
  const themeGroups = THEME_GROUPS.map((g) => g.id).filter((id) => allTokens.some((t) => t.group === id));
  const [selection, setSelection] = useState<Selection | null>(names[0] ? { kind: "component", name: names[0] } : null);

  // No components resolved yet — either nothing's been imported, or import/
  // setup is still in progress. The workspace plugin restarts the dev
  // server once setup finishes, which reloads this page with real data, so
  // there's no separate "loading" state to manage here.
  if (names.length === 0) {
    return <GuidedSetup onReady={() => window.location.reload()} />;
  }

  return (
    <div className="h-full flex">
      <Sidebar
        repoLabel={repoLabel}
        themeGroups={themeGroups}
        componentNames={names}
        selection={selection}
        onSelect={setSelection}
      />
      <div className="flex-1 min-w-0 canvas-texture overflow-y-auto">
        <div className="ds-showcase min-h-full flex items-center justify-center p-8">
          {selection?.kind === "theme" ? (
            <ThemeGroupView group={selection.group} />
          ) : selection?.kind === "component" ? (
            <ComponentShowcase name={selection.name} />
          ) : (
            <p className="text-[13px] text-(--color-ink-500)">No components found.</p>
          )}
        </div>
      </div>
    </div>
  );
}
