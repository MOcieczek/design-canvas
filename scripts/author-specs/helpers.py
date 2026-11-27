"""Helpers for writing canvas specs from Python (see docs/authoring-specs.md).

A spec is plain JSON, so any language works; these helpers just keep the nesting
readable. Everything is tokens only (var(--sk-*)), never a raw value.
"""
import hashlib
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


_TAG_COLORS = ["red", "green", "yellow", "blue", "purple", "pink", "teal", "orange"]


def label_color(seed):
    """Deterministic (never 'gray') colour for a Badge tag or Thumbnail fallback that stands
    for an entity with no inherent brand colour of its own — a person, a customer with no
    logo, a plain category label. Same seed always gives the same colour; different seeds
    land on different colours often enough to read as varied. COMPOSITION.md §13."""
    h = int(hashlib.sha256(seed.encode()).hexdigest(), 16)
    return _TAG_COLORS[h % len(_TAG_COLORS)]


# The DS's own demo images (apps/sandbox/public/demo/ in the skeptic-ds repo) — the
# real logo/photo for "yourself" (Tomasz Keaton, the signed-in owner throughout these
# screens) and "your own company" (Skeptic). Never reuse these for anyone/anything else
# (Aiko Devereux, Priya Nakamura, or a customer) — those stay on the colour-fallback
# convention (label_color, COMPOSITION.md §13), since there's one real photo/logo here,
# not one per entity, and reusing it would make distinct people/companies look identical.
SKEPTIC_LOGO = "/demo/skeptic-icon.png"
TOMASZ_AVATAR = "/demo/avatar.webp"


def thumb(label, content, shape=None, size=None, color=None, image=None):
    # A person (shape="circle") is the design system's Avatar; Thumbnail is square only.
    family = "Avatar" if shape == "circle" else "Thumbnail"
    props = {"aria-label": label}
    if size:
        props["size"] = size
    # `color` is a fallback-only fill (Thumbnail.meta.ts's don't-list) — never set it
    # alongside a real `image`, even when the image happens to be fully opaque today;
    # a future asset with real transparency would bleed the color through it.
    if color and not image:
        props["color"] = color
    inner = content if isinstance(content, str) else [content]
    children = []
    if image:
        children.append(node(family + "Image", {"src": image, "alt": label}))
    children.append(node(family + "Fallback", None, inner))
    return node(family + "Root", props, children)


# A fixed, documented colour-per-state mapping (COMPOSITION.md §13a) — distinct
# from label_color()'s pseudo-random per-entity colour (§13). Never mix the two
# conventions: a status tile's colour means "this state," always the same colour
# for the same state, paired with a matching icon — never pseudo-random, never
# shape="circle" (reserved for a real person avatar).
STATUS_TILES = {
    "sent": ("gray", "SendDiagonal"),
    "in_progress": ("yellow", "Hourglass"),
    "completed": ("green", "Check"),
    "error": ("red", "WarningTriangle"),
}


def status_tile(status_key, label=None):
    """A status-coded Thumbnail tile (COMPOSITION.md §13a) — always square, always
    paired with a state-matching icon, colour fixed per state from STATUS_TILES.
    Never use for entity identity (person/customer) — that's thumb() + label_color()."""
    color, icon_name = STATUS_TILES[status_key]
    return node("ThumbnailRoot", {"aria-label": label or status_key, "shape": "square", "color": color}, [
        node("ThumbnailFallback", None, [icon(icon_name, "sm")]),
    ])


def cover_image(src, alt, width=None, height=320, radius="xl"):
    """A content image — a cover photo/hero image/inline picture that's part of the
    content itself, at its own real (often non-square) dimensions. Never `thumb()`/
    `ThumbnailRoot`, which is a fixed-size square/circle identity tile and will
    force-crop anything else (COMPOSITION.md §10, Thumbnail.meta.ts's don't-list).
    Wraps the real `Image` component in a sizing `Stack` (Image itself always fills
    its parent — the parent is what carries the content's actual dimensions)."""
    style = {"height": height, "flexShrink": 0}
    if width:
        style["width"] = width
    else:
        style["alignSelf"] = "stretch"
    return node("Stack", {"style": style}, [
        node("Image", {"src": src, "alt": alt, "radius": radius}),
    ])


def icon_tile(icon_name, label="", color="blue"):
    """A decorative icon tile with no image/logo/avatar concept behind it
    (COMPOSITION.md §5, e.g. the Dashboard's knowledge-base cards) — `thumb()`/
    `ThumbnailRoot`, default `shape="square"` (never circle, reserved for a
    person avatar) with a fallback `color` since there's no real image."""
    return thumb(label or icon_name, icon(icon_name, "md"), color=color)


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
def truncated(text_node):
    """Forces a text node to truncate with an ellipsis instead of wrapping — a name or
    title in a list row must never wrap onto a second line (COMPOSITION.md §6)."""
    text_node.setdefault("props", {}).setdefault("style", {}).update(
        {"overflow": "hidden", "textOverflow": "ellipsis", "whiteSpace": "nowrap", "minWidth": 0}
    )
    return text_node


def list_row(thumbnail, title, subtitle, actions=None, selected=False):
    style = {"gap": S(6), "padding": f"{S(5)} {S(6)}", "boxSizing": "border-box"}
    if selected:
        style.update({"background": "var(--sk-color-bg-subtle)", "borderRadius": "var(--sk-radius-xl)"})
    title_node = truncated(text(title, "lg", "medium")) if isinstance(title, str) else title
    cols = [
        thumbnail,
        stack("column", children=[title_node, subtitle], gap="0", flex=1, minWidth=0),
    ]
    if actions:
        cols.append(stack("row", "center", children=actions, gap="0", flexShrink=0))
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
    """The one page header, identical on every page (COMPOSITION.md §1) — never parametrize
    its width per page; a page with wider content should narrow its content to 672px
    (canvas()'s single-column width) instead of widening the header to match it."""
    return stack(
        "row", "center", "between",
        children=[
            stack("row", "center", children=[
                thumb("Skeptic", icon("Building"), color=label_color("Skeptic"), image=SKEPTIC_LOGO),
                button("Skeptic", "ghost", "md", trailing="NavArrowDown"),
            ], gap=S(4), width=260, flexShrink=0),
            stack("row", None, "center", children=[
                # A `column` wrapper so Search's outer box (not just its <input>, which is
                # the only part a `style` prop on the Search node itself would reach) stretches
                # to the full 672px via the default cross-axis stretch, instead of guessing a
                # pixel width for the input that happens to add up to 672 once its icon/padding
                # are included.
                stack("column", children=[
                    node("Search", {"label": "Search plans, customers, templates", "placeholder": "Search plans, customers, templates"}),
                ], width=672, flexShrink=0, maxWidth="100%"),
            ], gap=S(4), flex=1, minWidth=0),
            stack("row", "center", "end", children=[thumb("Tomasz Keaton", "T", "circle", color=label_color("Tomasz Keaton"), image=TOMASZ_AVATAR)], gap=S(4), width=260, flexShrink=0),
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
        list_row(thumb("Brightwell Ltd", "B", color=label_color("Brightwell Ltd")), "Onboarding plan for Brightwell Ltd", status("Active"),
                 [button("Open"), icon_button("More", "MoreVert")], selected=True),
        list_row(thumb("Harbor & Finch", "H", color=label_color("Harbor & Finch")), "Onboarding plan for Harbor & Finch", status("Active")),
        list_row(thumb("Lumen Works", "L", color=label_color("Lumen Works")), "Onboarding plan for Lumen Works", status("Active")),
    ]




def write_spec(spec):
    """Writes a spec to <your folder>/<id>.json; a canvas started on that folder picks it up on its own."""
    path = specs_dir() / (spec["id"] + ".json")
    path.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("wrote", path)
