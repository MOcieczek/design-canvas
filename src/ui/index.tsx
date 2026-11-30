import { createElement, forwardRef, type ComponentType, type ReactNode } from "react";
import { getComponent } from "../ds/registry";

/**
 * The canvas's own interface (top bar, sidebar, frame headers, dialogs) is
 * built from the ACTIVE design system's components — whatever workspace.json
 * points at — so the tool is a live test of it: restyle a component in the
 * design system and the canvas chrome changes with it.
 *
 * Chrome code imports from here, never from a design system directly. Each
 * export resolves to the design system's component of that name (read from the
 * same registry the Design System tab uses) and falls back to a plain,
 * unstyled element when the design system has none, so a partial design system
 * still gives a working (if bare) tool. Props follow the common conventions
 * (variant/size on Button, direction on Stack, …); the components are typed
 * loosely on purpose, since the design system decides the real prop types.
 */

type AnyProps = Record<string, any>;

// Props only a design system's component understands — dropped by fallbacks so
// they don't land on a DOM element as unknown attributes.
const DS_ONLY = ["variant", "size", "icon", "weight", "direction", "gap", "align", "justify", "wrap", "tone", "render"];

function plain(tag: string, extra?: (props: AnyProps) => AnyProps): ComponentType<any> {
  return forwardRef<any, AnyProps>(function Plain(props, ref) {
    const clean: AnyProps = { ...props };
    for (const key of DS_ONLY) delete clean[key];
    if (typeof clean.label === "string") {
      clean["aria-label"] = clean.label;
      delete clean.label;
    }
    return createElement(tag, { ...clean, ...extra?.(props), ref });
  });
}

const pick = (name: string, fallback: ComponentType<any>): ComponentType<any> => getComponent(name) ?? fallback;

const Passthrough = ({ children }: { children?: ReactNode }) => <>{children}</>;
const Nothing = () => null;

export const Button = pick("Button", plain("button", (p) => ({ type: p.type ?? "button" })));
export const Text = pick("Text", plain("span"));
export const Heading = pick("Heading", plain("h2"));
export const Stack = pick(
  "Stack",
  plain("div", (p) => ({
    style: { display: "flex", flexDirection: p.direction ?? "column", alignItems: p.align, justifyContent: p.justify, flexWrap: p.wrap ? "wrap" : undefined, ...p.style },
  })),
);
export const Separator = pick("Separator", plain("hr"));
export const Chip = pick("Chip", plain("span"));
export const Badge = pick("Badge", plain("span"));
export const Textarea = pick("Textarea", plain("textarea"));
export const Icon = pick("Icon", plain("span"));
export const TextField = pick("TextField", plain("input"));
export const Input = pick("Input", plain("input"));

// Side-panel page navigation. The fallback item is a plain button that marks the
// active entry with aria-current.
export const NavRoot = pick("NavRoot", plain("nav"));
export const NavItem = pick(
  "NavItem",
  forwardRef<HTMLButtonElement, AnyProps>(function PlainNavItem({ active, render: _render, icon: _icon, ...rest }, ref) {
    return <button ref={ref} type="button" aria-current={active ? "page" : undefined} {...rest} />;
  }),
);

export const TabsRoot = pick("TabsRoot", plain("div"));
export const TabsList = pick("TabsList", plain("div", () => ({ role: "tablist" })));
export const TabsTab = pick("TabsTab", plain("button", () => ({ type: "button", role: "tab" })));

/** Whether the design system ships a Modal (else callers use their own dialog). */
export const hasModal = Boolean(getComponent("ModalRoot") && getComponent("ModalPopup"));
export const ModalRoot = pick("ModalRoot", Passthrough);
export const ModalPortal = pick("ModalPortal", Passthrough);
export const ModalBackdrop = pick("ModalBackdrop", Nothing);
export const ModalPopup = pick("ModalPopup", plain("div"));
export const ModalTitle = pick("ModalTitle", plain("h2"));
export const ModalDescription = pick("ModalDescription", plain("p"));
export const ModalClose = pick("ModalClose", plain("button", () => ({ type: "button" })));

export const TooltipRoot = pick("TooltipRoot", Passthrough);
export const TooltipTrigger = pick(
  "TooltipTrigger",
  ({ render, children, ...rest }: AnyProps) => render ?? <button type="button" {...rest}>{children}</button>,
);
export const TooltipPortal = pick("TooltipPortal", Nothing);
export const TooltipPositioner = pick("TooltipPositioner", Nothing);
export const TooltipPopup = pick("TooltipPopup", Nothing);

// Scrolling: the design system's ScrollArea replaces the browser's native
// scrollbar. Fallbacks are a plain scrollable box (native bar) with no track.
export const ScrollAreaRoot = pick("ScrollAreaRoot", plain("div"));
export const ScrollAreaViewport = pick("ScrollAreaViewport", plain("div", (p) => ({ style: { overflow: "auto", ...p.style } })));
export const ScrollAreaScrollbar = pick("ScrollAreaScrollbar", Nothing);
export const ScrollAreaThumb = pick("ScrollAreaThumb", Nothing);

/** A region that scrolls with the design system's scrollbar. Fills its parent
 * (give the parent a height); `className` styles the scrolling content wrapper. */
export function Scroll({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <ScrollAreaRoot style={{ height: "100%", minHeight: 0 }}>
      <ScrollAreaViewport style={{ height: "100%" }}>
        <div className={className}>{children}</div>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar orientation="vertical">
        <ScrollAreaThumb />
      </ScrollAreaScrollbar>
    </ScrollAreaRoot>
  );
}

export const Switch = pick("Switch", plain("input", () => ({ type: "checkbox" })));
export const Toggle = pick("Toggle", plain("button", () => ({ type: "button" })));
export const ToggleGroup = pick("ToggleGroup", plain("div"));
export const Search = pick("Search", plain("input", () => ({ type: "search" })));
export const Dropzone = pick(
  "Dropzone",
  forwardRef<HTMLInputElement, AnyProps>(function PlainDropzone({ accept, multiple, disabled, onFilesSelected }, ref) {
    return <input ref={ref} type="file" accept={accept} multiple={multiple} disabled={disabled} onChange={(e) => e.target.files && onFilesSelected?.(e.target.files)} />;
  }),
);

export const SelectRoot = pick("SelectRoot", Passthrough);
export const SelectTrigger = pick("SelectTrigger", plain("button", () => ({ type: "button" })));
export const SelectValue = pick("SelectValue", plain("span"));
export const SelectIcon = pick("SelectIcon", plain("span"));
export const SelectPortal = pick("SelectPortal", Passthrough);
export const SelectPositioner = pick("SelectPositioner", plain("div"));
export const SelectPopup = pick("SelectPopup", plain("div"));
export const SelectList = pick("SelectList", plain("div"));
export const SelectItem = pick("SelectItem", plain("div"));
export const SelectItemText = pick("SelectItemText", plain("span"));
export const SelectItemIndicator = pick("SelectItemIndicator", plain("span"));

export const DrawerRoot = pick("DrawerRoot", Passthrough);
export const DrawerPortal = pick("DrawerPortal", Passthrough);
export const DrawerPopup = pick("DrawerPopup", plain("aside"));
export const DrawerTitle = pick("DrawerTitle", plain("h2"));
/** Whether the design system ships a Drawer (else the inspector draws its own panel). */
export const hasDrawer = Boolean(getComponent("DrawerRoot") && getComponent("DrawerPopup"));

export const PopoverRoot = pick("PopoverRoot", Passthrough);
export const PopoverTrigger = pick("PopoverTrigger", ({ render, children, ...rest }: AnyProps) => render ?? <button type="button" {...rest}>{children}</button>);
export const PopoverPortal = pick("PopoverPortal", Passthrough);
export const PopoverPositioner = pick("PopoverPositioner", plain("div"));
export const PopoverPopup = pick("PopoverPopup", plain("div"));
