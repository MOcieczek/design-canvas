import { useMemo, useState } from "react";
import { getComponent, ICON_PREFIX, listIconNames } from "../ds/registry";
import { Button, Icon, PopoverPopup, PopoverPortal, PopoverPositioner, PopoverRoot, Search, Stack, Text } from "../ui";

const displayName = (component: string) => component.replace(ICON_PREFIX, "");

/**
 * Pick an icon from the design system's own icon library. Nothing is listed
 * until you start typing: the matches then open in a popover under the search
 * field, and choosing one closes it.
 */
export function IconPicker({ current, onPick }: { current?: string; onPick: (icon: string) => void }) {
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
