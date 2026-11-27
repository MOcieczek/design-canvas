import type { ReactNode } from "react";
import { getComponent } from "../ds/registry";
import {
  Icon,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectList,
  SelectPopup,
  SelectPortal,
  SelectPositioner,
  SelectRoot,
  SelectTrigger,
  SelectValue,
} from "../ui";

/** The glyph, or a plain stand-in when the design system's icon set doesn't have it. */
function Glyph({ name, size, fallback }: { name: string; size: "sm" | "lg"; fallback: string }) {
  const G = getComponent(`icon:${name}`);
  return G ? (
    <Icon size={size}>
      <G />
    </Icon>
  ) : (
    <>{fallback}</>
  );
}

/**
 * The design system's Select, assembled the way its own example is: the trigger holds the value
 * and the chevron, each item its text and a check for the chosen one. Every select in the tool's
 * chrome goes through this, so none can lose the icon.
 */
export function DsSelect({
  items,
  value,
  onValueChange,
  label,
  placeholder,
  minWidth = 160,
  block = false,
}: {
  items: { label: ReactNode; value: string }[];
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  placeholder?: string;
  minWidth?: number;
  /** Fill the width it is given (a row in a panel). */
  block?: boolean;
}) {
  return (
    <SelectRoot items={items} value={value} onValueChange={onValueChange}>
      <SelectTrigger aria-label={label} style={block ? { width: "100%" } : { minWidth }}>
        <SelectValue placeholder={placeholder} />
        <SelectIcon>
          <Glyph name="NavArrowDown" size="lg" fallback="▾" />
        </SelectIcon>
      </SelectTrigger>
      <SelectPortal>
        <SelectPositioner sideOffset={4}>
          <SelectPopup>
            <SelectList>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  <SelectItemText>{item.label}</SelectItemText>
                  <SelectItemIndicator>
                    <Glyph name="Check" size="sm" fallback="✓" />
                  </SelectItemIndicator>
                </SelectItem>
              ))}
            </SelectList>
          </SelectPopup>
        </SelectPositioner>
      </SelectPortal>
    </SelectRoot>
  );
}
