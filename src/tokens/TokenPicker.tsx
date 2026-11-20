import { useState } from "react";
import { Button, PopoverPopup, PopoverPortal, PopoverPositioner, PopoverRoot, PopoverTrigger, Stack, Text } from "../ui";
import { asVar } from "./colors";

export type TokenOption = { id: string; label: string; cssVar: string };
export type TokenGroup = { title: string; options: TokenOption[] };

/** A colour swatch: painted by the token itself, so it is always what the design system renders. */
export function Swatch({ cssVar, size = 20 }: { cssVar?: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-block",
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "var(--sk-radius-md, 6px)",
        border: "1px solid var(--sk-color-border-strong, rgba(0,0,0,0.15))",
        background: cssVar ? asVar(cssVar) : "repeating-conic-gradient(var(--sk-color-border) 0% 25%, var(--sk-color-surface) 0% 50%) 50% / 8px 8px",
      }}
    />
  );
}

/**
 * Choose a colour token: a button showing the current one, opening a popover of
 * swatches grouped as the design system groups them. `none` adds a "clear" entry.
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
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button variant="outline" size="md" aria-label={label} disabled={disabled} style={{ minWidth: 140, justifyContent: "flex-start", gap: "var(--sk-space-4, 8px)" }}>
            <Swatch cssVar={currentVar} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentLabel}</span>
          </Button>
        }
      />
      <PopoverPortal>
        <PopoverPositioner side="bottom" align="end" sideOffset={6} style={{ zIndex: 60 }}>
          <PopoverPopup aria-label={label} style={{ width: 280, maxHeight: 340, overflowY: "auto" }}>
            <Stack gap="6">
              {onClear && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onClear();
                    setOpen(false);
                  }}
                  style={{ justifyContent: "flex-start", gap: "var(--sk-space-4, 8px)" }}
                >
                  <Swatch />
                  Default
                </Button>
              )}
              {groups.map((group) => (
                <Stack key={group.title} gap="4">
                  <Text size="xs" weight="semibold" variant="subtle">
                    {group.title}
                  </Text>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, 28px)", gap: "var(--sk-space-4, 8px)" }}>
                    {group.options.map((option) => (
                      <Button
                        key={option.id}
                        icon
                        variant="outline"
                        size="sm"
                        label={option.label}
                        title={option.label}
                        onClick={() => {
                          onPick(option);
                          setOpen(false);
                        }}
                        style={{
                          width: 28,
                          height: 28,
                          padding: 0,
                          background: asVar(option.cssVar),
                          outline: option.id === selectedId ? "2px solid var(--sk-color-ring)" : "none",
                          outlineOffset: 2,
                        }}
                      />
                    ))}
                  </div>
                </Stack>
              ))}
            </Stack>
          </PopoverPopup>
        </PopoverPositioner>
      </PopoverPortal>
    </PopoverRoot>
  );
}
