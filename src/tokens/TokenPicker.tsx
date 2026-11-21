import { useEffect, useState } from "react";
import type React from "react";
import { getComponent } from "../ds/registry";
import { Button, PopoverPopup, PopoverPortal, PopoverPositioner, PopoverRoot, PopoverTrigger, Search, Stack, Text } from "../ui";
import { asVar } from "./colors";

/** One colour in the list: `detail` is the muted second part (what a semantic colour points at). */
export type TokenOption = { id: string; label: string; cssVar: string; detail?: string };
export type TokenGroup = { title: string; options: TokenOption[] };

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

/** A row of the list: the colour's thumbnail, its name, and (muted) what it points at. */
function ColourRow({ option, selected, onPick }: { option: TokenOption; selected: boolean; onPick: () => void }) {
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      size="md"
      onClick={onPick}
      aria-pressed={selected}
      style={{ width: "100%", justifyContent: "flex-start", gap: "var(--sk-space-5)" }}
    >
      <Swatch cssVar={option.cssVar} />
      <Text size="md" weight="medium" style={{ flex: 1, minWidth: 0, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {option.label}
      </Text>
      {option.detail && (
        <Text size="sm" variant="muted" style={{ whiteSpace: "nowrap" }}>
          {option.detail}
        </Text>
      )}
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
  groups,
  selectedId,
  onPick,
  onClear,
  disabled,
}: {
  label: string;
  currentLabel: string;
  currentVar?: string;
  groups: TokenGroup[];
  selectedId?: string;
  onPick: (option: TokenOption) => void;
  onClear?: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The colours whose name (or what they point at) contains every word typed.
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (o: TokenOption) => words.every((w) => `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(w));
  const shownGroups = groups.map((g) => ({ ...g, options: g.options.filter(matches) })).filter((g) => g.options.length > 0);
  const showDefault = !!onClear && (words.length === 0 || words.every((w) => "default".includes(w)));
  const first = showDefault ? "default" : shownGroups[0]?.options[0];
  const choose = (option: TokenOption | "default") => {
    if (option === "default") onClear?.();
    else onPick(option);
    setOpen(false);
  };
  // Opening the list brings the current colour into view (there are dozens of rows).
  useEffect(() => {
    if (!open) return;
    setQuery("");
    // The popup mounts a moment after opening: look for the current row for a few frames.
    let frame = 0;
    let tries = 0;
    const look = () => {
      const row = document.querySelector('[data-token-list] [aria-pressed="true"]');
      if (row) row.scrollIntoView({ block: "center" });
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
          <Button variant="outline" size="md" aria-label={label} disabled={disabled} style={{ minWidth: 140, justifyContent: "flex-start", gap: "var(--sk-space-4)" }}>
            <Swatch cssVar={currentVar} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentLabel}</span>
          </Button>
        }
      />
      <PopoverPortal>
        <PopoverPositioner side="bottom" align="end" sideOffset={6} style={{ zIndex: 60 }}>
          <PopoverPopup aria-label={label} data-token-picker="" style={{ width: 320, padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ padding: "var(--sk-space-4)" }}>
              <Search
                label="Search colours"
                placeholder="Search colours"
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
                {showDefault && <ColourRow option={{ id: "", label: "Default", cssVar: "" }} selected={!selectedId} onPick={() => choose("default")} />}
                {shownGroups.map((group) => (
                  <Stack key={group.title} gap="0">
                    <Text size="xs" weight="semibold" variant="subtle" style={{ padding: "var(--sk-space-5) var(--sk-space-4) var(--sk-space-2)" }}>
                      {group.title}
                    </Text>
                    {group.options.map((option) => (
                      <ColourRow key={option.id} option={option} selected={option.id === selectedId} onPick={() => choose(option)} />
                    ))}
                  </Stack>
                ))}
                {!showDefault && shownGroups.length === 0 && (
                  <Text size="sm" variant="muted" style={{ padding: "var(--sk-space-5) var(--sk-space-4)" }}>
                    No colour matches "{query.trim()}".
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
