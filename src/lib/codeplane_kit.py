"""
CodePlane Manim CE Design System (v1.0)
Collision-proof, museum-grade 3Blue1Brown visual primitives.
Automatically mounted into /manim/codeplane_kit.py for every render.
"""
from manim import *
import numpy as np

# Curated 3Blue1Brown Midnight-Navy Palette
BG = "#080D1A"
CARD = "#111A2E"
CARD_ALT = "#0D1526"
CYAN = "#58C4DD"
YELLOW = "#FFFF00"
GREEN = "#83C167"
CORAL = "#FF6B6B"
PURPLE = "#C084FC"
WHITE = "#F1F5F9"
MUTED = "#94A3B8"
BORDER_DIM = "#26344F"


def setup_canvas(scene: Scene):
    """Apply the unified CodePlane midnight-navy blackboard background."""
    scene.camera.background_color = BG


def label(text: str, size: int = 22, color: str = WHITE, bold: bool = False) -> Text:
    """Crisp, LaTeX-free editorial text with safe font metrics."""
    weight = BOLD if bold else NORMAL
    return Text(str(text), font="DejaVu Sans", font_size=size, color=color, weight=weight)


def make_header(title_text: str, subtitle_text: str | None = None, color: str = CYAN) -> VGroup:
    """Top-aligned chapter title + optional muted subtitle strictly inside safe zone."""
    t = label(title_text, size=34, color=color, bold=True)
    if t.width > 11.4:
        t.scale_to_fit_width(11.4)
    if subtitle_text:
        s = label(subtitle_text, size=20, color=MUTED)
        if s.width > 11.0:
            s.scale_to_fit_width(11.0)
        g = VGroup(t, s).arrange(DOWN, buff=0.16)
    else:
        g = VGroup(t)
    g.to_edge(UP, buff=0.58)
    return g


def make_badge(text: str, color: str = CYAN, font_size: int = 16, fill_opacity: float = 0.14) -> VGroup:
    """Auto-padded pill badge — text can NEVER overflow the border."""
    txt = label(text, size=font_size, color=color, bold=True)
    bg = RoundedRectangle(
        width=txt.width + 0.44,
        height=txt.height + 0.24,
        corner_radius=0.12,
        stroke_color=color,
        stroke_width=1.8,
        fill_color=color,
        fill_opacity=fill_opacity,
    )
    txt.move_to(bg.get_center())
    return VGroup(bg, txt)


def make_progress_bar(
    width: float = 3.6,
    height: float = 0.28,
    ratio: float = 0.5,
    fill_color: str = GREEN,
    label_text: str | None = None,
    value_text: str | None = None,
    label_color: str = MUTED,
) -> VGroup:
    """
    Collision-proof progress bar:
    - Fill is ALWAYS locked inside the track at the exact same Y and aligned LEFT.
    - Optional label sits cleanly ABOVE LEFT; value sits cleanly ABOVE RIGHT.
    Returns VGroup with named attributes: .track, .fill, .bar_group
    """
    clamped = max(0.04, min(1.0, float(ratio)))
    track = RoundedRectangle(
        width=width,
        height=height,
        corner_radius=height * 0.32,
        stroke_color=BORDER_DIM,
        stroke_width=1.8,
        fill_color=CARD_ALT,
        fill_opacity=1.0,
    )
    inner_w = max(0.12, (width - 0.08) * clamped)
    inner_h = max(0.10, height - 0.08)
    fill = RoundedRectangle(
        width=inner_w,
        height=inner_h,
        corner_radius=inner_h * 0.3,
        stroke_width=0,
        fill_color=fill_color,
        fill_opacity=0.92,
    )
    fill.move_to(track.get_center())
    fill.align_to(track, LEFT)
    fill.shift(RIGHT * 0.04)

    bar_group = VGroup(track, fill)
    parts = [bar_group]

    if label_text or value_text:
        if label_text:
            lbl = label(label_text, size=15, color=label_color, bold=True)
            lbl.next_to(track, UP, buff=0.12, aligned_edge=LEFT)
            parts.append(lbl)
        if value_text:
            val = label(value_text, size=15, color=fill_color, bold=True)
            val.next_to(track, UP, buff=0.12, aligned_edge=RIGHT)
            parts.append(val)

    group = VGroup(*parts)
    group.track = track
    group.fill = fill
    group.bar_group = bar_group
    return group


def make_card(
    title_text: str,
    body: Mobject,
    color: str = CYAN,
    min_width: float = 3.2,
    pad_x: float = 0.42,
    pad_y: float = 0.34,
    footer_text: str | None = None,
    footer_color: str | None = None,
) -> VGroup:
    """
    Auto-sized card container that dynamically wraps title + body with uniform padding.
    Optional footer is placed cleanly OUTSIDE BELOW the border (never on top of the line!).
    Returns VGroup with named attributes: .box, .title, .body
    """
    title_mob = label(title_text, size=20, color=color, bold=True)
    inner = VGroup(title_mob, body).arrange(DOWN, buff=0.28)

    box_w = max(min_width, inner.width + pad_x * 2)
    box_h = inner.height + pad_y * 2
    box = RoundedRectangle(
        width=box_w,
        height=box_h,
        corner_radius=0.18,
        stroke_color=color,
        stroke_width=2.4,
        fill_color=CARD,
        fill_opacity=0.94,
    )
    inner.move_to(box.get_center())

    parts = [box, inner]
    if footer_text:
        foot = label(footer_text, size=16, color=footer_color or color, bold=True)
        foot.next_to(box, DOWN, buff=0.22)
        parts.append(foot)

    card = VGroup(*parts)
    card.box = box
    card.title = title_mob
    card.body = body
    return card


def make_clean_arrow(
    start,
    end,
    color: str = CYAN,
    curved: bool = False,
    angle: float = 0.35,
    stroke_width: float = 2.6,
    buff: float = 0.14,
) -> VMobject:
    """
    Sleek arrow whose tip_length automatically scales with distance so short arrows
    NEVER produce giant triangles overlapping text.
    """
    p1 = np.array(start.get_center() if isinstance(start, Mobject) else start, dtype=float)
    p2 = np.array(end.get_center() if isinstance(end, Mobject) else end, dtype=float)
    dist = float(np.linalg.norm(p2 - p1))
    tip_len = max(0.08, min(0.18, dist * 0.24))

    if curved:
        arr = CurvedArrow(
            start_point=p1,
            end_point=p2,
            angle=angle,
            color=color,
            stroke_width=stroke_width,
            tip_length=tip_len,
        )
        return arr

    return Arrow(
        start=start,
        end=end,
        color=color,
        stroke_width=stroke_width,
        buff=buff,
        max_tip_length_to_length_ratio=0.22,
        tip_length=tip_len,
    )


def make_memory_grid(
    rows: int = 2,
    cols: int = 6,
    cell_w: float = 0.52,
    cell_h: float = 0.42,
    filled_indices: list[int] | None = None,
    fill_color: str = CYAN,
    empty_color: str = CORAL,
    labels: list[str] | None = None,
) -> VGroup:
    """Cleanly spaced grid of memory/KV-cache blocks with optional tiny cell labels."""
    filled_set = set(filled_indices or [])
    cells = VGroup()
    total = rows * cols
    for idx in range(total):
        is_filled = idx in filled_set
        rect = RoundedRectangle(
            width=cell_w,
            height=cell_h,
            corner_radius=0.06,
            stroke_color=fill_color if is_filled else empty_color,
            stroke_width=1.8,
            fill_color=fill_color if is_filled else empty_color,
            fill_opacity=0.82 if is_filled else 0.14,
        )
        if labels and idx < len(labels) and labels[idx]:
            txt = label(labels[idx], size=12, color=BG if is_filled else empty_color, bold=True)
            if txt.width > cell_w * 0.8:
                txt.scale_to_fit_width(cell_w * 0.8)
            txt.move_to(rect.get_center())
            cells.add(VGroup(rect, txt))
        else:
            cells.add(rect)
    cells.arrange_in_grid(rows=rows, cols=cols, buff=0.10)
    return cells


def fit_to_stage(group: Mobject, max_w: float = 11.6, max_h: float = 4.4, center_y: float = -0.15) -> Mobject:
    """Guarantees any visual group fits cleanly between the top header and bottom karaoke captions."""
    if group.width > max_w:
        group.scale_to_fit_width(max_w)
    if group.height > max_h:
        group.scale_to_fit_height(max_h)
    group.move_to([0, center_y, 0])
    return group
