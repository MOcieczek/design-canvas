"""Refines two existing reference screens (same ids — this overwrites them) against
the actual Figma frames, now that they're reachable: node 166:46735 ("Settings" —
the edge Drawer's Members tab: invite-by-email, a team list, and an access-control
section) and node 182:47482 ("Drawer" — a much fuller "Plan Performance" analytics
panel than the first pass approximated: KPI cards, a chart placeholder, a plan
breakdown table, a phase-duration table, an "Early Momentum" pair of stat cards, and
a "Speeding up phases" comparison table). See COMPOSITION.md §9 and §11.

Run: CANVAS_SPECS=<your folder> python3 scripts/author-specs/reference-screens-3.py

Content is invented: business "Skeptic", people Tomasz Keaton / Aiko Devereux /
Priya Nakamura, customers Brightwell Ltd / Harbor & Finch / Lumen Works.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import *  # noqa: F401,F403,E402
from helpers import (  # noqa: E402
    S, node, stack, text, icon, thumb, button, icon_button, list_row, muted,
    status, header, canvas, page, section, plan_rows, write_spec,
)


def divider():
    return stack("row", children=[], height="1px", background="var(--sk-color-border-subtle)")


def behind_dashboard():
    return page([header(), canvas([section("Recent plans", [stack("column", children=plan_rows(), gap="0")])])])


def pinned_header(title, title_id, part="Drawer"):
    return stack(
        "row", "center", "between",
        children=[
            node(f"{part}Title", {"id": title_id, "style": {"padding": 0}}, title),
            node(f"{part}Close", {"render": {"$node": icon_button("Close", "Xmark", "ghost", "sm")}}),
        ],
        gap=S(4), position="sticky", top=0, zIndex=1, padding=f"{S(6)} {S(8)}",
        background="var(--sk-color-surface)", borderBottom="1px solid var(--sk-color-border-subtle)",
        boxSizing="border-box",
    )


# ───────────── Settings — edge Drawer, Members tab (Figma 166:46735) ─────────────
def settings_section(title, content, info=False):
    label_kids = [text(title, "md", "medium")]
    if info:
        label_kids.append(icon("InfoCircle", "sm"))
    return stack("column", children=[
        stack("row", "center", children=label_kids, gap=S(2)),
        divider(),
        *content,
    ], gap=S(4))


def radio_label(value, label):
    return node("FieldItem", None, [
        node("FieldLabel", {"style": {"display": "flex", "alignItems": "center", "gap": "8px"}}, [
            node("Radio", {"value": value}), text(label, "md"),
        ]),
    ])


def checkbox_label(label):
    return node("FieldLabel", {"style": {"display": "flex", "alignItems": "center", "gap": "8px"}}, [
        node("Checkbox", {}), text(label, "md", variant="muted"),
    ])


def team_row(name, initials, joined, email, role):
    title_row = stack("row", "center", children=[
        truncated(text(name, "lg", "medium")),
        text("·", "md", variant="muted", flexShrink=0),
        text(joined, "md", color="var(--sk-color-fg-success)", flexShrink=0, whiteSpace="nowrap"),
    ], gap=S(2), minWidth=0)
    return list_row(
        thumb(name, initials, "circle", color=label_color(name)),
        title_row,
        truncated(text(email, "md", variant="muted")),
        [button(role, "ghost", "md", trailing="NavArrowDown"), icon_button("More", "MoreVert", "ghost", "sm")],
    )


def placeholder_panel(value, line):
    return node("TabsPanel", {"value": value}, [
        stack("column", children=[text(line, "md", variant="muted")], paddingTop=S(6)),
    ])


def members_panel():
    invite = settings_section("Invite team members", [
        stack("row", "end", children=[
            node("TextField", {"label": "Email", "placeholder": "aiko@skeptic.com", "style": {"flex": 1}}),
            button("Invite", "default", "md"),
        ], gap=S(4)),
    ])
    team = settings_section("Your team", [
        stack("column", children=[
            team_row("Aiko Devereux", "A", "16 hrs ago", "aiko@skeptic.com", "Admin"),
            team_row("Priya Nakamura", "P", "2 days ago", "priya@skeptic.com", "Member"),
        ], gap="0"),
    ], info=True)
    access = settings_section("Who can access plans by default", [
        node("FieldRoot", None, [
            node("RadioGroup", {"aria-label": "Who can access plans by default", "defaultValue": "invited"}, [
                radio_label("anyone", "Anyone with URL"),
                radio_label("invited", "Only invited participants"),
            ]),
        ]),
        node("FieldRoot", None, [
            stack("column", children=[
                checkbox_label("Allow external participants to invite others"),
                checkbox_label("Allow anyone with an email from the customer domain"),
            ], gap=S(2), paddingLeft=S(8)),
        ]),
    ], info=True)
    return node("TabsPanel", {"value": "members"}, [
        stack("column", children=[invite, team, access], gap=S(10), paddingTop=S(6)),
    ])


def drawer_edge():
    popup = node("DrawerPopup", {"aria-labelledby": "settings-title"}, [
        pinned_header("Settings", "settings-title"),
        node("TabsRoot", {"defaultValue": "members", "style": {"padding": f"{S(6)} {S(8)} 0"}}, [
            node("TabsList", None, [
                node("TabsTab", {"value": "profile"}, "Profile"),
                node("TabsTab", {"value": "company"}, "Company"),
                node("TabsTab", {"value": "members"}, "Members"),
                node("TabsTab", {"value": "attributes"}, "Attributes"),
                node("TabsTab", {"value": "billing"}, "Billing"),
            ]),
            placeholder_panel("profile", "Your profile settings will show up here."),
            placeholder_panel("company", "Company-wide settings will show up here."),
            members_panel(),
            placeholder_panel("attributes", "Custom plan attributes will show up here."),
            placeholder_panel("billing", "Billing and plan details will show up here."),
        ]),
    ])
    return {
        "id": "reference-drawer-edge",
        "name": "Reference · Drawer (Edge — Settings)",
        "frame": {"width": 1280, "height": 800},
        "root": node("DrawerRoot", {"defaultOpen": True, "modal": False, "disablePointerDismissal": True}, [
            behind_dashboard(),
            node("DrawerPortal", {"container": {"$frame": True}}, [popup]),
        ]),
    }


# ───────────── Template insights — floating Drawer (Figma 182:47482) ─────────────
def card(children, **style):
    return stack("column", children=children, gap=S(4), border="1px solid var(--sk-color-border-subtle)",
                 borderRadius="var(--sk-radius-xl)", padding=S(6), boxSizing="border-box", **style)


def table_header(*cols):
    kids = []
    for label, width, align in cols:
        if width is None:
            kids.append(text(label, "sm", variant="muted", flex=1))
        else:
            kids.append(text(label, "sm", variant="muted", width=width, textAlign=align))
    return stack("row", children=kids, gap=S(4), padding=f"0 {S(2)}")


def kpi_card(label, value, sub, sub_color=None):
    return stack("column", children=[
        text(label, "sm", variant="muted"),
        text(value, "xl", "semibold"),
        text(sub, "sm", "medium", color=sub_color) if sub_color else text(sub, "sm", variant="muted"),
    ], gap=S(2), flex=1)


def status_icon():
    return node("Icon", {"size": "lg", "style": {"color": "var(--sk-color-fg-success)"}}, [node("icon:CheckCircleSolid")])


def segmented_tabs(options, default):
    tabs = [node("TabsTab", {"value": v}, label) for v, label in options]
    panels = [node("TabsPanel", {"value": v, "style": {"display": "none"}}) for v, _ in options]
    return node("TabsRoot", {"defaultValue": default}, [node("TabsList", None, tabs), *panels])


def plan_breakdown_row(customer, started, finished, duration):
    return stack("row", "center", children=[
        stack("row", "center", children=[status_icon(), text(customer, "md", "medium")], gap=S(3), flex=1, minWidth=0),
        text(started, "md", variant="muted", width=80),
        text(finished, "md", variant="muted", width=80),
        text(duration, "md", "medium", width=80, textAlign="right"),
    ], gap=S(4), padding=f"{S(3)} {S(2)}")


def phase_duration_row(name, duration):
    return stack("row", "center", children=[
        text(name, "md", flex=1, minWidth=0),
        text(duration, "md", variant="muted", width=80, textAlign="right"),
    ], gap=S(4), padding=f"{S(3)} {S(2)}")


def change_pill(value, direction):
    color = "green" if direction == "down" else "red"
    arrow = "NavArrowDown" if direction == "down" else "NavArrowUp"
    return node("Badge", {"variant": "tag", "color": color}, [icon(arrow, "sm"), text(value, "sm", "medium")])


def speeding_row(name, tasks, this_month, last_month, change_value, change_dir):
    return stack("row", "center", children=[
        text(name, "md", flex=1, minWidth=0),
        text(tasks, "md", variant="muted", width=56, textAlign="right"),
        text(this_month, "md", variant="muted", width=88, textAlign="right"),
        text(last_month, "md", variant="muted", width=88, textAlign="right"),
        stack("row", "center", "end", children=[change_pill(change_value, change_dir)], width=80, flexShrink=0),
    ], gap=S(4), padding=f"{S(3)} {S(2)}")


def pagination(label):
    return stack("row", "center", "between", children=[
        text(label, "sm", variant="muted"),
        stack("row", children=[icon_button("Previous", "NavArrowLeft", "ghost", "sm"), icon_button("Next", "NavArrowRight", "ghost", "sm")], gap=S(1)),
    ])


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

    stats = card([
        stack("row", children=[
            kpi_card("Plans created", "21", "+4 completed", "var(--sk-color-fg-success)"),
            kpi_card("Avg. completion", "~20 days", "+76% vs previous", "var(--sk-color-fg-success)"),
        ], gap=S(8)),
    ])

    chart = card([
        text("Average days to completion", "md", "semibold"),
        stack("row", "center", "center", children=[icon("GraphUp", "md"), text("Bar chart — no chart component in this DS yet", "sm", variant="muted")],
              gap=S(3), border="1px dashed var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-lg)", padding=S(10), boxSizing="border-box"),
    ])

    breakdown = card([
        stack("row", "center", "between", children=[
            stack("column", children=[
                text("Plan breakdown", "md", "semibold"),
                text("View data about how long each plan is taking so you can spot potential outliers.", "sm", variant="muted"),
            ], gap=S(1), flex=1, minWidth=0),
            button("Export", "outline", "md"),
        ], gap=S(4)),
        stack("row", "center", "between", children=[
            segmented_tabs([("slowest", "Slowest"), ("fastest", "Fastest"), ("customer", "Customer")], "fastest"),
            segmented_tabs([("all", "All"), ("active", "Active"), ("completed", "Completed")], "active"),
        ], gap=S(4)),
        stack("column", children=[
            table_header(("Plan", None, None), ("Started", 80, "left"), ("Finished", 80, "left"), ("Duration", 80, "right")),
            divider(),
            stack("column", children=[
                plan_breakdown_row("Brightwell Ltd", "May 15", "Sep 13", "121 days"),
                plan_breakdown_row("Harbor & Finch", "Apr 2", "Jul 28", "117 days"),
                plan_breakdown_row("Lumen Works", "Jun 9", "Oct 2", "115 days"),
                plan_breakdown_row("Brightwell Ltd", "Feb 20", "Jun 11", "111 days"),
            ], gap="0"),
        ], gap=S(2)),
        pagination("1–4 of 12 plans"),
    ])

    phase_duration = card([
        stack("column", children=[
            text("Phase duration", "md", "semibold"),
            text("These plans were outliers that took much longer than average to complete.", "sm", variant="muted"),
        ], gap=S(1)),
        stack("column", children=[
            table_header(("Phase", None, None), ("Duration", 80, "right")),
            divider(),
            stack("column", children=[
                phase_duration_row("📒 Kickoff & discovery", "~6 days"),
                phase_duration_row("📦 Technical setup", "<1 day"),
                phase_duration_row("📧 Weekly calls", "~42 days"),
                phase_duration_row("💣 Objects & activities", "~24 days"),
                phase_duration_row("✏️ Properties & segmenting data", "<1 day"),
                phase_duration_row("⚖️ Import & data capture", "<1 day"),
            ], gap="0"),
        ], gap=S(2)),
    ])

    momentum = card([
        stack("column", children=[
            text("Early momentum", "md", "semibold"),
            text("One of the biggest predictors of plan success is how quickly the customer gets into your plan and starts completing tasks.", "sm", variant="muted"),
        ], gap=S(1)),
        stack("row", children=[
            stack("column", children=[
                text("First plan view", "sm", variant="muted"),
                text("~1 day", "xl", "semibold"),
                node("Badge", {"variant": "tag", "color": "green"}, "Nice job!"),
            ], gap=S(2), flex=1),
            stack("column", children=[
                text("First task completion", "sm", variant="muted"),
                text("~4 days", "xl", "semibold"),
                node("Badge", {"variant": "tag", "color": "yellow"}, "Room for improvement"),
            ], gap=S(2), flex=1),
        ], gap=S(8)),
    ])

    speeding = card([
        stack("column", children=[
            text("Speeding up phases", "md", "semibold"),
            text("Focus on driving down your time in each phase, and your time to plan completion will follow suit. Here's a breakdown of how long each is taking:", "sm", variant="muted"),
        ], gap=S(1)),
        stack("column", children=[
            table_header(("Plan", None, None), ("Tasks", 56, "right"), ("This month", 88, "right"), ("Last month", 88, "right"), ("Change", 80, "right")),
            divider(),
            stack("column", children=[
                speeding_row("⚙️ Account configuration", "43", "0 days", "6 days", "6", "down"),
                speeding_row("💘 Getting started", "3", "7 days", "2 days", "15", "down"),
                speeding_row("📚 Training", "2", "14 days", "13 days", "7", "up"),
                speeding_row("🚀 Go live", "4", "11 days", "5 days", "86", "up"),
                speeding_row("🥳 Final steps", "1", "8 days", "0 days", "8", "up"),
            ], gap="0"),
        ], gap=S(2)),
    ])

    body = stack("column", children=[stats, chart, breakdown, phase_duration, momentum, speeding],
                 gap=S(6), padding=f"{S(6)} {S(8)}")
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


if __name__ == "__main__":
    for spec in (drawer_edge(), drawer_floating()):
        write_spec(spec)
