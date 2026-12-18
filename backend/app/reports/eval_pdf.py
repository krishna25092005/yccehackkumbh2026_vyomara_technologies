"""Render the generated EVAL_REPORT markdown as a typeset PDF.

The markdown report is the source of truth; this module is a presentation
layer over it, so regenerating the report regenerates the PDF. It handles
only the constructs the report generator actually emits -- headings, rules,
paragraphs, bullets and pipe tables with an alignment row -- rather than
pretending to be a general markdown engine.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    HRFlowable,
    KeepTogether,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

# Pulled from the web app's palette so a printed report and the screen it came
# from read as one product.
INK: Final = colors.HexColor("#0F172A")
INK_SOFT: Final = colors.HexColor("#64748B")
BRAND: Final = colors.HexColor("#1D4ED8")
RULE: Final = colors.HexColor("#E2E8F0")
BAND: Final = colors.HexColor("#F1F5F9")
CODE_INK: Final = colors.HexColor("#334155")

PAGE_SIZE: Final = A4
MARGIN: Final = 18 * mm
FOOTER_HEIGHT: Final = 14 * mm

_TITLE: Final = "PATHOSCOPE (MED-02)"
_SUBTITLE: Final = "Temporal Holdout & Zero-Leakage Evaluation Report"


# --------------------------------------------------------------------------
# Inline markup
# --------------------------------------------------------------------------

_CODE_RE: Final = re.compile(r"`([^`]+)`")
_BOLD_RE: Final = re.compile(r"\*\*([^*]+)\*\*")


def _inline(text: str) -> str:
    """Convert the inline markdown the report uses into reportlab markup.

    Escaping happens first so that a stray ``<`` or ``&`` in a sequence name
    or a comparison such as ``<= 2021-10`` cannot break the paragraph parser.
    """
    out = html.escape(text.strip(), quote=False)
    # Bold before code: a bolded metric label never contains a backtick, but
    # code spans frequently sit inside bold runs.
    out = _BOLD_RE.sub(r"<b>\1</b>", out)
    out = _CODE_RE.sub(
        f'<font face="Courier" size="8.5" color="#{CODE_INK.hexval()[2:]}">\\1</font>',
        out,
    )
    return out


# --------------------------------------------------------------------------
# Markdown parsing
# --------------------------------------------------------------------------


@dataclass
class _Block:
    kind: str  # heading | para | bullets | table | rule
    level: int = 0
    text: str = ""
    rows: list[list[str]] | None = None
    aligns: list[str] | None = None
    items: list[str] | None = None


def _split_row(line: str) -> list[str]:
    """Split a markdown table row, dropping the leading/trailing pipes."""
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def _alignments(sep: str) -> list[str]:
    """Read column alignment from a table's ``|---:|`` separator row."""
    aligns: list[str] = []
    for cell in _split_row(sep):
        left, right = cell.startswith(":"), cell.endswith(":")
        aligns.append("CENTER" if left and right else "RIGHT" if right else "LEFT")
    return aligns


def _is_separator(line: str) -> bool:
    return bool(re.fullmatch(r"\|[\s:|-]+\|", line.strip()))


def _parse(markdown: str) -> list[_Block]:
    lines = markdown.splitlines()
    blocks: list[_Block] = []
    para: list[str] = []
    bullets: list[str] = []

    def flush_para() -> None:
        if para:
            blocks.append(_Block("para", text=" ".join(para)))
            para.clear()

    def flush_bullets() -> None:
        if bullets:
            blocks.append(_Block("bullets", items=list(bullets)))
            bullets.clear()

    def flush() -> None:
        flush_para()
        flush_bullets()

    i = 0
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()

        if not line:
            flush()
            i += 1
            continue

        if line.startswith("#"):
            flush()
            level = len(line) - len(line.lstrip("#"))
            blocks.append(_Block("heading", level=level, text=line.lstrip("#").strip()))
            i += 1
            continue

        if re.fullmatch(r"-{3,}", line):
            flush()
            blocks.append(_Block("rule"))
            i += 1
            continue

        # A table is a header row followed by an alignment row.
        if line.startswith("|") and i + 1 < len(lines) and _is_separator(lines[i + 1]):
            flush()
            header = _split_row(line)
            aligns = _alignments(lines[i + 1])
            rows = [header]
            i += 2
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(_split_row(lines[i]))
                i += 1
            # Pad short rows so the table never renders ragged.
            width = max(len(r) for r in rows)
            rows = [r + [""] * (width - len(r)) for r in rows]
            aligns = (aligns + ["LEFT"] * width)[:width]
            blocks.append(_Block("table", rows=rows, aligns=aligns))
            continue

        if line.startswith("- "):
            flush_para()
            bullets.append(line[2:].strip())
            i += 1
            continue

        flush_bullets()
        para.append(line)
        i += 1

    flush()
    return blocks


# --------------------------------------------------------------------------
# Styles
# --------------------------------------------------------------------------


def _styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()["BodyText"]
    common = {"fontName": "Helvetica", "textColor": INK}
    return {
        "title": ParagraphStyle(
            "title", base, fontName="Helvetica-Bold", fontSize=22, leading=26,
            textColor=INK, spaceAfter=2,
        ),
        "subtitle": ParagraphStyle(
            "subtitle", base, fontName="Helvetica", fontSize=11.5, leading=15,
            textColor=INK_SOFT, spaceAfter=10,
        ),
        "h1": ParagraphStyle(
            "h1", base, fontName="Helvetica-Bold", fontSize=14, leading=18,
            textColor=INK, spaceBefore=16, spaceAfter=6,
        ),
        "h2": ParagraphStyle(
            "h2", base, fontName="Helvetica-Bold", fontSize=11.5, leading=15,
            textColor=BRAND, spaceBefore=12, spaceAfter=5,
        ),
        "h3": ParagraphStyle(
            "h3", base, fontName="Helvetica-Bold", fontSize=10, leading=13.5,
            textColor=INK, spaceBefore=9, spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "body", base, **common, fontSize=9, leading=13.5,
            alignment=TA_JUSTIFY, spaceAfter=6,
        ),
        "bullet": ParagraphStyle(
            "bullet", base, **common, fontSize=9, leading=13.5,
            leftIndent=10, bulletIndent=2, spaceAfter=2.5,
        ),
        "meta": ParagraphStyle(
            "meta", base, **common, fontSize=9, leading=14, spaceAfter=2,
        ),
        "cell": ParagraphStyle(
            "cell", base, **common, fontSize=8, leading=10.5,
        ),
        "cellHead": ParagraphStyle(
            "cellHead", base, fontName="Helvetica-Bold", fontSize=8, leading=10.5,
            textColor=INK,
        ),
        "footer": ParagraphStyle(
            "footer", base, fontName="Helvetica", fontSize=7.5, leading=10,
            textColor=INK_SOFT, alignment=TA_CENTER,
        ),
    }


# --------------------------------------------------------------------------
# Table layout
# --------------------------------------------------------------------------


_CELL_PAD: Final = 12.0  # left + right padding applied in the table style
_FONT_SIZE: Final = 8.0


def _plain(cell: str) -> str:
    """Strip the inline markers so a cell measures at its rendered width."""
    return cell.replace("`", "").replace("**", "")


def _column_widths(rows: list[list[str]], avail: float) -> list[float]:
    """Size columns from measured text, not character counts.

    Every column gets at least enough room for the widest single word in its
    header, so a heading like "Status" never breaks into "Statu/s"; whatever
    space is left over is shared out in proportion to how much text each
    column actually carries.
    """
    ncols = len(rows[0])
    body = rows[1:] or rows

    def width_of(text: str, bold: bool = False) -> float:
        font = "Helvetica-Bold" if bold else "Helvetica"
        return stringWidth(_plain(text), font, _FONT_SIZE)

    minimums: list[float] = []
    demands: list[float] = []
    for c in range(ncols):
        header_word = max(_plain(rows[0][c]).split() or [""], key=len)
        # A long unbroken token (a SHA-256 hash) must not dictate the layout;
        # it is allowed to wrap, so only a modest share of it is a minimum.
        longest_body_word = max(
            (max(_plain(r[c]).split() or [""], key=len) for r in body),
            key=len,
            default="",
        )
        floor = max(
            stringWidth(header_word, "Helvetica-Bold", _FONT_SIZE),
            min(stringWidth(longest_body_word, "Helvetica", _FONT_SIZE), 55.0),
        )
        minimums.append(floor + _CELL_PAD)
        demands.append(max([width_of(r[c]) for r in rows] or [0.0]) + _CELL_PAD)

    if sum(minimums) >= avail:
        # Pathologically wide table: fall back to even columns.
        return [avail / ncols] * ncols

    spare = avail - sum(minimums)
    extra = [max(0.0, d - m) for d, m in zip(demands, minimums)]
    total_extra = sum(extra)
    if total_extra <= 0:
        return [m + spare / ncols for m in minimums]
    return [m + spare * e / total_extra for m, e in zip(minimums, extra)]


def _table_flowable(block: _Block, styles: dict[str, ParagraphStyle], avail: float) -> Table:
    rows = block.rows or []
    aligns = block.aligns or []
    ncols = len(rows[0])

    data = [
        [
            Paragraph(_inline(cell), styles["cellHead"] if r == 0 else styles["cell"])
            for cell in row
        ]
        for r, row in enumerate(rows)
    ]

    widths = _column_widths(rows, avail)

    table = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    style: list[tuple[Any, ...]] = [
        ("BACKGROUND", (0, 0), (-1, 0), BAND),
        ("LINEBELOW", (0, 0), (-1, 0), 0.75, RULE),
        ("LINEBELOW", (0, 1), (-1, -2), 0.25, RULE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]
    for c, align in enumerate(aligns[:ncols]):
        if align != "LEFT":
            style.append(("ALIGN", (c, 0), (c, -1), align))
    table.setStyle(TableStyle(style))
    return table


# --------------------------------------------------------------------------
# Document
# --------------------------------------------------------------------------


def _draw_furniture(canvas: Any, doc: Any) -> None:
    """Draw the running header rule and the footer on every page."""
    canvas.saveState()
    width, _ = PAGE_SIZE

    if canvas.getPageNumber() > 1:
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(INK_SOFT)
        canvas.drawString(MARGIN, PAGE_SIZE[1] - MARGIN + 6, _TITLE)
        canvas.setStrokeColor(RULE)
        canvas.setLineWidth(0.4)
        canvas.line(MARGIN, PAGE_SIZE[1] - MARGIN + 2, width - MARGIN, PAGE_SIZE[1] - MARGIN + 2)

    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(INK_SOFT)
    canvas.drawCentredString(width / 2, MARGIN - 4, str(canvas.getPageNumber()))
    canvas.drawString(MARGIN, MARGIN - 4, "Strict pre-cutoff holdout \u2014 research model output, not clinical diagnosis")
    canvas.restoreState()


def _front_matter(styles: dict[str, ParagraphStyle], generated: str) -> list[Any]:
    return [
        Paragraph(_TITLE, styles["title"]),
        Paragraph(_SUBTITLE, styles["subtitle"]),
        HRFlowable(width="100%", thickness=1.1, color=BRAND, spaceBefore=2, spaceAfter=8),
        Paragraph(f"Generated {generated}", styles["meta"]),
        Spacer(1, 4),
    ]


def build_eval_report_pdf(markdown_path: Path, output_path: Path) -> Path:
    """Typeset ``markdown_path`` into ``output_path`` and return the path."""
    markdown = markdown_path.read_text(encoding="utf-8")
    blocks = _parse(markdown)
    styles = _styles()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc = BaseDocTemplate(
        str(output_path),
        pagesize=PAGE_SIZE,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN + FOOTER_HEIGHT - 8 * mm,
        title=f"{_TITLE} \u2014 {_SUBTITLE}",
        author="PATHOSCOPE",
        subject=_SUBTITLE,
    )
    frame = Frame(
        doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="body",
        leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
    )
    doc.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=_draw_furniture)])

    generated = datetime.now(UTC).strftime("%d %B %Y, %H:%M UTC")
    story: list[Any] = _front_matter(styles, generated)

    # The markdown's own H1 is the document title, already set above.
    seen_title = False
    for block in blocks:
        if block.kind == "heading":
            if block.level == 1 and not seen_title:
                seen_title = True
                continue
            key = "h1" if block.level <= 2 else "h2" if block.level == 3 else "h3"
            story.append(Paragraph(_inline(block.text), styles[key]))
        elif block.kind == "rule":
            story.append(HRFlowable(width="100%", thickness=0.4, color=RULE,
                                    spaceBefore=6, spaceAfter=6))
        elif block.kind == "para":
            story.append(Paragraph(_inline(block.text), styles["body"]))
        elif block.kind == "bullets":
            for item in block.items or []:
                story.append(Paragraph(_inline(item), styles["bullet"], bulletText="\u2022"))
            story.append(Spacer(1, 5))
        elif block.kind == "table":
            table = _table_flowable(block, styles, doc.width)
            # Keep a short table with whatever heading introduced it; let a
            # long one break across pages, since repeatRows carries its header.
            story.append(table if len(block.rows or []) > 12 else KeepTogether(table))
            story.append(Spacer(1, 8))

    doc.build(story)
    return output_path
