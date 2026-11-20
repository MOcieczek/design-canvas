"""Helpers for writing canvas specs from Python (see docs/authoring-specs.md).

A spec is plain JSON, so any language works; these helpers just keep the nesting
readable. Everything is tokens only (var(--sk-*)), never a raw value.
"""
import json
import os
from pathlib import Path

def specs_dir():
    """Your session's own screens folder: the first entry of CANVAS_SPECS (the same variable you
    start the canvas with). Screens never go in the canvas repo's ./specs, which holds only the
    canvas's own test screens."""
    first = os.environ.get("CANVAS_SPECS", "").split(os.pathsep)[0].strip()
    if not first:
        raise SystemExit("Set CANVAS_SPECS to your own screens folder (see docs/authoring-specs.md).")
    path = Path(first).expanduser()
    path.mkdir(parents=True, exist_ok=True)
    return path

S = lambda n: f"var(--sk-space-{n})"


def node(component, props=None, children=None):
    n = {"component": component}
    if props:
        n["props"] = props
    if children is not None:
        n["children"] = children
    return n


def stack(direction="row", align=None, justify=None, children=None, **style):
    props = {"direction": direction}
    if align:
        props["align"] = align
    if justify:
        props["justify"] = justify
    if style:
        props["style"] = style
    return node("Stack", props, children)


def text(s, size="lg", weight=None, variant=None, **style):
    props = {"size": size}
    if weight:
        props["weight"] = weight
    if variant:
        props["variant"] = variant
    if style:
        props["style"] = style
    return node("Text", props, s)


def icon(name, size="md"):
    return node("Icon", {"size": size}, [node(f"icon:{name}")])


def thumb(label, content, shape=None, size=None):
    props = {"aria-label": label}
    if shape:
        props["shape"] = shape
    if size:
        props["size"] = size
    inner = content if isinstance(content, str) else [content]
    return node("ThumbnailRoot", props, [node("ThumbnailFallback", None, inner)])


def button(label, variant="ghost", size="md", leading=None, trailing=None, **extra):
    kids = []
    if leading:
        kids.append(icon(leading, "sm"))
    kids.append(label)
    if trailing:
        kids.append(icon(trailing, "sm"))
    props = {"variant": variant, "size": size, **extra}
    return node("Button", props, kids if len(kids) > 1 else label)


def icon_button(label, name, variant="ghost", size="md"):
    return node("Button", {"variant": variant, "size": size, "label": label, "icon": True}, [icon(name)])


# ───────────── The List row recipe (COMPOSITION.md §6) ─────────────
def list_row(thumbnail, title, subtitle, actions=None, selected=False):
    style = {"gap": S(6), "padding": f"{S(5)} {S(6)}", "boxSizing": "border-box"}
    if selected:
        style.update({"background": "var(--sk-color-bg-subtle)", "borderRadius": "var(--sk-radius-xl)"})
    cols = [
        thumbnail,
        stack("column", children=[text(title, "lg", "medium") if isinstance(title, str) else title, subtitle], gap="0", flex=1, minWidth=0),
    ]
    if actions:
        cols.append(stack("row", "center", children=actions, gap="0"))
    return stack("row", "center", children=cols, **style)


def muted(*parts):
    """A muted subtitle line: parts joined by a dot."""
    kids = []
    for i, p in enumerate(parts):
        if i:
            kids.append(text("·", "md", variant="muted"))
        kids.append(p if isinstance(p, dict) else text(p, "md", variant="muted"))
    return stack("row", "center", children=kids, gap=S(3))


def status(label):
    return stack("row", "center", children=[icon("PlaySolid", "sm"), text(label, "md", variant="muted")], gap=S(3))


# ───────────── The shell (COMPOSITION.md §1, §4) ─────────────
def header():
    return stack(
        "row", "center", "between",
        children=[
            stack("row", "center", children=[
                thumb("Skeptic", icon("Building")),
                button("Skeptic", "ghost", "md", trailing="NavArrowDown"),
            ], gap=S(4), width=280),
            stack("row", None, "center", children=[
                node("Search", {"label": "Search plans, customers, templates", "placeholder": "Search plans, customers, templates", "style": {"width": 672, "maxWidth": "100%"}}),
            ], gap=S(4), flex=1, minWidth=0),
            stack("row", "center", "end", children=[thumb("Tomasz Keaton", "T", "circle")], gap=S(4), width=280),
        ],
        gap=S(6), height=64, padding=f"0 {S(6)}", boxSizing="border-box", flexShrink=0,
    )


def canvas(children, align="center"):
    """The white canvas under the header: inset 16px at the sides and bottom, rounded top corners."""
    return stack(
        "column",
        children=[
            stack("column", align, children=[stack("column", children=children, gap=S(10), width=672, flexShrink=0)],
                  gap=S(4), flex=1, minHeight=0, overflowY="auto", padding=f"{S(10)} {S(8)}", boxSizing="border-box")
        ],
        background="var(--sk-color-surface)", borderTopLeftRadius="var(--sk-radius-xxl)", borderTopRightRadius="var(--sk-radius-xxl)",
        gap="0", flex=1, minHeight=0, margin=f"0 {S(4)} {S(4)}", overflow="hidden",
    )


def page(children):
    return stack("column", children=children, gap="0", height="100%", background="var(--sk-color-bg-subtle)", boxSizing="border-box")


def section(title, content, right=None):
    head = [node("Heading", {"level": 2, "size": 3}, title)]
    if right:
        head = [stack("row", "center", "between", children=[head[0], right], gap=S(6))]
    return stack("column", children=[*head, *content], gap=S(8))


def plan_rows():
    return [
        list_row(thumb("Brightwell Ltd", "B"), "Onboarding plan for Brightwell Ltd", status("Active"),
                 [button("Open"), icon_button("More", "MoreVert")], selected=True),
        list_row(thumb("Harbor & Finch", "H"), "Onboarding plan for Harbor & Finch", status("Active")),
        list_row(thumb("Lumen Works", "L"), "Onboarding plan for Lumen Works", status("Active")),
    ]




def write_spec(spec):
    """Writes a spec to <your folder>/<id>.json; a canvas started on that folder picks it up on its own."""
    path = specs_dir() / (spec["id"] + ".json")
    path.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("wrote", path)
