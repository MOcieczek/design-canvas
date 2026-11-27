import { useEffect, useState, type ReactNode } from "react";
import type React from "react";
import { getComponent } from "../ds/registry";
import { Badge, Button, PopoverPopup, PopoverPortal, PopoverPositioner, PopoverRoot, PopoverTrigger, Search, Stack, Text } from "../ui";
import { asVar } from "./colors";

/** One colour in the list: `detail` is the muted second part (what a semantic colour points at). */
export type TokenOption = { id: string; label: string; cssVar: string; detail?: string };
export type TokenGroup = { title: string; options: TokenOption[] };

/** What a token looks like in the list: a colour, a corner, a type sample, a spacing bar. */
export type Preview = (cssVar?: string) => ReactNode;

const PREVIEW_BOX = { width: 24, height: 24, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" } as const;

export const RadiusPreview: Preview = (cssVar) => (
  <span aria-hidden="true" style={{ ...PREVIEW_BOX, boxSizing: "border-box", background: "var(--sk-color-surface-subtle)", border: "1.5px solid var(--sk-color-fg-muted)", borderRadius: cssVar ? `var(${cssVar})` : 0 }} />
);

export const TypePreview: Preview = (cssVar) => (
  <span aria-hidden="true" style={{ ...PREVIEW_BOX, background: "var(--sk-color-surface-subtle)", borderRadius: "var(--sk-radius-md)", color: "var(--sk-color-fg)", font: cssVar ? `var(${cssVar})` : "var(--sk-typography-body)", letterSpacing: "normal", lineHeight: 1, overflow: "hidden" }}>
    Aa
  </span>
);

export const ShadowPreview: Preview = (cssVar) => (
  <span aria-hidden="true" style={{ ...PREVIEW_BOX, background: "var(--sk-color-surface-subtle)", borderRadius: "var(--sk-radius-md)" }}>
    <span style={{ display: "block", width: 14, height: 14, background: "var(--sk-color-surface)", borderRadius: "var(--sk-radius-sm)", boxShadow: cssVar ? `var(${cssVar})` : "none" }} />
  </span>
);

export const SpacePreview: Preview = (cssVar) => (
  <span aria-hidden="true" style={{ ...PREVIEW_BOX, background: "var(--sk-color-surface-subtle)", borderRadius: "var(--sk-radius-md)", justifyContent: "flex-start" }}>
    <span style={{ display: "block", height: 8, width: cssVar ? `var(${cssVar})` : 0, maxWidth: "100%", background: "var(--sk-color-fg-muted)", borderRadius: "var(--sk-radius-sm)" }} />
  </span>
);

const NO_COLOUR = "repeating-conic-gradient(var(--sk-color-border) 0% 25%, var(--sk-color-surface) 0% 50%) 50% / 8px 8px";

/**
 * A colour as a design system Thumbnail painted by the token itself (so it is always what the
 * design system renders). `size` in px overrides the Thumbnail's own size.
 */
export function Swatch({ cssVar, size, thumbSize = "sm" }: { cssVar?: string; size?: number; thumbSize?: "sm" | "md" | "lg" }) {
  const Thumbnail = getComponent("ThumbnailRoot");
  const style = {
    background: cssVar ? asVar(cssVar) : NO_COLOUR,
    border: "1px solid var(--sk-color-border-strong)",
    flexShrink: 0,
    ...(size ? { width: size, height: size } : {}),
  };
  return Thumbnail ? (
    <Thumbnail size={thumbSize} shape="square" aria-hidden="true" style={style} />
  ) : (
    <span aria-hidden="true" style={{ display: "inline-block", width: size ?? 24, height: size ?? 24, borderRadius: "var(--sk-radius-md)", ...style }} />
  );
}

/** The small "Default" marker: this is the value the component has when nothing is overridden. */
export function DefaultBadge() {
  return (
    // A light tag with its own edge, so it shows on a field's grey as well as on a list's white.
    <Badge variant="tag" color="gray" style={{ flexShrink: 0, alignSelf: "center" }}>
      Default
    </Badge>
  );
}

/** A row of the list: the token's preview, its name, (muted) its value or what it points at, and the Default marker. */
function TokenRow({ option, selected, isDefault, preview, onPick }: { option: TokenOption; selected: boolean; isDefault: boolean; preview: Preview; onPick: () => void }) {
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      size="md"
      onClick={onPick}
      aria-pressed={selected}
      style={{ width: "100%", justifyContent: "flex-start", gap: "var(--sk-space-5)" }}
    >
      {preview(option.cssVar.startsWith("--") ? option.cssVar : undefined)}
      <Text size="md" weight="medium" style={{ flex: 1, minWidth: 0, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {option.label}
      </Text>
      {option.detail && (
        <Text size="sm" variant="muted" style={{ whiteSpace: "nowrap" }}>
          {option.detail}
        </Text>
      )}
      {isDefault && <DefaultBadge />}
    </Button>
  );
}

/**
 * Choose a colour token: a button showing the current one, opening a popover that lists the
 * colours by name, each with its thumbnail, grouped as the design system groups them.
 * `onClear` adds a "Default" entry.
 */
export function TokenPicker({
  label,
  currentLabel,
  currentVar,
  isDefault,
  groups,
  selectedId,
  defaultId,
  onPick,
  onReset,
  preview = (cssVar) => <Swatch cssVar={cssVar} />,
  disabled,
}: {
  label: string;
  /** The token shown on the button (the one in effect). */
  currentLabel: string;
  currentVar?: string;
  /** The one in effect is the component's own: the button says so. */
  isDefault?: boolean;
  groups: TokenGroup[];
  selectedId?: string;
  /** The option that is the component's default; choosing it calls `onReset`. */
  defaultId?: string;
  onPick: (option: TokenOption) => void;
  onReset?: () => void;
  preview?: Preview;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The tokens whose name (or value) contains every word typed.
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (o: TokenOption) => words.every((w) => `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(w));
  const shownGroups = groups.map((g) => ({ ...g, options: g.options.filter(matches) })).filter((g) => g.options.length > 0);
  const first = shownGroups[0]?.options[0];
  const choose = (option: TokenOption) => {
    if (option.id === defaultId && onReset) onReset();
    else onPick(option);
    setOpen(false);
  };
  // Opening the list brings the current token into view (there are dozens of rows).
  useEffect(() => {
    if (!open) return;
    setQuery("");
    // The popup mounts a moment after opening: look for the current row for a few frames.
    let frame = 0;
    let tries = 0;
    const look = () => {
      const row = document.querySelector<HTMLElement>('[data-token-list] [aria-pressed="true"]');
      const list = row?.closest<HTMLElement>("[data-token-list]");
      // Only the list scrolls: scrollIntoView would move the whole app when the popup reaches past the window.
      if (row && list) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - row.offsetHeight) / 2;
      else if (++tries < 20) frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            variant="secondary"
            size="md"
            aria-label={label}
            disabled={disabled}
            // Grows when needed: the token's name is shown whole, with the tag under it if there's no room beside.
            style={{ width: "100%", height: "auto", paddingBlock: "var(--sk-space-3)", justifyContent: "flex-start", gap: "var(--sk-space-4)", background: "var(--sk-color-surface-subtle)", borderRadius: "var(--sk-radius-lg)" }}
          >
            {preview(currentVar)}
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: "var(--sk-space-4)", rowGap: "var(--sk-space-1)", textAlign: "left", whiteSpace: "normal" }}>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{currentLabel}</span>
              {isDefault && <DefaultBadge />}
            </span>
          </Button>
        }
      />
      <PopoverPortal>
        <PopoverPositioner side="bottom" align="end" sideOffset={6} style={{ zIndex: 60 }}>
          <PopoverPopup aria-label={label} data-token-picker="" style={{ width: 320, padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ padding: "var(--sk-space-4)" }}>
              <Search
                label={`Search ${label.toLowerCase()}`}
                placeholder="Search tokens"
                value={query}
                onChange={(e: { target: { value: string } }) => setQuery(e.target.value)}
                onKeyDown={(e: React.KeyboardEvent) => {
                  if (e.key === "Enter" && first) {
                    e.preventDefault();
                    choose(first);
                  }
                }}
              />
            </div>
            <div style={{ maxHeight: 320, overflowY: "auto", padding: "0 var(--sk-space-2) var(--sk-space-2)" }} data-token-list="">
              <Stack gap="0">
                {shownGroups.map((group, i) => (
                  // Untitled groups (a lone "None", then the scale) share a title.
                  <Stack key={`${i}-${group.title}`} gap="0">
                    {group.title && (
                      <Text size="xs" weight="semibold" variant="subtle" style={{ padding: "var(--sk-space-5) var(--sk-space-4) var(--sk-space-2)" }}>
                        {group.title}
                      </Text>
                    )}
                    {group.options.map((option) => (
                      <TokenRow key={option.id} option={option} selected={option.id === selectedId} isDefault={option.id === defaultId} preview={preview} onPick={() => choose(option)} />
                    ))}
                  </Stack>
                ))}
                {shownGroups.length === 0 && (
                  <Text size="sm" variant="muted" style={{ padding: "var(--sk-space-5) var(--sk-space-4)" }}>
                    No token matches "{query.trim()}".
                  </Text>
                )}
              </Stack>
            </div>
          </PopoverPopup>
        </PopoverPositioner>
      </PopoverPortal>
    </PopoverRoot>
  );
}
