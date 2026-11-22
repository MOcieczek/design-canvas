"""Five more reference screens: edge Drawer (Settings panel), floating Drawer
(analytics), a dedicated Settings page shell, a Content/task-detail page, and
a second Modal with nested-checklist content. Extends reference-screens.py —
see docs/authoring-specs.md and Skeptic DS's COMPOSITION.md §§7, 9, 10, 11.
Run: python3 scripts/author-specs/reference-screens-2.py

Content is invented: business "Skeptic", people Tomasz Keaton / Aiko Devereux
/ Priya Nakamura, customers Brightwell Ltd / Harbor & Finch / Lumen Works.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import *  # noqa: F401,F403,E402
from helpers import (  # noqa: E402
    S, node, stack, text, icon, thumb, button, icon_button, list_row, muted,
    status, header, canvas, page, section, plan_rows, write_spec,
)


def person_row(name, email, initials, role, image=None):
    return list_row(
        thumb(name, initials, "circle", color=label_color(name), image=image),
        name,
        text(email, "md", variant="muted"),
        [button(role, "ghost", "md", trailing="NavArrowDown")],
    )


def file_row(name, meta, action):
    return stack("row", "center", children=[
        icon("Page", "md"),
        stack("column", children=[text(name, "md", "medium"), text(meta, "sm", variant="muted")], gap="0", flex=1, minWidth=0),
        button(action, "ghost", "sm"),
    ], gap=S(4), padding=f"{S(5)} {S(4)}", borderRadius="var(--sk-radius-lg)", boxSizing="border-box")


def divider():
    return stack("row", children=[], height="1px", background="var(--sk-color-border-subtle)")


def pinned_header(title, title_id, size="md"):
    """The sticky Drawer/Modal header row (COMPOSITION.md §9)."""
    pad = f"{S(6)} {S(8)}" if size == "md" else f"{S(8)} {S(8)} {S(6)}"
    title_node = node("DrawerTitle", {"id": title_id, "style": {"padding": 0}}, title)
    return stack(
        "row", "center", "between",
        children=[title_node, node("DrawerClose", {"render": {"$node": icon_button("Close", "Xmark", "ghost", "sm")}})],
        gap=S(4), position="sticky", top=0, zIndex=1, padding=pad,
        background="var(--sk-color-surface)", borderBottom="1px solid var(--sk-color-border-subtle)",
        boxSizing="border-box",
    )


def behind_dashboard():
    return page([header(), canvas([section("Recent plans", [stack("column", children=plan_rows(), gap="0")])])])


# ───────────── 4. Edge Drawer: Plan settings (COMPOSITION.md §9 edge) ─────────────
def drawer_edge():
    general_panel = node("TabsPanel", {"value": "general"}, [
        stack("column", children=[
            node("TextField", {"label": "Plan name", "defaultValue": "Onboarding for Brightwell Ltd"}),
            node("TextField", {"label": "Customer", "defaultValue": "Brightwell Ltd"}),
        ], gap=S(6), paddingTop=S(6)),
    ])
    team_panel = node("TabsPanel", {"value": "team"}, [
        stack("column", children=[
            text("Your team", "sm", "medium"),
            divider(),
            stack("column", children=[
                person_row("Tomasz Keaton", "tomasz@skeptic.com", "T", "Owner", image=TOMASZ_AVATAR),
                person_row("Aiko Devereux", "aiko@skeptic.com", "A", "Can edit"),
                person_row("Priya Nakamura", "priya@skeptic.com", "P", "Can view"),
            ], gap="0"),
        ], gap=S(4), paddingTop=S(6)),
    ])
    popup = node("DrawerPopup", {"aria-labelledby": "plan-settings-title"}, [
        pinned_header("Plan settings", "plan-settings-title"),
        node("TabsRoot", {"defaultValue": "general", "style": {"padding": f"{S(6)} {S(8)} 0"}}, [
            node("TabsList", None, [
                node("TabsTab", {"value": "general"}, "General"),
                node("TabsTab", {"value": "team"}, "Team"),
            ]),
            general_panel,
            team_panel,
        ]),
    ])
    return {
        "id": "reference-drawer-edge",
        "name": "Reference · Drawer (Edge — Plan settings)",
        "frame": {"width": 1280, "height": 800},
        "root": node("DrawerRoot", {"defaultOpen": True, "modal": False, "disablePointerDismissal": True}, [
            behind_dashboard(),
            node("DrawerPortal", {"container": {"$frame": True}}, [popup]),
        ]),
    }


# ───────────── 5. Floating Drawer: Template insights (COMPOSITION.md §9 floating) ─────────────
def metric_card(label, value):
    return stack("column", children=[
        text(label, "sm", variant="muted"),
        text(value, "xl", "semibold"),
    ], gap=S(2))


def ranked_row(name, category, planned, completion):
    return stack("row", "center", children=[
        stack("column", children=[text(name, "md", "medium"), text(category, "sm", variant="muted")], gap="0", flex=1, minWidth=0),
        text(planned, "md", variant="muted", width=72, textAlign="right"),
        text(completion, "md", "medium", width=88, textAlign="right"),
    ], gap=S(4), padding=f"{S(3)} 0")


def chart_placeholder():
    return stack("column", children=[
        stack("row", "center", "between", children=[
            text("Phase duration", "md", "semibold"),
            stack("row", "center", children=[text("+18%", "sm", "medium", color="var(--sk-color-fg-danger)")],
                  background="var(--sk-color-bg-subtle)", borderRadius="var(--sk-radius-full)", padding=f"{S(1)} {S(3)}"),
        ]),
        stack("row", "center", "center", children=[icon("GraphUp", "md"), text("Bar chart — no chart component in this DS yet", "sm", variant="muted")],
              gap=S(3), border="1px dashed var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-lg)",
              padding=S(10), boxSizing="border-box"),
    ], gap=S(4), border="1px solid var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-xl)", padding=S(6), boxSizing="border-box")


def top3_card(title, tone, rows):
    pill_color = "var(--sk-color-fg-danger)" if tone == "danger" else "var(--sk-color-fg-success)"
    return stack("column", children=[
        stack("row", "center", "between", children=[
            text(title, "lg", "semibold"),
            text("Worst performed" if tone == "danger" else "Best performed", "sm", "medium", color=pill_color),
        ]),
        stack("row", children=[
            text("", "sm", variant="muted", flex=1),
            text("Planned", "sm", variant="muted", width=72, textAlign="right"),
            text("Completion", "sm", variant="muted", width=88, textAlign="right"),
        ], gap=S(4)),
        stack("column", children=rows, gap="0"),
    ], gap=S(4), border="1px solid var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-xl)", padding=S(6), boxSizing="border-box")


def drawer_floating():
    header_row = stack(
        "row", "center", "between",
        children=[
            node("DrawerTitle", {"id": "insights-title", "style": {"padding": 0}}, "Template insights"),
            node("DrawerClose", {"render": {"$node": icon_button("Close", "Xmark", "ghost", "sm")}}),
        ],
        gap=S(4), position="sticky", top=0, zIndex=1, padding=f"{S(8)} {S(8)} {S(6)}",
        background="var(--sk-color-surface)", borderBottom="1px solid var(--sk-color-border-subtle)", boxSizing="border-box",
    )
    body = stack("column", children=[
        stack("row", "center", children=[metric_card("Plans created", "21"), metric_card("Avg. completion", "~20 days")],
              gap=S(8), border="1px solid var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-xl)", padding=S(6), boxSizing="border-box"),
        chart_placeholder(),
        top3_card("Phase duration", "danger", [
            ranked_row("Collect brand assets", "Onboarding", "4 days", "9 days"),
            ranked_row("Legal review", "Onboarding", "3 days", "7 days"),
            ranked_row("Kickoff call", "Onboarding", "1 day", "2 days"),
        ]),
    ], gap=S(6), padding=f"{S(6)} {S(8)}")
    popup = node("DrawerPopup", {"variant": "floating", "aria-labelledby": "insights-title"}, [header_row, body])
    return {
        "id": "reference-drawer-floating",
        "name": "Reference · Drawer (Floating — Template insights)",
        "frame": {"width": 1280, "height": 800},
        "root": node("DrawerRoot", {"defaultOpen": True, "modal": False}, [
            behind_dashboard(),
            node("DrawerPortal", {"container": {"$frame": True}}, [popup]),
        ]),
    }


# ───────────── 6. Settings — dedicated page shell (COMPOSITION.md §11) ─────────────
def nav_item(label, active=False):
    style = {"padding": f"{S(5)} {S(6)}", "borderRadius": "var(--sk-radius-xl)", "boxSizing": "border-box"}
    if active:
        style["background"] = "var(--sk-color-bg-subtle)"
    return stack("row", children=[text(label, "md", "medium" if active else None)], **style)


def upload_row(label, content, shape, button_label, color=None, image=None):
    return stack("row", "center", children=[
        thumb(label, content, shape, "lg", color=color, image=image),
        stack("row", children=[button(button_label, "outline", "md"), button("Remove", "ghost", "md")], gap=S(3)),
    ], gap=S(6))


def notice_box(line):
    return stack("row", children=[icon("InfoCircle", "md"), text(line, "sm", variant="muted", flex=1)],
                  gap=S(3), border="1px solid var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-lg)",
                  padding=S(5), boxSizing="border-box")


def settings_section(title, description, fields, submit_label):
    return stack("column", children=[
        stack("column", children=[
            node("Heading", {"level": 2, "size": 3}, title),
            text(description, "md", variant="muted"),
        ], gap=S(2)),
        *fields,
        stack("row", "end", children=[button(submit_label, "default", "md")]),
    ], gap=S(6))


def settings_page():
    left_nav = stack("column", children=[
        nav_item("Profile", active=True),
        nav_item("Organization"),
        nav_item("Notifications"),
        nav_item("Billing"),
    ], gap=S(1), width=200, flexShrink=0)
    profile_section = settings_section(
        "Profile", "Update your name and how you appear across Skeptic.",
        [
            upload_row("Tomasz Keaton", "T", "circle", "Upload new picture", color=label_color("Tomasz Keaton"), image=TOMASZ_AVATAR),
            node("TextField", {"label": "Full name", "defaultValue": "Tomasz Keaton"}),
            node("TextField", {"label": "Email", "defaultValue": "tomasz@skeptic.com"}),
        ],
        "Update profile",
    )
    org_section = settings_section(
        "Organization", "Shown to everyone with access to this workspace.",
        [
            upload_row("Skeptic", icon("Building"), "square", "Upload new logo", color=label_color("Skeptic"), image=SKEPTIC_LOGO),
            notice_box("This logo was filled in automatically from a company lookup — upload your own to override it."),
            node("TextField", {"label": "Company name", "defaultValue": "Skeptic"}),
        ],
        "Update settings",
    )
    content = stack("row", children=[
        left_nav,
        stack("column", children=[profile_section, divider(), org_section], gap=S(10), flex=1, minWidth=0),
    ], gap=S(10))
    body = canvas([
        node("Heading", {"level": 1, "size": 1}, "Settings"),
        content,
    ])
    return {
        "id": "reference-settings",
        "name": "Reference · Settings (page shell)",
        "frame": {"width": 1280, "height": 1000},
        "root": page([header(), body]),
    }


# ───────────── 7. Content — task detail page (COMPOSITION.md §10) ─────────────
def meta_item(icon_name, label):
    return stack("row", "center", children=[icon(icon_name, "sm"), text(label, "sm", variant="muted")], gap=S(2))


def meta_row(*items):
    kids = []
    for i, it in enumerate(items):
        if i:
            kids.append(text("·", "sm", variant="muted"))
        kids.append(it)
    return stack("row", "center", children=kids, gap=S(3))


def content_page():
    meta = meta_row(
        meta_item("User", "Aiko Devereux"),
        meta_item("Clock", "Edited yesterday"),
        meta_item("EyeClosed", "Internal only"),
    )
    upload_grid = stack("column", children=[
        node("DropzoneFileItem", {"name": "brand-guidelines-v3.pdf", "status": "uploaded"}, None),
        node("DropzoneFileItem", {"name": "logo-pack.zip", "status": "uploaded"}, None),
        node("DropzoneFileItem", {"name": "cover-photo.png", "status": "uploading", "progress": 62}, None),
        node("Dropzone", {"label": "Add file"}, None),
    ], gap=S(2))
    video_block = stack("column", children=[
        stack("column", children=[icon_button("Play video", "PlaySolid", "ghost", "lg")],
              align="center", justify="center", height=240,
              background="var(--sk-color-bg-subtle)", borderRadius="var(--sk-radius-xl)"),
        section("Files to download", [stack("column", children=[
            file_row("Brand guidelines.pdf", "PDF · 3.1 MB", "Download"),
            file_row("Usage examples.zip", "ZIP · 11 MB", "Download"),
        ], gap="0")]),
    ], gap=S(6))
    footer = stack("column", children=[
        stack("row", children=[
            button("Approve", "default", "md", leading="Check"),
            button("Request changes", "ghost", "md", leading="MessageText"),
            button("Download all", "ghost", "md", leading="Download"),
        ], gap="0"),
        text("Next up › Partner kickoff deck", "sm", variant="muted"),
    ], gap=S(5))
    cover = cover_image(SKEPTIC_LOGO, "Brand guidelines review cover image", height=240)
    body = canvas([
        stack("column", children=[node("Heading", {"level": 1, "size": 1}, "Brand guidelines review"), meta], gap=S(4)),
        cover,
        section("Attachments", [upload_grid]),
        video_block,
        footer,
    ])
    return {
        "id": "reference-content",
        "name": "Reference · Content (task detail)",
        "frame": {"width": 1280, "height": 1300},
        "root": page([header(), body]),
    }


# ───────────── 8. Modal: plan overview with nested checklist (COMPOSITION.md §7) ─────────────
def task_row(name, done, due, assignee_initials):
    return stack("row", "center", children=[
        node("Checkbox", {"aria-label": name, "defaultChecked": done}),
        text(name, "sm", variant="muted" if done else None, flex=1, minWidth=0, textDecoration="line-through" if done else "none"),
        text(due, "sm", variant="muted", width=72, textAlign="right"),
        thumb(assignee_initials, assignee_initials, "circle", "sm", color=label_color(assignee_initials)),
    ], gap=S(3), padding=f"{S(2)} 0 {S(2)} {S(8)}", boxSizing="border-box")


def phase_row(name, done_count, total, complete):
    return stack("column", children=[
        stack("row", "center", children=[
            icon("Check" if complete else "PlaySolid", "sm"),
            text(name, "md", "medium", flex=1, minWidth=0),
            text(f"{done_count}/{total} tasks", "sm", variant="muted"),
            icon("NavArrowDown", "sm"),
        ], gap=S(3)),
    ], gap=S(2))


def plan_overview_modal():
    checklist = stack("column", children=[
        phase_row("Kickoff & discovery", 3, 3, True),
        stack("column", children=[
            task_row("Share onboarding plan", True, "Nov 3", "T"),
            task_row("Confirm project scope", True, "Nov 5", "A"),
            task_row("Introduce team", True, "Nov 6", "P"),
        ], gap="0"),
        phase_row("Implementation", 1, 4, False),
        stack("column", children=[
            task_row("Configure workspace", True, "Nov 20", "T"),
            task_row("Import historical data", False, "Nov 28", "A"),
            task_row("Connect integrations", False, "Dec 2", "P"),
            task_row("QA review", False, "Dec 10", "T"),
        ], gap="0"),
    ], gap=S(4))
    popup = node("ModalPopup", {"aria-labelledby": "plan-overview-title"}, [
        stack("row", "center", "between", children=[
            node("ModalTitle", {"id": "plan-overview-title"}, "Onboarding plan for Brightwell Ltd"),
            node("ModalClose", {"render": {"$node": icon_button("Close", "Xmark", "ghost", "sm")}}),
        ]),
        stack("row", "center", children=[
            text("Start: Nov 3", "sm", variant="muted"),
            text("·", "sm", variant="muted"),
            text("Target: Dec 15", "sm", variant="muted"),
            icon("NavArrowDown", "sm"),
        ], gap=S(2)),
        node("TabsRoot", {"defaultValue": "all"}, [
            node("TabsList", None, [
                node("TabsTab", {"value": "all"}, "All tasks"),
                node("TabsTab", {"value": "mine"}, "My tasks"),
                node("TabsTab", {"value": "resources"}, "Resources"),
            ]),
            node("TabsPanel", {"value": "all"}, [stack("column", children=[checklist], paddingTop=S(4))]),
            node("TabsPanel", {"value": "mine"}, [text("Nothing is assigned to you in this plan yet.", "md", variant="muted")]),
            node("TabsPanel", {"value": "resources"}, [text("Files and links shared on this plan will show up here.", "md", variant="muted")]),
        ]),
        stack("row", children=[
            button("Complete", "default", "md", leading="Check"),
            button("Do it later", "ghost", "md", leading="Clock"),
            button("Reassign", "ghost", "md", leading="User"),
            button("Comment", "ghost", "md", leading="MessageText"),
        ], gap=S(2), flexWrap="wrap"),
    ])
    return {
        "id": "reference-modal-checklist",
        "name": "Reference · Modal (Plan overview, checklist)",
        "frame": {"width": 1280, "height": 800},
        "root": node("ModalRoot", {"defaultOpen": True, "modal": False, "disablePointerDismissal": True}, [
            behind_dashboard(),
            node("ModalPortal", {"container": {"$frame": True}}, [node("ModalBackdrop"), popup]),
        ]),
    }


if __name__ == "__main__":
    for spec in (drawer_edge(), drawer_floating(), settings_page(), content_page(), plan_overview_modal()):
        write_spec(spec)
