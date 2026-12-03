"""Shared building blocks for the Docfit sample hall-ticket templates.

Every template is a one-page A4 document for the fictional
"Sunrise Public School, Kothrud, Pune 411038", Term 2 Examination October 2026.
The exam timetable and instructions are identical on every student's copy.
"""
from __future__ import annotations

import datetime as _dt
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

SAMPLES = Path(__file__).resolve().parent.parent
TEMPLATES = SAMPLES / "templates"
SPREADSHEETS = SAMPLES / "spreadsheets"

# ---------------------------------------------------------------- constants
SCHOOL_UPPER = "SUNRISE PUBLIC SCHOOL"
SCHOOL = "Sunrise Public School"
ADDRESS = "Survey No. 46, Paud Road, Kothrud, Pune – 411038"
AFFILIATION = "Affiliated to CBSE, New Delhi  |  Affiliation No. 1130457  |  School Code 30219"
PHONE = "Ph.: 020-2538 4417"
EXAM = "Term 2 Examination – October 2026"
ACADEMIC_YEAR = "Academic Year 2026–27"
ISSUE_DATE = "05/10/2026"

TIMETABLE = [
    ("13/10/2026", "English", "10:30 a.m. – 1:30 p.m."),
    ("14/10/2026", "Marathi / Hindi", "10:30 a.m. – 1:30 p.m."),
    ("15/10/2026", "Mathematics", "10:30 a.m. – 1:30 p.m."),
    ("16/10/2026", "Science & Technology", "10:30 a.m. – 1:30 p.m."),
    ("19/10/2026", "Social Science", "10:30 a.m. – 1:30 p.m."),
    ("20/10/2026", "Information Technology", "10:30 a.m. – 12:30 p.m."),
]


def weekday(ddmmyyyy: str) -> str:
    d, m, y = (int(x) for x in ddmmyyyy.split("/"))
    return _dt.date(y, m, d).strftime("%A")


# ---------------------------------------------------------------- document
def new_document(font: str = "Times New Roman", size: float = 11,
                 margins_cm: tuple[float, float, float, float] = (1.5, 1.6, 1.5, 1.6),
                 cs_font: str | None = None) -> Document:
    """A4 portrait document whose Normal style uses `font` at `size` pt.

    margins = (top, right, bottom, left) in cm.
    """
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
    sec.top_margin, sec.right_margin, sec.bottom_margin, sec.left_margin = (Cm(m) for m in margins_cm)
    sec.header_distance = Cm(0.8)
    sec.footer_distance = Cm(0.8)
    normal = doc.styles["Normal"]
    normal.font.name = font
    normal.font.size = Pt(size)
    rpr = normal.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia"):
        rfonts.set(qn(attr), font)
    rfonts.set(qn("w:cs"), cs_font or font)
    _cs_prop(normal.element, "w:szCs", int(size * 2))
    pf = normal.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0
    # core properties: look like a teacher made it
    doc.core_properties.author = "Exam Section"
    doc.core_properties.title = "Hall Ticket – Term 2 Examination October 2026"
    doc.core_properties.comments = ""
    return doc


def _cs_prop(run_or_style_el, tag, val=None):
    """Complex-script (Devanagari) runs use w:bCs / w:szCs instead of w:b / w:sz."""
    rpr = run_or_style_el.get_or_add_rPr()
    el = rpr.find(qn(tag))
    if el is None:
        el = OxmlElement(tag)
        rpr.append(el)
    if val is not None:
        el.set(qn("w:val"), str(val))


def _apply(run, spec: dict):
    if spec.get("b"):
        run.bold = True
        _cs_prop(run._element, "w:bCs")
    if spec.get("i"):
        run.italic = True
    if spec.get("u"):
        run.underline = True
    if "size" in spec:
        run.font.size = Pt(spec["size"])
        _cs_prop(run._element, "w:szCs", int(spec["size"] * 2))
    if "font" in spec:
        run.font.name = spec["font"]
        rpr = run._element.get_or_add_rPr()
        rfonts = rpr.find(qn("w:rFonts"))
        rfonts.set(qn("w:cs"), spec.get("cs", spec["font"]))
    elif "cs" in spec:
        rpr = run._element.get_or_add_rPr()
        rfonts = rpr.find(qn("w:rFonts"))
        if rfonts is None:
            rfonts = OxmlElement("w:rFonts")
            rpr.insert(0, rfonts)
        rfonts.set(qn("w:cs"), spec["cs"])
    if "color" in spec:
        run.font.color.rgb = RGBColor.from_string(spec["color"])
    if spec.get("caps"):
        run.font.all_caps = True
    if spec.get("spacing"):
        rpr = run._element.get_or_add_rPr()
        sp = OxmlElement("w:spacing")
        sp.set(qn("w:val"), str(spec["spacing"]))
        rpr.append(sp)


def par(container, *runs, align=None, before: float = 0, after: float = 2,
        tabs=None, indent_cm: float | None = None, hanging_cm: float | None = None,
        line: float | None = None, keep_next=False, style=None):
    """Add a paragraph. Each run is a str or a dict(text=..., b, i, u, size, font, color)."""
    p = container.add_paragraph(style=style) if style else container.add_paragraph()
    pf = p.paragraph_format
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    if line:
        pf.line_spacing = line
    if keep_next:
        pf.keep_with_next = True
    if align == "center":
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif align == "right":
        p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    elif align == "justify":
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    if indent_cm is not None:
        pf.left_indent = Cm(indent_cm)
    if hanging_cm is not None:
        pf.first_line_indent = Cm(-hanging_cm)
    for t in tabs or []:
        pos, kind = t[0], t[1] if len(t) > 1 else "left"
        leader = t[2] if len(t) > 2 else None
        al = {"left": WD_TAB_ALIGNMENT.LEFT, "right": WD_TAB_ALIGNMENT.RIGHT,
              "center": WD_TAB_ALIGNMENT.CENTER}[kind]
        ld = {None: WD_TAB_LEADER.SPACES, "dots": WD_TAB_LEADER.DOTS,
              "line": WD_TAB_LEADER.HEAVY}[leader] if leader != "underscore" else None
        if leader == "underscore":
            # python-docx has no constant for the underscore leader; write it directly
            ts = pf.tab_stops.add_tab_stop(Cm(pos), al)
            ts._tab.set(qn("w:leader"), "underscore")
        else:
            pf.tab_stops.add_tab_stop(Cm(pos), al, ld)
    for r in runs:
        spec = {"text": r} if isinstance(r, str) else r
        run = p.add_run(spec["text"])
        _apply(run, spec)
    return p


def clear_first_paragraph(cell):
    """Cells start with one empty paragraph; return it so we can write into it."""
    return cell.paragraphs[0]


def cell_par(cell, *runs, first=False, **kw):
    """Write a paragraph into a cell (reusing the empty first paragraph when first=True)."""
    if first:
        p = cell.paragraphs[0]
        pf = p.paragraph_format
        pf.space_before = Pt(kw.get("before", 0))
        pf.space_after = Pt(kw.get("after", 0))
        if kw.get("line"):
            pf.line_spacing = kw["line"]
        al = kw.get("align")
        if al == "center":
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        elif al == "right":
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        for t in kw.get("tabs") or []:
            pf.tab_stops.add_tab_stop(Cm(t[0]), {"left": WD_TAB_ALIGNMENT.LEFT, "right": WD_TAB_ALIGNMENT.RIGHT,
                                                  "center": WD_TAB_ALIGNMENT.CENTER}[t[1] if len(t) > 1 else "left"])
        for r in runs:
            spec = {"text": r} if isinstance(r, str) else r
            _apply(p.add_run(spec["text"]), spec)
        return p
    kw.setdefault("after", 0)
    return par(cell, *runs, **kw)


# ---------------------------------------------------------------- tables
def _border_el(tag, val="single", sz=4, color="000000", space=0):
    el = OxmlElement(tag)
    el.set(qn("w:val"), val)
    el.set(qn("w:sz"), str(sz))
    el.set(qn("w:space"), str(space))
    el.set(qn("w:color"), color)
    return el


def table_borders(table, val="single", sz=4, color="000000", inside=True):
    tblPr = table._tbl.tblPr
    old = tblPr.find(qn("w:tblBorders"))
    if old is not None:
        tblPr.remove(old)
    b = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right"):
        b.append(_border_el(f"w:{edge}", val, sz, color))
    for edge in ("insideH", "insideV"):
        b.append(_border_el(f"w:{edge}", val if inside else "nil", sz, color))
    tblPr.append(b)


def no_borders(table):
    table_borders(table, val="nil", inside=False)
    tblPr = table._tbl.tblPr
    b = tblPr.find(qn("w:tblBorders"))
    for el in list(b):
        el.set(qn("w:val"), "nil")


def cell_borders(cell, **edges):
    """cell_borders(cell, top=('single',8), bottom=('nil',0), ...)"""
    tcPr = cell._tc.get_or_add_tcPr()
    old = tcPr.find(qn("w:tcBorders"))
    if old is not None:
        tcPr.remove(old)
    b = OxmlElement("w:tcBorders")
    for edge in ("top", "left", "bottom", "right"):
        if edge in edges:
            val, sz = edges[edge]
            b.append(_border_el(f"w:{edge}", val, sz))
    tcPr.append(b)


def shade(cell, fill="D9D9D9"):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tcPr.append(shd)


def col_widths(table, widths_cm):
    table.autofit = False
    tbl = table._tbl
    tblPr = tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tblPr.append(layout)
    grid = tbl.tblGrid
    for gc, w in zip(grid.findall(qn("w:gridCol")), widths_cm):
        gc.set(qn("w:w"), str(int(Cm(w).twips)))
    # set each cell width according to its grid span
    for row in table.rows:
        gi = 0
        for tc in row._tr.findall(qn("w:tc")):
            tcPr = tc.get_or_add_tcPr()
            span_el = tcPr.find(qn("w:gridSpan"))
            span = int(span_el.get(qn("w:val"))) if span_el is not None else 1
            w = sum(widths_cm[gi:gi + span])
            tcW = tcPr.find(qn("w:tcW"))
            if tcW is None:
                tcW = OxmlElement("w:tcW")
                tcPr.insert(0, tcW)
            tcW.set(qn("w:w"), str(int(Cm(w).twips)))
            tcW.set(qn("w:type"), "dxa")
            gi += span


def row_height(row, cm, exact=False):
    trPr = row._tr.get_or_add_trPr()
    h = OxmlElement("w:trHeight")
    h.set(qn("w:val"), str(int(Cm(cm).twips)))
    h.set(qn("w:hRule"), "exact" if exact else "atLeast")
    trPr.append(h)


def cell_margins(table, top=0.05, bottom=0.05, left=0.15, right=0.15):
    tblPr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for edge, v in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:w"), str(int(Cm(v).twips)))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tblPr.append(mar)


def valign(cell, where="center"):
    cell.vertical_alignment = {"center": WD_CELL_VERTICAL_ALIGNMENT.CENTER,
                               "top": WD_CELL_VERTICAL_ALIGNMENT.TOP,
                               "bottom": WD_CELL_VERTICAL_ALIGNMENT.BOTTOM}[where]


def center_table(table):
    table.alignment = WD_TABLE_ALIGNMENT.CENTER


def page_border(doc, sz=12, val="double", space=24):
    sectPr = doc.sections[0]._sectPr
    pb = OxmlElement("w:pgBorders")
    pb.set(qn("w:offsetFrom"), "page")
    for edge in ("top", "left", "bottom", "right"):
        pb.append(_border_el(f"w:{edge}", val, sz, "000000", space))
    # pgBorders must come after pgMar in sectPr; append is accepted by Word/LibreOffice
    pgMar = sectPr.find(qn("w:pgMar"))
    pgMar.addnext(pb)


def bottom_rule(p, sz=12, val="single"):
    pPr = p._p.get_or_add_pPr()
    bdr = OxmlElement("w:pBdr")
    bdr.append(_border_el("w:bottom", val, sz, "000000", 1))
    pPr.append(bdr)


# ---------------------------------------------------------------- reusable blocks
def school_header(doc, font_title="Times New Roman", title="HALL TICKET", rule=True,
                  subtitle=EXAM, show_affiliation=True, title_size=13, name_size=20):
    par(doc, {"text": SCHOOL_UPPER, "b": True, "size": name_size, "font": font_title, "spacing": 10},
        align="center", after=0)
    par(doc, {"text": ADDRESS + "   " + PHONE, "size": 9.5}, align="center", after=0)
    if show_affiliation:
        p = par(doc, {"text": AFFILIATION, "size": 8.5, "i": True}, align="center", after=3)
    else:
        p = par(doc, "", after=2)
    if rule:
        bottom_rule(p, sz=12, val="thinThickSmallGap")
    par(doc, {"text": title, "b": True, "size": title_size, "u": True}, align="center", before=6, after=0)
    par(doc, {"text": f"{subtitle}  ({ACADEMIC_YEAR})", "b": True, "size": 10.5}, align="center", after=6)


def timetable(doc, headers=("Date", "Day", "Subject", "Time"), widths=(2.8, 2.6, 6.2, 4.6),
              extra_blank_col: str | None = None, extra_width=2.6, font_size=10.5, pad=0.09,
              header_fill="D9D9D9", subjects=None, days=None, caption="EXAMINATION TIME-TABLE",
              caption_runs=None, borders="single", sz=4):
    if caption_runs:
        par(doc, *caption_runs, align="center", before=4, after=2, keep_next=True)
    elif caption:
        par(doc, {"text": caption, "b": True, "size": 11}, align="center", before=10, after=4, keep_next=True)
    ncol = len(headers) + (1 if extra_blank_col else 0)
    t = doc.add_table(rows=1 + len(TIMETABLE), cols=ncol)
    table_borders(t, val=borders, sz=sz)
    center_table(t)
    cell_margins(t, pad, pad, 0.12, 0.12)
    hdrs = list(headers) + ([extra_blank_col] if extra_blank_col else [])
    for i, h in enumerate(hdrs):
        c = t.rows[0].cells[i]
        cell_par(c, {"text": h, "b": True, "size": font_size}, first=True, align="center")
        if header_fill:
            shade(c, header_fill)
    for r, (date, subj, time) in enumerate(TIMETABLE, start=1):
        day = (days or {}).get(date, weekday(date))
        subj = (subjects or {}).get(subj, subj)
        vals = [date, day, subj, time][: len(headers)]
        for i, v in enumerate(vals):
            cell_par(t.rows[r].cells[i], {"text": v, "size": font_size}, first=True,
                     align="left" if i == 2 else "center")
        valign_row(t.rows[r])
    w = list(widths) + ([extra_width] if extra_blank_col else [])
    col_widths(t, w)
    return t


def valign_row(row):
    for c in row.cells:
        valign(c, "center")


def instructions(doc, items, title="IMPORTANT INSTRUCTIONS TO STUDENTS", size=10, numbered=True,
                 title_runs=None, before=10, gap=2.5):
    if title_runs:
        par(doc, *title_runs, before=before, after=1, keep_next=True)
    else:
        par(doc, {"text": title, "b": True, "size": size + 0.5, "u": True}, before=before, after=1, keep_next=True)
    for i, it in enumerate(items, start=1):
        lead = f"{i}.\t" if numbered else "•\t"
        par(doc, {"text": lead + it, "size": size}, indent_cm=0.6, hanging_cm=0.6, after=gap,
            tabs=[(0.6,)], align="justify")


INSTRUCTIONS_EN = [
    "Students must bring this Hall Ticket and the school identity card for every paper; it will be checked by the invigilator.",
    "Report to the examination hall by 10:15 a.m. No student will be allowed to enter after 10:45 a.m.",
    "Mobile phones, smart watches, calculators and any written material are strictly prohibited in the examination hall.",
    "Students must be in proper school uniform. Bring your own stationery; borrowing is not permitted.",
    "Any student found using unfair means will not be allowed to appear for the remaining papers.",
    "A lost Hall Ticket can be re-issued by the Exam Section on payment of Rs. 50.",
]


def photo_cell(cell, text_runs, height_cm=3.6):
    cell_borders(cell, top=("single", 8), left=("single", 8), bottom=("single", 8), right=("single", 8))
    valign(cell, "center")
    for i, r in enumerate(text_runs):
        cell_par(cell, r, first=(i == 0), align="center")


_ORDER = {
    "rPr": "rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof "
           "snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd "
           "fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath",
    "pPr": "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd "
           "tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi "
           "adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc "
           "textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange",
    "tcPr": "cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark",
    "tblPr": "tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc "
             "tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription",
}


def fix_schema_order(root):
    """Elements appended by hand can land out of OOXML schema order; Word is strict about it."""
    for parent_tag, order in _ORDER.items():
        rank = {qn("w:" + n): i for i, n in enumerate(order.split())}
        for el in root.iter(qn("w:" + parent_tag)):
            kids = list(el)
            kids_sorted = sorted(kids, key=lambda k: rank.get(k.tag, 999))
            if kids != kids_sorted:
                for k in kids:
                    el.remove(k)
                for k in kids_sorted:
                    el.append(k)


def ensure_trailing_paragraphs(doc):
    """Word requires every table cell (and prefers the body) to end with a paragraph, not a table."""
    def tiny_p():
        p = OxmlElement("w:p")
        ppr = OxmlElement("w:pPr")
        sp = OxmlElement("w:spacing")
        sp.set(qn("w:before"), "0")
        sp.set(qn("w:after"), "0")
        sp.set(qn("w:line"), "120")
        sp.set(qn("w:lineRule"), "exact")
        ppr.append(sp)
        p.append(ppr)
        return p
    for tc in doc.element.body.iter(qn("w:tc")):
        kids = [k for k in tc if k.tag != qn("w:tcPr")]
        if kids and kids[-1].tag == qn("w:tbl"):
            tc.append(tiny_p())
    body = doc.element.body
    kids = [k for k in body if k.tag != qn("w:sectPr")]
    if kids and kids[-1].tag == qn("w:tbl"):
        kids[-1].addnext(tiny_p())


def save(doc, name):
    ensure_trailing_paragraphs(doc)
    fix_schema_order(doc.element)
    fix_schema_order(doc.styles.element)
    TEMPLATES.mkdir(parents=True, exist_ok=True)
    out = TEMPLATES / name
    doc.save(out)
    return out


# ---------------------------------------------------------------- ground truth
import json as _json


def place(id, anchor, action, kind, keywords, column, existing=None):
    if action == "leave":
        assert column is None, id
    return {"id": id, "anchor": anchor, "existing_text": existing, "action": action,
            "kind": kind, "label_keywords": keywords, "column": column}


# common keyword sets
KW = {
    "name": ["name", "student", "candidate"],
    "father": ["father", "guardian", "parent"],
    "std": ["std", "standard", "class", "grade"],
    "div": ["div", "division", "section"],
    "roll": ["roll"],
    "seat": ["seat"],
    "dob": ["birth", "dob"],
    "centre": ["centre", "center", "venue"],
    "ticket": ["ticket", "admit", "card"],
    "mobile": ["mobile", "phone", "contact"],
    "sign": ["signature", "sign"],
    "photo": ["photo", "photograph"],
    "office": ["office"],
    "issue": ["issue", "date"],
}


def write_truth(template_name, description, places, must_not_mark, folder=None):
    ids = [p["id"] for p in places]
    assert len(ids) == len(set(ids)), f"duplicate ids in {template_name}"
    data = {"template": template_name, "description": description,
            "places": places, "must_not_mark": must_not_mark}
    folder = folder or TEMPLATES
    out = folder / (Path(template_name).stem + ".truth.json")
    out.write_text(_json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return out
