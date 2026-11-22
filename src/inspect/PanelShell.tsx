import type React from "react";
import type { ReactNode } from "react";
import { DrawerPopup, DrawerPortal, DrawerRoot, DrawerTitle, Stack } from "../ui";

/**
 * The inspector's floating panel: the design system's Drawer with no backdrop,
 * non-blocking, so the page behind stays usable. It hangs below the mode toggles
 * (which stay reachable) and is only as tall as its content, up to the bottom inset.
 */
export function PanelShell({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <DrawerRoot open modal={false} disablePointerDismissal onOpenChange={() => {}}>
      <DrawerPortal>
        <DrawerPopup
          variant="floating"
          initialFocus={false}
          aria-labelledby="inspect-title"
          style={{ width: 360, borderRadius: "var(--radius-panel)", top: "calc(4rem + var(--sk-space-4, 8px))", bottom: "auto", maxHeight: "calc(100vh - 4rem - var(--sk-space-4, 8px) - var(--sk-space-6, 16px))" }}
          onMouseDown={(e: React.MouseEvent) => e.stopPropagation()}
          onWheel={(e: React.WheelEvent) => e.stopPropagation()}
        >
          <Stack
            direction="row"
            align="center"
            justify="between"
            gap="4"
            style={{
              position: "sticky",
              top: 0,
              zIndex: 1,
              padding: "var(--sk-space-5, 12px) var(--sk-space-6, 16px)",
              background: "var(--sk-color-surface, #fff)",
              borderBottom: "1px solid var(--sk-color-border-subtle, rgba(0,0,0,0.1))",
            }}
          >
            <DrawerTitle id="inspect-title" style={{ padding: 0, font: "var(--sk-typography-body-lg-medium)", letterSpacing: "normal", minWidth: 0 }}>
              {title}
            </DrawerTitle>
            {actions && (
              <Stack direction="row" gap="2" style={{ flexShrink: 0 }}>
                {actions}
              </Stack>
            )}
          </Stack>
          <div>
            <Stack gap="6" style={{ padding: "var(--sk-space-5, 12px) var(--sk-space-6, 16px) var(--sk-space-6, 16px)" }}>
              {children}
            </Stack>
          </div>
        </DrawerPopup>
      </DrawerPortal>
    </DrawerRoot>
  );
}
