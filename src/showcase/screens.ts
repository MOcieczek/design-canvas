// The canvas's built-in showcase screens. They are a feature of the CANVAS,
// not of any design system: written in generic roles and resolved against
// whichever design system is active (resolve.ts), so every design system gets
// the same product pages to be judged on.
//
// Rules for editing these:
//  - Only roles from the canonical vocabulary below — never a design
//    system's own component name.
//  - Spacing is plain px (gap/padding/margin in `style`); it's snapped to the
//    active design system's nearest spacing token when resolved.
//  - No colors, borders or shadows: dividers are Separator, text tone is the
//    Text role's variant. Anything visual comes from the design system.
//
// Canonical vocabulary (prop values are the common-convention ones; a
// render-config `showcase` block remaps them for a design system that differs):
//   Stack{direction,align,justify,wrap}  Heading{level,size}
//   Text{variant: body|muted|subtle, size: xs..xl, weight: normal|medium|semibold}
//   Button{variant: default|secondary|outline|ghost, size: sm|md|lg}
//   Badge{variant: tag, color: gray|red|green|blue|purple}
//   Input  Textarea  Checkbox  Switch  Separator  ToggleGroup  Toggle  Form
//   FieldRoot  FieldLabel  FieldControl  FieldItem
//   IconButton{variant, size, label}  Avatar (children: initials)
//   Chip{leadingIcon, trailingIcon, selected}  Search{label, placeholder}
//   TextField{label, icon, helperText, optional, …}  RichTextarea{label, placeholder}
//   TabsRoot{defaultValue}  TabsList  TabsTab{value}
//   TooltipRoot  TooltipTrigger{render}  TooltipPortal  TooltipPositioner  TooltipPopup
//   DrawerRoot  DrawerTrigger{render}  DrawerPortal{container}  DrawerBackdrop  DrawerPopup  DrawerTitle  DrawerClose{render}
//   ModalRoot  ModalTrigger{render}  ModalPortal  ModalBackdrop  ModalPopup  ModalTitle  ModalDescription  ModalClose{render}
//   PopoverRoot  PopoverTrigger{render}  PopoverPortal  PopoverPositioner  PopoverPopup
//   RadioGroup{defaultValue}  Radio{value}  Dropzone{label, description}  DropzoneFileItem{name, status}  DatePicker
//   A prop whose value is an element (Chip's leadingIcon, TooltipTrigger's render)
//   is written { $node: <role node> }; { $frame: true } is the screen's own
//   artboard (the container for a Drawer/Modal portal, so it opens inside it).
//   Surface{tone: canvas|floating (panel)|toolbar (compact floating bar)}
//   Layout follows the design system's COMPOSITION rules where it has them: app
//   header, overlay choice (Modal = one task, Drawer = tabs + sections, Popover =
//   anchored picker), floating surfaces on the overlay elevation.
//   Surface{tone: canvas (editor grey) | page (app background) | sheet (the app's white content canvas)
//           | plain (a flat surface fill) | card (flat bordered card, no shadow) | floating | toolbar | pill,
//           + Stack's layout props}
//   Thumbnail{size sm|md|lg|xl, shape square|circle} + ThumbnailFallback (a logo/avatar tile)
//   SelectRoot{items, defaultValue}  SelectTrigger  SelectValue  SelectIcon
//   Icon{size sm|md|lg} wraps a canvas-owned Glyph{name} svg (chevron-down, settings, search,
//   user, mail, lock, calendar, plus, star, archive, trash, reply, bell, share, hand)
//   SelectPortal  SelectPositioner  SelectPopup  SelectList  SelectItem{value}  SelectItemText
import type { RoleNode, ShowcaseScreen } from "./types";

type Style = Record<string, unknown>;

const node = (role: string, props?: Record<string, unknown>, children?: (RoleNode | string)[] | string): RoleNode => ({
  role,
  ...(props ? { props } : {}),
  ...(children !== undefined ? { children } : {}),
});

const stack = (
  children: RoleNode[],
  o: { dir?: "row" | "column"; gap?: number; align?: string; justify?: string; wrap?: boolean; style?: Style } = {},
) =>
  node(
    "Stack",
    {
      direction: o.dir ?? "column",
      ...(o.align ? { align: o.align } : {}),
      ...(o.justify ? { justify: o.justify } : {}),
      ...(o.wrap ? { wrap: true } : {}),
      style: { gap: o.gap ?? 8, ...o.style },
    },
    children,
  );

const text = (t: string, o: { variant?: string; size?: string; weight?: string; style?: Style } = {}) =>
  node("Text", { ...(o.variant ? { variant: o.variant } : {}), ...(o.size ? { size: o.size } : {}), ...(o.weight ? { weight: o.weight } : {}), ...(o.style ? { style: o.style } : {}) }, t);

const heading = (t: string, level: number, size?: number) => node("Heading", { level, ...(size ? { size } : {}) }, t);

const button = (children: (RoleNode | string)[] | string, variant = "default", size = "md", style?: Style) =>
  node("Button", { variant, size, ...(style ? { style } : {}) }, children);

const badge = (t: string, color: string) => node("Badge", { variant: "tag", color }, t);
const separator = (orientation: "horizontal" | "vertical" = "horizontal", height?: number) =>
  node("Separator", { orientation, style: height ? { alignSelf: "center", height } : { alignSelf: "stretch" } });

const ELLIPSIS: Style = { display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

// ─────────────────────── Shared building blocks ───────────────────────

/** An element-valued prop. */
const slot = (n: RoleNode) => ({ $node: n });

// An icon the way a design system composes one: its Icon component around an svg.
const glyph = (name: string) => node("Glyph", { name });
const icon = (name: string, size: "sm" | "md" | "lg" = "md") => node("Icon", { size }, [glyph(name)]);

const iconButton = (name: string, label: string, variant = "ghost", size = "md") =>
  node("IconButton", { variant, size, label }, [icon(name, size === "sm" ? "sm" : "md")]);


/** A tooltip around any trigger element (the trigger renders as that element). */
const tip = (label: string, trigger: RoleNode) =>
  node("TooltipRoot", undefined, [
    node("TooltipTrigger", { render: slot(trigger) }),
    node("TooltipPortal", undefined, [node("TooltipPositioner", { sideOffset: 6 }, [node("TooltipPopup", undefined, label)])]),
  ]);

const chip = (label: string, o: { icon?: string; trailing?: string; selected?: boolean } = {}) =>
  node(
    "Chip",
    {
      ...(o.icon ? { leadingIcon: slot(glyph(o.icon)) } : {}),
      ...(o.trailing ? { trailingIcon: slot(glyph(o.trailing)) } : {}),
      ...(o.selected ? { selected: true } : {}),
    },
    label,
  );

const labelled = (children: RoleNode[]) => node("FieldRoot", undefined, [node("FieldItem", undefined, children)]);

const surface = (tone: "canvas" | "page" | "sheet" | "plain" | "card" | "floating" | "toolbar" | "pill", children: RoleNode[], o: { dir?: "row" | "column"; gap?: number; align?: string; justify?: string; style?: Style } = {}) =>
  node("Surface", { tone, direction: o.dir ?? "row", ...(o.align ? { align: o.align } : {}), ...(o.justify ? { justify: o.justify } : {}), style: { gap: o.gap ?? 4, ...o.style } }, children);

const sectionLabel = (t: string, style?: Style) => text(t, { variant: "subtle", size: "xs", weight: "semibold", style });

// ───────────────────── App shell (from the design system's composition rules) ─────────────────────
// A fixed 64px header on the page background, then the content canvas: a white
// sheet, rounded at the top and inset a little from the edges. Content columns
// are 672px; sections sit far apart, a heading sits close to its content.

/** A Thumbnail tile with its fallback: initials, or an icon. */
const thumb = (o: { shape?: "circle"; size?: "sm" | "md" | "lg" | "xl"; initials?: string; glyph?: string; label?: string } = {}) =>
  node("Thumbnail", { ...(o.shape ? { shape: o.shape } : {}), ...(o.size ? { size: o.size } : {}), "aria-label": o.label ?? o.initials ?? "Logo" }, [
    node("ThumbnailFallback", undefined, o.glyph ? [glyph(o.glyph)] : (o.initials ?? "")),
  ]);

const appHeader = (o: { name: string; placeholder: string; initials: string; extra?: RoleNode[] }) =>
  stack(
    [
      stack([thumb({ glyph: "building", label: o.name }), button([o.name, icon("chevron-down", "sm")], "ghost")], { dir: "row", gap: 8, align: "center", style: { width: 280 } }),
      stack([node("Search", { label: o.placeholder, placeholder: o.placeholder, style: { width: 672, maxWidth: "100%" } })], { dir: "row", justify: "center", style: { flex: 1, minWidth: 0 } }),
      stack([...(o.extra ?? []), thumb({ shape: "circle", initials: o.initials })], { dir: "row", gap: 8, align: "center", justify: "end", style: { width: 280 } }),
    ],
    { dir: "row", align: "center", justify: "between", gap: 16, style: { height: 64, padding: [0, 16], boxSizing: "border-box", flexShrink: 0 } },
  );

const appShell = (header: RoleNode, body: RoleNode[], dir: "row" | "column" = "column") =>
  surface(
    "page",
    [header, surface("sheet", body, { dir, gap: 0, style: { flex: 1, minHeight: 0, margin: [0, 8, 8], overflow: "hidden" } })],
    { dir: "column", gap: 0, style: { height: "100%", overflow: "hidden" } },
  );

/** The generic "row with a leading thumbnail and two-line text": title, muted
 * subtitle, optional actions. Rows butt directly against each other. */
const listRow = (o: { lead: RoleNode; title: string; subtitle: (RoleNode | string)[]; actions?: RoleNode[] }) =>
  stack(
    [
      o.lead,
      stack([text(o.title, { size: "lg", weight: "medium" }), stack(o.subtitle.map((x) => (typeof x === "string" ? text(x, { variant: "muted", size: "md" }) : x)), { dir: "row", gap: 6, align: "center" })], {
        gap: 0,
        style: { flex: 1, minWidth: 0 },
      }),
      ...(o.actions ? [stack(o.actions, { dir: "row", gap: 0, align: "center" })] : []),
    ],
    { dir: "row", gap: 16, align: "center", style: { padding: [12, 16], boxSizing: "border-box" } },
  );

// ───────────────────────────── Inbox ─────────────────────────────

const nav = (label: string, glyphName: string, count?: string, active = false) =>
  button(
    [
      stack([icon(glyphName, "sm"), text(label, { size: "sm", weight: active ? "medium" : "normal" })], { dir: "row", gap: 8, align: "center" }),
      ...(count ? [text(count, { variant: "muted", size: "xs" })] : []),
    ],
    active ? "secondary" : "ghost",
    "sm",
    { width: "100%", justifyContent: "space-between" },
  );

const sidebar = stack(
  [
    button([icon("plus", "sm"), "Compose"], "default", "md", { width: "100%" }),
    stack([sectionLabel("Mail", { padding: [0, 8] }), nav("Inbox", "mail", "10", true), nav("Starred", "star"), nav("Reminders", "bell", "8"), nav("Replies", "reply", "3"), nav("Archive", "archive"), nav("Trash", "trash")], { gap: 2 }),
    stack(
      [
        sectionLabel("Labels", { padding: [0, 8] }),
        stack([chip("Customers", { icon: "user" }), chip("User feedback", { icon: "star" }), chip("Team", { icon: "user" }), chip("Receipts"), chip("Newsletters")], { dir: "row", gap: 6, wrap: true, style: { padding: [0, 8] } }),
      ],
      { gap: 8 },
    ),
  ],
  { gap: 16, style: { width: 264, flexShrink: 0, padding: 16, overflowY: "auto", boxSizing: "border-box" } },
);

type Mail = { from: string; initials: string; time: string; subject: string; snippet: string; tags?: [string, string][]; count?: string; unread?: boolean };

const mailRow = (m: Mail) =>
  stack(
    [
      thumb({ shape: "circle", size: "md", initials: m.initials, label: m.from }),
      stack(
        [
          stack(
            [
              stack([text(m.from, { size: "sm", weight: m.unread ? "semibold" : "normal" }), ...(m.count ? [text(m.count, { variant: "muted", size: "xs" })] : [])], {
                dir: "row",
                gap: 6,
                align: "baseline",
              }),
              text(m.time, { variant: "muted", size: "xs" }),
            ],
            { dir: "row", gap: 8, align: "baseline", justify: "between" },
          ),
          text(m.subject, { size: "sm", weight: m.unread ? "semibold" : "normal", style: ELLIPSIS }),
          text(m.snippet, { variant: "muted", size: "sm", style: ELLIPSIS }),
          ...(m.tags ? [stack(m.tags.map(([t, c]) => badge(t, c)), { dir: "row", gap: 6, wrap: true })] : []),
        ],
        { gap: 4, style: { flex: 1, minWidth: 0 } },
      ),
    ],
    { dir: "row", gap: 12, align: "start", style: { padding: [12, 16], boxSizing: "border-box" } },
  );

const today: Mail[] = [
  { from: "Nate", initials: "N", time: "3:05 PM", subject: "Scape - demo?", snippet: "Hey - I'm leading sales/GTM and would be interested to see a demo of Scape. How is early next week?", tags: [["Reply", "red"]], unread: true },
  { from: "Felix, Moritz, Elis", initials: "F", time: "2:52 PM", subject: "Feedback on this draft", snippet: "Will be out in the next release! Thanks for sharing the feedback.", tags: [["User feedback", "blue"]], count: "13" },
  { from: "Melvin, Josh, Nate", initials: "M", time: "2:31 PM", subject: "Next steps - Scape", snippet: "Looped in our RevOps lead too. We suggest an expansion to 200 seats as a next step, and that we", tags: [["Customers", "green"], ["Reply", "red"]], count: "26", unread: true },
  { from: "Ludvig, Theo", initials: "L", time: "2:10 PM", subject: "Improved email ingestion latencies", snippet: "Yes, that would be an easy fix from here. Not sure if anyone has managed to make it this fast,", tags: [["Team", "purple"]], count: "3", unread: true },
  { from: "Hugo", initials: "H", time: "12:50 PM", subject: "Congrats on the launch", snippet: "Congrats on launching Scape! Been trying it and really loved using it so far - the replies are", tags: [["User feedback", "blue"]], unread: true },
];
const yesterday: Mail[] = [
  { from: "Ebba", initials: "E", time: "11:20 AM", subject: "Re: Offsite dates", snippet: "It's planned for the 11-13th of September - would be so fun if you could make it." },
  { from: "Theo, Rebecca", initials: "T", time: "10:42 AM", subject: "Calendar invite moved", snippet: "All good! Moved the invite, does that time work?", count: "2" },
  { from: "Tom", initials: "T", time: "9:15 AM", subject: "Speed feedback", snippet: "Absolutely blown away by the speed!!!!! Also loving the reply suggestions, not sure how it managed to catch that we", tags: [["Customers", "green"]], count: "26" },
];

const groupLabel = (t: string) => sectionLabel(t, { padding: [12, 16, 6] });

const threadList = stack(
  [
    stack(
      [
        stack([heading("Inbox", 2, 3), badge("10 unread", "blue")], { dir: "row", gap: 8, align: "center", justify: "between" }),
        node("TabsRoot", { defaultValue: "all" }, [
          node("TabsList", undefined, [node("TabsTab", { value: "all" }, "All"), node("TabsTab", { value: "unread" }, "Unread"), node("TabsTab", { value: "mentions" }, "Mentions")]),
        ]),
        stack([chip("Customers", { icon: "user", selected: true }), chip("Reply", { icon: "reply" }), chip("This week", { icon: "calendar", trailing: "chevron-down" })], { dir: "row", gap: 6, wrap: true }),
      ],
      { gap: 12, style: { padding: 16 } },
    ),
    separator(),
    stack([groupLabel("Today"), ...today.map(mailRow), groupLabel("Yesterday"), ...yesterday.map(mailRow)], {
      gap: 0,
      style: { overflowY: "auto", flex: 1, minHeight: 0 },
    }),
  ],
  { gap: 0, style: { width: 440, flexShrink: 0, minHeight: 0 } },
);

const para = (t: string) => text(t, { size: "md", style: { display: "block" } });

const reading = stack(
  [
    stack(
      [
        stack([tip("Archive", iconButton("archive", "Archive")), tip("Star", iconButton("star", "Star")), tip("Delete", iconButton("trash", "Delete"))], { dir: "row", gap: 4 }),
        stack([button("Snooze", "outline", "sm"), tip("Share thread", iconButton("share", "Share thread"))], { dir: "row", gap: 8, align: "center" }),
      ],
      { dir: "row", justify: "between", align: "center" },
    ),
    separator(),
    stack(
      [
        stack([heading("Next steps - Scape", 2, 3), stack([thumb({ shape: "circle", size: "sm", initials: "M", label: "Melvin" }), stack([text("Melvin, Josh, Nate", { size: "sm", weight: "semibold" }), text("to me · 2:31 PM", { variant: "muted", size: "xs" })], { gap: 0 })], { dir: "row", gap: 10, align: "center" })], { gap: 10 }),
        stack([badge("Customers", "green"), badge("Reply", "red")], { dir: "row", gap: 6 }),
      ],
      { dir: "row", gap: 16, align: "start", justify: "between" },
    ),
    stack(
      [
        para("Hi team,"),
        para("Looped in our RevOps lead too. We suggest an expansion to 200 seats as a next step, and that we start with the sales and support teams next month."),
        para("Could you send over pricing for the larger tier, along with the security questionnaire? Happy to jump on a call Thursday if that's easier."),
        para("Thanks again - the whole team has been loving it."),
      ],
      { gap: 12 },
    ),
    separator(),
    stack(
      [
        node("RichTextarea", { label: "Reply", placeholder: "Write a reply…", style: { width: "100%", boxSizing: "border-box" } }),
        stack([labelled([node("Switch", { defaultChecked: true }), node("FieldLabel", undefined, "Archive after sending")]), stack([button("Discard", "outline"), button("Send reply", "default")], { dir: "row", gap: 8 })], {
          dir: "row",
          align: "center",
          justify: "between",
        }),
      ],
      { gap: 12 },
    ),
  ],
  { gap: 16, style: { flex: 1, minWidth: 0, padding: 24, overflowY: "auto", boxSizing: "border-box" } },
);

const inbox: ShowcaseScreen = {
  id: "showcase-inbox",
  name: "Inbox",
  frame: { width: 1280, height: 800 },
  root: appShell(appHeader({ name: "Acme Mail", placeholder: "Search mail", initials: "MO" }), [sidebar, separator("vertical"), threadList, separator("vertical"), reading], "row"),
};

// ───────────────────────────── Log in ─────────────────────────────

const loginForm = stack(
  [
    stack([icon("lock", "lg"), heading("Welcome back", 1, 3), text("Log in with your email to continue.", { variant: "muted", size: "sm" })], { gap: 8, align: "start" }),
    node("TabsRoot", { defaultValue: "login" }, [node("TabsList", undefined, [node("TabsTab", { value: "login" }, "Log in"), node("TabsTab", { value: "signup" }, "Sign up")])]),
    node("Form", undefined, [
      stack(
        [
          node("TextField", { label: "Email", type: "email", placeholder: "you@example.com", icon: slot(glyph("mail")), style: { width: "100%" } }),
          node("TextField", { label: "Password", type: "password", placeholder: "Enter your password", icon: slot(glyph("lock")), helperText: "At least 8 characters.", style: { width: "100%" } }),
          stack([labelled([node("Checkbox"), node("FieldLabel", undefined, "Remember me")]), button("Forgot password?", "ghost", "sm")], { dir: "row", gap: 8, align: "center", justify: "between" }),
          button("Log in", "default", "lg", { width: "100%" }),
        ],
        { gap: 16 },
      ),
    ]),
    separator(),
    stack(
      [
        button([icon("user", "sm"), "Continue with SSO"], "outline", "lg", { width: "100%" }),
        stack([text("Don't have an account?", { variant: "muted", size: "sm" }), button("Sign up", "ghost", "sm")], { dir: "row", gap: 4, align: "center", justify: "center" }),
      ],
      { gap: 12 },
    ),
  ],
  { gap: 20, style: { width: 380 } },
);

const login: ShowcaseScreen = {
  id: "showcase-login",
  name: "Log in",
  frame: { width: 1280, height: 800 },
  root: stack([loginForm], { align: "center", justify: "center", style: { height: "100%", padding: 24, boxSizing: "border-box" } }),
};

// ───────────────────────── Design canvas ─────────────────────────
// An infinite-canvas editor, composed the way the design system's COMPOSITION
// rules describe an app header: a flat 64px bar of three clusters — project
// (thumbnail + picker), view tabs, actions — and one floating tool bar. Nothing
// else: the canvas stays empty so the controls are what's judged.

const projects = ["Acme website", "Mobile app redesign", "Brand guidelines"];

// A project picker is anchored and non-blocking → Popover (COMPOSITION §1), with
// a ghost Button as its trigger and rows that step down one radius.
const projectPicker = node("PopoverRoot", undefined, [
  node("PopoverTrigger", { render: slot(button([projects[0], icon("chevron-down", "sm")], "ghost")) }),
  node("PopoverPortal", undefined, [
    node("PopoverPositioner", { sideOffset: 8, align: "start" }, [
      node("PopoverPopup", { "aria-label": "Switch project" }, [
        stack(projects.map((p) => button(p, "ghost", "md", { width: "100%", justifyContent: "flex-start" })), { gap: 0, style: { minWidth: 220 } }),
      ]),
    ]),
  ]),
]);

// Modal = one focused task (COMPOSITION §4): title + close, body, then a
// right-aligned actions row.
const shareModal = node("ModalRoot", undefined, [
  node("ModalTrigger", { render: slot(button("Share", "default")) }),
  node("ModalPortal", undefined, [
    node("ModalBackdrop"),
    node("ModalPopup", { "aria-labelledby": "share-title" }, [
      stack([node("ModalTitle", { id: "share-title" }, "Share this project"), node("ModalClose", { render: slot(iconButton("close", "Close", "ghost", "sm")) })], { dir: "row", justify: "between", align: "center" }),
      node("TextField", { label: "Invite people", placeholder: "Add people by email", icon: slot(glyph("mail")), style: { width: "100%" } }),
      stack([node("ModalClose", { render: slot(button("Cancel", "secondary")) }), button("Send invite", "default")], { dir: "row", justify: "end", gap: 12 }),
    ]),
  ]),
]);

const editorHeader = stack(
  [
    stack([node("Thumbnail"), projectPicker], { dir: "row", gap: 8, align: "center" }),
    node("TabsRoot", { defaultValue: "design", style: { position: "absolute", left: "50%", transform: "translateX(-50%)" } }, [node("TabsList", undefined, [node("TabsTab", { value: "design" }, "Design"), node("TabsTab", { value: "prototype" }, "Prototype")])]),
    stack([tip("Settings", iconButton("settings", "Settings", "outline")), button("Preview", "outline"), separator("vertical", 32), shareModal], { dir: "row", gap: 8, align: "center" }),
  ],
  { dir: "row", align: "center", justify: "between", style: { position: "absolute", top: 12, left: 16, right: 16, height: 40 } },
);

// The floating tool bar: tools, a shape menu, a divider, then close.
const tool = (name: string, label: string) => tip(label, iconButton(name, label, "ghost"));
const toolbar = surface(
  "pill",
  [
    tool("cursor", "Select"),
    tool("pencil", "Draw"),
    stack([tool("square", "Shape"), tip("More shapes", iconButton("chevron-down", "More shapes", "ghost", "sm"))], { dir: "row", gap: 0, align: "center" }),
    tool("text", "Text"),
    separator("vertical", 32),
    tool("close", "Close"),
  ],
  { gap: 8, align: "center", style: { position: "absolute", bottom: 24, left: "50%", transform: "translateX(-50%)", padding: [8, 16] } },
);

const editor: ShowcaseScreen = {
  id: "showcase-editor",
  name: "Design canvas",
  frame: { width: 1280, height: 800 },
  root: surface("canvas", [editorHeader, toolbar], { dir: "column", gap: 0, style: { position: "relative", height: "100%", overflow: "hidden" } }),
};

// ───────────────────────────── Dashboard ─────────────────────────────
// The app shell with a dashboard in it (greeting, a status row, a list of
// recent plans, flat knowledge-base cards, filterable templates) and the edge
// Settings drawer open over it (Header → Tabs → labelled sections).

const sectionHead = (t: string, trailing?: RoleNode) =>
  trailing ? stack([heading(t, 2, 3), trailing], { dir: "row", align: "center", justify: "between" }) : heading(t, 2, 3);

const planRow = (name: string, initials: string, first = false) =>
  listRow({
    lead: thumb({ initials, label: name }),
    title: name,
    subtitle: [icon("play", "sm"), "Active"],
    actions: first ? [button("Open", "ghost"), iconButton("more", "More", "ghost")] : undefined,
  });

const templateRow = (name: string, edited: string, withActions = false) =>
  listRow({
    lead: thumb({ glyph: "page", label: name }),
    title: name,
    subtitle: ["Draft", "·", `Edited ${edited}`],
    actions: withActions ? [button("Share", "ghost"), iconButton("edit", "Edit", "ghost"), iconButton("more", "More", "ghost")] : undefined,
  });

const kbCard = (title: string, description: string) =>
  surface("card", [thumb({ shape: "circle", glyph: "archive", label: title }), text(title, { size: "lg", weight: "medium" }), text(description, { variant: "muted", size: "md" })], {
    dir: "column",
    gap: 16,
    style: { flex: 1, padding: 16, boxSizing: "border-box" },
  });

const dashboardColumn = stack(
  [
    heading("Hey, Eugene", 1, 1),
    listRow({ lead: thumb({ glyph: "building", label: "HubSpot" }), title: "HubSpot synced", subtitle: ["3 connections", "·", "Last sync: 10:46 PM May 21st"] }),
    stack(
      [
        sectionHead("Recent plans"),
        stack([planRow("Onboarding plan for Passport Ltd", "P", true), planRow("Onboarding plan for Kaspi Bank", "K"), planRow("Onboarding plan for Arrows Inc", "A")], { gap: 0 }),
        button("View 6 more plans", "ghost", "md", { width: "100%" }),
      ],
      { gap: 24 },
    ),
    stack(
      [
        sectionHead("Knowledge base"),
        stack([kbCard("How-to use templates", "A few best practices for getting the most out of Arrows templates."), kbCard("Invite your customers", "Share a plan with the people who need to follow it."), iconButton("chevron-right", "Next", "outline")], {
          dir: "row",
          gap: 16,
          align: "center",
        }),
      ],
      { gap: 24 },
    ),
    stack(
      [
        sectionHead("Templates", stack([chip("My templates", { selected: true }), chip("Archive", { icon: "archive" })], { dir: "row", gap: 8 })),
        stack([templateRow("Onboarding plan for Passport Ltd", "4 min ago"), templateRow("Onboarding plan for Kaspi Bank", "2 days ago", true), templateRow("Onboarding plan for Arrows Inc", "2 days ago")], { gap: 0 }),
      ],
      { gap: 24 },
    ),
  ],
  { gap: 48, style: { width: 672, flexShrink: 0 } },
);

// One section of a drawer: its label, the divider directly under it, then the content.
const drawerSection = (label: string, content: RoleNode[]) => stack([text(label, { size: "md", weight: "medium" }), separator(), ...content], { gap: 16 });

const optionRow = (value: string, label: string, indent = false) =>
  node("FieldRoot", { style: { width: "100%" } }, [
    node("FieldItem", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", ...(indent ? { paddingLeft: 16 } : {}) } }, [
      node("FieldLabel", undefined, label),
      value === "check" ? node("Checkbox") : node("Radio", { value }),
    ]),
  ]);

const member = (name: string, ago: string, email: string) =>
  listRow({
    lead: thumb({ shape: "circle", initials: name[0], label: name }),
    title: name,
    subtitle: [email],
    actions: [button([ago ? "Admin" : "Admin", icon("chevron-down", "sm")], "ghost"), iconButton("more", "More", "ghost")],
  });

const drawerPanel = node("DrawerPortal", { container: { $frame: true } }, [
  node("DrawerBackdrop"),
  node("DrawerPopup", { "aria-labelledby": "settings-title", style: { height: "100%" } }, [
    surface("plain", [node("DrawerTitle", { id: "settings-title", style: { padding: 0 } }, "Settings"), node("DrawerClose", { render: slot(iconButton("close", "Close", "ghost", "sm")) })], {
      dir: "row",
      justify: "between",
      align: "center",
      style: { position: "sticky", top: 0, zIndex: 1, padding: [16, 24] },
    }),
    node("TabsRoot", { defaultValue: "members", style: { padding: [0, 24, 24] } }, [
      node("TabsList", undefined, ["Profile", "Company", "Members", "Attributes", "Billing"].map((t) => node("TabsTab", { value: t.toLowerCase(), style: { flex: 1 } }, t))),
      node("TabsPanel", { value: "members" }, [
        stack(
          [
            drawerSection("Invite team members", [
              stack([node("TextField", { "aria-label": "Email", placeholder: "name@company.com", style: { flex: 1 } }), button("Invite", "default")], { dir: "row", gap: 12, align: "center" }),
            ]),
            drawerSection("Your team", [member("Farzad Ban", "16 hrs ago", "farzad@openpurpose.com"), member("Eugene Olefir", "2 days ago", "eugene@openpurpose.com")]),
            drawerSection("Who can access plans by default", [
              node("RadioGroup", { "aria-label": "Default access", defaultValue: "invited", style: { gap: 16 } }, [
                optionRow("url", "Anyone with URL"),
                optionRow("invited", "Only invited participants"),
                optionRow("check", "Allow external participants to invite others", true),
                optionRow("check", "Allow anyone with an email from the customer domain", true),
              ]),
            ]),
          ],
          { gap: 48, style: { paddingTop: 24 } },
        ),
      ]),
    ]),
  ]),
]);

const dashboard: ShowcaseScreen = {
  id: "showcase-dashboard",
  name: "Dashboard",
  frame: { width: 1280, height: 800 },
  root: node("DrawerRoot", { defaultOpen: true, modal: false, disablePointerDismissal: true }, [
    appShell(appHeader({ name: "Wayward Group", placeholder: "Search plan, customers, templates", initials: "E" }), [stack([dashboardColumn], { align: "center", style: { flex: 1, minHeight: 0, overflowY: "auto", padding: [48, 24], boxSizing: "border-box" } })]),
    drawerPanel,
  ]),
};

export const SHOWCASE_SCREENS: ShowcaseScreen[] = [inbox, login, editor, dashboard];
