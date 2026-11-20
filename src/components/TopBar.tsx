import { useLocation, useNavigate } from "react-router-dom";
import { getComponent } from "../ds/registry";
import { Icon, TabsList, TabsRoot, TabsTab, Toggle, ToggleGroup } from "../ui";
import { useSelection, type Mode } from "../state/selection";
import { ProjectSwitcher } from "./ProjectSwitcher";

/** One mode of the view / inspect / create switch: an icon-only toggle. */
function ModeToggle({ value, label, icon, fallback }: { value: string; label: string; icon: string; fallback: string }) {
  const Glyph = getComponent(`icon:${icon}`);
  return (
    <Toggle value={value} aria-label={label}>
      {Glyph ? (
        <Icon size="md">
          <Glyph />
        </Icon>
      ) : (
        fallback
      )}
    </Toggle>
  );
}

export function TopBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { mode, setMode } = useSelection();
  const value = pathname.startsWith("/design-system") ? "design-system" : "canvas";
  // The design system page has no frames to create in: just view and inspect.
  const onDesignSystem = value === "design-system";

  // Floats over the page (no bar background, no border): the canvas / design
  // system surface runs edge to edge underneath, and only the tabs themselves
  // take pointer events, so panning/dragging right up to the top still works.
  // The tabs are the active design system's own Tabs.
  return (
    <header className="absolute inset-x-0 top-0 z-20 h-12 flex items-center justify-center pointer-events-none">
      <TabsRoot value={value} onValueChange={(next: string) => navigate(`/${next}`)} className="pointer-events-auto">
        <TabsList>
          <TabsTab value="design-system">Design System</TabsTab>
          <TabsTab value="canvas">Canvas</TabsTab>
        </TabsList>
      </TabsRoot>
      {!onDesignSystem && (
        <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-auto">
          <ProjectSwitcher />
        </div>
      )}
      <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-auto">
        {/* View / inspect / create: exactly one is always on — pressing the active one does nothing. */}
        <ToggleGroup
          aria-label={onDesignSystem ? "Design system mode" : "Canvas mode"}
          value={[onDesignSystem && mode === "create" ? "inspect" : mode]}
          onValueChange={(next: string[]) => {
            if (next.length > 0) setMode(next[0] as Mode);
          }}
        >
          <ModeToggle value="view" label="View" icon="Eye" fallback="View" />
          <ModeToggle value="inspect" label="Inspect" icon="Search" fallback="Inspect" />
          {!onDesignSystem && <ModeToggle value="create" label="Create" icon="EditPencil" fallback="Create" />}
        </ToggleGroup>
      </div>
    </header>
  );
}
