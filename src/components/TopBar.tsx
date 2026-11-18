import { useLocation, useNavigate } from "react-router-dom";
import { TabsList, TabsRoot, TabsTab } from "../ui";

export function TopBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const value = pathname.startsWith("/design-system") ? "design-system" : "canvas";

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
    </header>
  );
}
