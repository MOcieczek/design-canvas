import { useState, type ReactNode } from "react";
import { getComponent } from "../ds/registry";
import { Button, Icon, Stack, Text } from "../ui";

/** The width of the label column: every control in the panel starts at the same x. */
const LABEL_WIDTH = 92;

/** A titled group in an inspector panel. The title row folds the group away. */
export function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = getComponent(`icon:${open ? "NavArrowUp" : "NavArrowDown"}`);
  return (
    <Stack gap="4">
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ width: "100%", justifyContent: "space-between", paddingInline: 0, height: "auto", minHeight: 0 }}
      >
        <Text size="sm" weight="semibold" style={{ color: "inherit" }}>
          {title}
        </Text>
        {Chevron && (
          <Icon size="sm">
            <Chevron />
          </Icon>
        )}
      </Button>
      {open && children}
    </Stack>
  );
}

/** A label with its control, in two aligned columns. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `${LABEL_WIDTH}px minmax(0, 1fr)`, alignItems: "center", columnGap: "var(--sk-space-5)" }}>
      <Text size="sm" variant="muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={label}>
        {label}
      </Text>
      <div style={{ minWidth: 0, display: "flex", alignItems: "center" }}>{children}</div>
    </div>
  );
}
