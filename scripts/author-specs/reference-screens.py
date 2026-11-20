"""The three reference screens (Dashboard, Modal, Popover) as canvas specs: a worked
example of docs/authoring-specs.md. Run: python3 scripts/author-specs/reference-screens.py

Layout rules: Skeptic DS COMPOSITION.md (§1 shell + rhythm, §3 elevation, §4 header,
§5 dashboard, §6 list, §7 modal, §8 popover). Content is invented: business "Skeptic",
people Tomasz Keaton / Aiko Devereux / Priya Nakamura.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import *  # noqa: F401,F403,E402
from helpers import S, node, stack, text, icon, thumb, button, icon_button, list_row, muted, status, header, canvas, page, section, plan_rows, write_spec  # noqa: E402

# ───────────── 1. Dashboard ─────────────
def dashboard():
    greeting = node("Heading", {"level": 1, "size": 1}, "Hey, Tomasz")
    # The status line sits beside the title, as in the reference: title + green dot, subtitle below.
    synced = list_row(
        thumb("Directory sync", icon("Link")),
        stack("row", "center", children=[
            text("Directory synced", "lg", "medium"),
            stack("row", children=[], width=8, height=8, borderRadius="var(--sk-radius-full)", background="var(--sk-color-fg-success)", flexShrink=0),
        ], gap=S(4)),
        muted("3 connections", "Last sync: 10:46 PM Nov 20th"),
    )
    cards = stack("row", "center", children=[
        *[
            stack("column", children=[
                thumb(t, icon("Archive"), "circle"),
                text(t, "lg", "medium"),
                text(d, "md", variant="muted"),
            ], border="1px solid var(--sk-color-border-subtle)", borderRadius="var(--sk-radius-xxl)", gap=S(6), flex=1, padding=S(6), boxSizing="border-box")
            for t, d in [
                ("How to use templates", "A few best practices for getting the most out of Skeptic templates."),
                ("Invite your people", "Share a plan with the people who need to follow it."),
            ]
        ],
        icon_button("Next", "NavArrowRight", "outline"),
    ], gap=S(6))
    chips = stack("row", children=[
        node("Chip", {"selected": True}, "My templates"),
        node("Chip", {"leadingIcon": {"$node": node("icon:Archive")}}, "Archive"),
    ], gap=S(4))
    templates = [
        list_row(thumb("Template", icon("Page")), "Onboarding plan for Brightwell Ltd", muted("Draft", "Edited 4 min ago")),
        list_row(thumb("Template", icon("Page")), "Onboarding plan for Harbor & Finch", muted("Draft", "Edited 2 days ago"),
                 [button("Share"), icon_button("Edit", "EditPencil"), icon_button("More", "MoreVert")], selected=True),
        list_row(thumb("Template", icon("Page")), "Onboarding plan for Lumen Works", muted("Draft", "Edited 2 days ago")),
    ]
    body = canvas([
        stack("column", children=[greeting, synced], gap=S(8)),
        section("Recent plans", [
            stack("column", children=plan_rows(), gap="0"),
            button("View 6 more plans", "ghost", "md", style={"width": "100%", "color": "var(--sk-color-fg-muted)"}),
        ]),
        section("Knowledge base", [cards]),
        section("Templates", [stack("column", children=templates, gap="0")], right=chips),
    ])
    return {
        "id": "reference-dashboard",
        "name": "Reference · Dashboard",
        "frame": {"width": 1280, "height": 1270},
        "root": page([header(), body]),
    }


# ───────────── 2. Modal: Share (COMPOSITION.md §7) ─────────────
def person_row(name, email, initials, role):
    return list_row(
        thumb(name, initials, "circle"),
        name,
        text(email, "md", variant="muted"),
        [button(role, "ghost", "md", trailing="NavArrowDown")],
    )


def modal():
    popup = node("ModalPopup", {"aria-labelledby": "share-title"}, [
        stack("row", "center", "between", children=[
            node("ModalTitle", {"id": "share-title"}, "Share the plan"),
            node("ModalClose", {"render": {"$node": icon_button("Close", "Xmark", "ghost", "sm")}}),
        ]),
        node("ModalDescription", None, "Invite people from Skeptic to follow or edit the onboarding plan for Brightwell Ltd."),
        stack("row", "end", children=[
            node("TextField", {"label": "Email", "placeholder": "Add people by email", "style": {"flex": 1}}),
            button("Invite", "default", "md"),
        ], gap=S(4)),
        stack("column", children=[
            text("People with access", "sm", "medium"),
            stack("column", children=[
                person_row("Tomasz Keaton", "tomasz@skeptic.com", "T", "Owner"),
                person_row("Aiko Devereux", "aiko@skeptic.com", "A", "Can edit"),
                person_row("Priya Nakamura", "priya@skeptic.com", "P", "Can view"),
            ], gap="0"),
        ], gap=S(4)),
        stack("row", "center", "between", children=[
            button("Copy link", "ghost", "md", leading="Link"),
            stack("row", children=[
                node("ModalClose", {"render": {"$node": button("Cancel", "secondary", "md")}}),
                button("Done", "default", "md"),
            ], gap=S(3)),
        ]),
    ])
    behind = page([header(), canvas([section("Recent plans", [stack("column", children=plan_rows(), gap="0")])])])
    return {
        "id": "reference-modal",
        "name": "Reference · Modal (Share)",
        "frame": {"width": 1280, "height": 800},
        "root": node("ModalRoot", {"defaultOpen": True, "modal": False, "disablePointerDismissal": True}, [
            behind,
            node("ModalPortal", {"container": {"$frame": True}}, [node("ModalBackdrop"), popup]),
        ]),
    }


# ───────────── 3. Popover: tabs + nested file rows (COMPOSITION.md §8) ─────────────
def file_row(name, meta, action):
    # Nested one step down: radius-lg, padding 12/8 (the Popover's radius step-down rule).
    return stack("row", "center", children=[
        icon("Page", "md"),
        stack("column", children=[text(name, "md", "medium"), text(meta, "sm", variant="muted")], gap="0", flex=1, minWidth=0),
        button(action, "ghost", "sm"),
    ], gap=S(4), padding=f"{S(5)} {S(4)}", borderRadius="var(--sk-radius-lg)", boxSizing="border-box")


def task_group(title, due, files):
    return stack("column", children=[
        stack("row", "center", children=[
            node("Checkbox", {"aria-label": title}),
            text(title, "md", "medium", flex=1, minWidth=0),
            text(due, "sm", variant="muted"),
        ], gap=S(4), padding=f"{S(5)} {S(4)}", boxSizing="border-box"),
        stack("column", children=files, gap="0", paddingLeft=S(8)),
    ], gap="0")


def popover():
    files_panel = node("TabsPanel", {"value": "files"}, [
        stack("column", children=[
            task_group("Send the signed agreement", "Nov 24", [
                file_row("Brightwell service agreement", "PDF • 2.4 MB", "Download"),
                file_row("Onboarding questionnaire", "Form • 6 questions", "Copy"),
            ]),
            task_group("Collect brand assets", "Nov 28", [
                file_row("Logo pack", "ZIP • 18 MB", "Download"),
            ]),
        ], gap=S(2), padding=f"{S(4)} 0 0"),
    ])
    empty = lambda value, line: node("TabsPanel", {"value": value}, [
        stack("column", children=[text(line, "md", variant="muted")], padding=f"{S(6)} {S(5)}", boxSizing="border-box")
    ])
    popup = node("PopoverPopup", {"aria-label": "Tasks and files", "style": {"width": 440, "maxHeight": 520, "overflowY": "auto"}}, [
        node("TabsRoot", {"defaultValue": "files"}, [
            node("TabsList", None, [
                node("TabsTab", {"value": "mine"}, "Assigned to me"),
                node("TabsTab", {"value": "all"}, "Everything"),
                node("TabsTab", {"value": "files"}, "Files & forms"),
            ]),
            empty("mine", "Nothing is assigned to you in this plan yet."),
            empty("all", "Tasks, files and forms from this plan will show up here."),
            files_panel,
        ]),
    ])
    plan = canvas([
        stack("column", children=[
            node("Heading", {"level": 1, "size": 1}, "Onboarding plan for Brightwell Ltd"),
            stack("row", "center", children=[
                node("PopoverTrigger", {"render": {"$node": button("Tasks & files", "outline", "md", trailing="NavArrowDown")}}),
                text("Owner: Tomasz Keaton", "md", variant="muted"),
            ], gap=S(6)),
        ], gap=S(8)),
        section("Team", [stack("column", children=[
            person_row("Tomasz Keaton", "tomasz@skeptic.com", "T", "Owner"),
            person_row("Aiko Devereux", "aiko@skeptic.com", "A", "Can edit"),
            person_row("Priya Nakamura", "priya@skeptic.com", "P", "Can view"),
        ], gap="0")]),
    ], align="center")
    return {
        "id": "reference-popover",
        "name": "Reference · Popover (Tasks & files)",
        "frame": {"width": 1280, "height": 800},
        "root": node("PopoverRoot", {"defaultOpen": True}, [
            page([header(), plan]),
            node("PopoverPortal", {"container": {"$frame": True}}, [
                node("PopoverPositioner", {"side": "bottom", "align": "start", "sideOffset": 8}, [popup]),
            ]),
        ]),
    }


if __name__ == "__main__":
    for spec in (dashboard(), modal(), popover()):
        write_spec(spec)
