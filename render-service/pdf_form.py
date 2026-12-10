"""
A PDF that was designed as a form (labels beside drawn lines, tables with empty boxes) turned
into a .docx that looks the same and whose blanks are real.

pdf2docx keeps such a page as one background picture and guesses tables from where the text sits,
so the drawn lines are lost and empty boxes get merged away. Here the page is rebuilt from its
geometry instead: the picture of the page without its text goes behind, every line of text sits
where it was, each drawn line with nothing written on it becomes underscores after its label, and
each grid of boxes becomes a real table whose empty boxes are empty cells.

Used only when the pages have several such blanks (see `is_form`); other PDFs go through pdf2docx.
Every line of text is fixed where it was, so text does not reflow: right for a form, wrong for a letter.
"""

import io
import re
import statistics
import zipfile
from xml.sax.saxutils import escape

try:
    import pymupdf  # type: ignore
except ImportError:  # older PyMuPDF
    import fitz as pymupdf  # type: ignore

PX = 2  # background picture: pixels per point
MAX_PIXELS = 16_000_000  # ...but no more pixels than this on a very large page, to bound memory (A4 is 2 million)
MAX_PICTURE = 1_500_000  # bytes; a page that is mostly photograph goes in as JPEG instead
# Fewer drawn blanks than this and the page is a letter with a line or two, not a form: pdf2docx keeps
# its paragraphs flowing, which matters more there.
MIN_BLANKS = 3
# Less text than this over a page picture and the app takes the rebuilt file for a scan (see
# contentProblem in the engine; it counts the bars between table cells too): such a short form is left
# to pdf2docx.
MIN_TEXT = 40
CURRENCY = {"₹", "$", "€", "£", "Rs", "Rs.", "INR"}
# characters XML 1.0 does not allow: one of them makes the whole .docx unreadable
NOT_XML = re.compile("[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]")

# ---------------------------------------------------------------- reading the page


def _font(name: str) -> str:
    base = name.split("+")[-1]
    low = base.lower()
    if "arial" in low or "helvetica" in low or low.startswith("liberationsans"):
        return "Arial"
    if "times" in low:
        return "Times New Roman"
    if "courier" in low:
        return "Courier New"
    for cut in ("-", ",", "MT", "PS"):
        base = base.split(cut)[0] if cut in "-," else base.removesuffix(cut)
    return base or "Arial"


def _hidden(page) -> list[tuple[str, "pymupdf.Rect"]]:
    """Text on the page that is not seen: (text, box). Invisible text (the words of an OCR layer over a
    scan), and text painted over by a box drawn after it (old wording whited out, a new heading typed on
    top). It is not written back, and it stays as it is in the picture."""
    out = [
        (span["text"], pymupdf.Rect(span["bbox"]))
        for block in page.get_text("dict")["blocks"]
        for line in block.get("lines", [])
        for span in line["spans"]
        if span.get("alpha", 255) == 0 and span["text"].strip()
    ]
    boxes = [
        (g["seqno"], g["rect"])
        for g in page.get_drawings()
        if g.get("fill") is not None and (g.get("fill_opacity") or 0) >= 0.99 and len(g["items"]) == 1 and g["items"][0][0] in ("re", "qu")
    ]
    if boxes:
        for t in page.get_texttrace():
            x0, y0, x1, y1 = t["bbox"]
            if any(seq > t["seqno"] and r.x0 - 1 <= x0 and x1 <= r.x1 + 1 and r.y0 - 1 <= y0 and y1 <= r.y1 + 1 for seq, r in boxes):
                out.append(("".join(chr(c[0]) for c in t["chars"]), pymupdf.Rect(t["bbox"])))
    return out


def _seen(text: str, bbox, hidden: list) -> bool:
    x, y = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
    return not any(text.strip() in t and box.x0 - 1 <= x <= box.x1 + 1 and box.y0 - 1 <= y <= box.y1 + 1 for t, box in hidden)


def _segments(page) -> list[dict]:
    """Pieces of text that sit together on a line, and are seen: {x0, y0, x1, y1, size, runs}."""
    out = []
    hidden = _hidden(page)
    lines: list[list] = []  # [baseline, x0, x1, spans, merged]
    for block in page.get_text("dict")["blocks"]:
        if block["type"] != 0:
            continue
        for line in block["lines"]:
            dx, dy = line.get("dir", (1, 0))
            if abs(dx - 1) > 0.01 or abs(dy) > 0.01 or not line["spans"]:
                continue  # turned text stays in the picture
            base, x0, x1 = line["spans"][0]["origin"][1], line["bbox"][0], line["bbox"][2]
            # a sign the font lacks, set in another font over a space left for it ("Amount (₹)"), comes as
            # a line of its own lying inside the other: one line again, read left to right
            into = next((l for l in lines if abs(l[0] - base) <= 1 and x0 < l[2] - 0.5 and x1 > l[1] + 0.5), None)
            if into:
                into[1], into[2] = min(into[1], x0), max(into[2], x1)
                into[3] += line["spans"]
                into[4] = True
            else:
                lines.append([base, x0, x1, list(line["spans"]), False])
    for _, _, _, spans, merged in lines:
        if merged:
            spans.sort(key=lambda s: s["bbox"][0])
        inked = [s["bbox"] for s in spans if s["text"].strip()]
        seg = None
        for span in spans:
            if merged and not span["text"].strip() and any(b[0] < span["bbox"][2] - 1 and b[2] > span["bbox"][0] + 1 for b in inked):
                continue  # the space left for a sign drawn over it
            if "\x00" in span["text"] or "\ufffd" in span["text"]:
                continue  # glyphs with no known character ("₹" from a font that does not say): left in the picture
            text = NOT_XML.sub(" ", span["text"]).replace("\t", " ")  # a tab would jump to a tab stop
            if hidden and text.strip() and not _seen(text, span["bbox"], hidden):
                continue
            if not text.strip():
                if seg and text:
                    seg["runs"][-1]["text"] += " "
                continue
            x0, y0, x1, y1 = span["bbox"]
            run = {
                "text": text,
                "font": _font(span["font"]),
                "size": span["size"],
                "bold": bool(span["flags"] & 16) or "bold" in span["font"].lower(),
                "italic": bool(span["flags"] & 2),
                "color": span["color"],
                "width": x1 - x0,
            }
            if seg and x0 - seg["x1"] <= 1.5 * span["size"]:
                if x0 - seg["x1"] > 0.25 * span["size"] and not seg["runs"][-1]["text"].endswith(" ") and not text.startswith(" "):
                    seg["runs"][-1]["text"] += " "
                seg["runs"].append(run)
                seg["x1"], seg["y0"], seg["y1"] = x1, min(seg["y0"], y0), max(seg["y1"], y1)
                seg["size"] = max(seg["size"], span["size"])
            else:
                seg = {"x0": x0, "y0": y0, "x1": x1, "y1": y1, "size": span["size"], "runs": [run]}
                out.append(seg)
    for seg in out:
        seg["runs"][-1]["text"] = seg["runs"][-1]["text"].rstrip()
        seg["runs"][0]["text"] = seg["runs"][0]["text"].lstrip()
        seg["text"] = "".join(r["text"] for r in seg["runs"])
    return [s for s in out if s["text"]]


def _rules(page) -> list[dict]:
    """Thin horizontal lines, solid or dotted: {y, x0, x1, cuts}. Pieces touching end to end are one
    rule, and `cuts` are the joints between them (a table's row line, drawn column by column)."""
    segs, dots, uprights = [], [], []
    for g in page.get_drawings():
        r = g["rect"]
        if r.width >= 12 and r.height <= 1.6:
            segs.append((r.y0 + r.height / 2, r.x0, r.x1))
        elif r.height >= 12 and r.width <= 1.6:
            uprights.append((r.x0 + r.width / 2, r.y0, r.y1))
        elif r.width <= 2.5 and r.height <= 2.5:
            dots.append((round(r.y0 + r.height / 2, 1), r.x0, r.x1))
    dots.sort()
    run = None
    for y, x0, x1 in dots:
        if run and abs(run[0] - y) <= 0.6 and x0 - run[2] <= 4:
            run[2], run[3] = max(run[2], x1), run[3] + 1
        else:
            if run and run[3] >= 6:
                segs.append((run[0], run[1], run[2]))
            run = [y, x0, x1, 1]
    if run and run[3] >= 6:
        segs.append((run[0], run[1], run[2]))
    # lines at one height, left to right
    segs.sort()
    levels: list[list[tuple]] = []
    for seg in segs:
        if levels and seg[0] - levels[-1][-1][0] <= 0.8:
            levels[-1].append(seg)
        else:
            levels.append([seg])
    rules: list[dict] = []
    for level in levels:
        last = None
        for y, x0, x1 in sorted(level, key=lambda s: s[1]):
            if last and x0 - last["x1"] <= 1.5:
                if x0 - last["x1"] > -1.5:
                    last["cuts"].append((last["x1"] + x0) / 2)
                last["x1"] = max(last["x1"], x1)
            else:
                last = {"y": y, "x0": x0, "x1": x1, "cuts": []}
                rules.append(last)
    # a table drawn with one stroke per row line (LibreOffice, Word's PDF export) has its columns only
    # in the upright lines: where one meets a row line is a cut as well. A line closed at both ends by
    # upright ones is the border of a box, not a line to write on.
    for r in rules:
        meet = [x for x, y0, y1 in uprights if y0 - 2 <= r["y"] <= y1 + 2 and r["x0"] - 3 <= x <= r["x1"] + 3]
        for x in meet:
            if r["x0"] + 3 < x < r["x1"] - 3 and all(abs(x - c) > 3 for c in r["cuts"]):
                r["cuts"].append(x)
        r["cuts"].sort()
        r["box"] = any(abs(x - r["x0"]) <= 3 for x in meet) and any(abs(x - r["x1"]) <= 3 for x in meet)
    return rules


def _grids(rules: list[dict], segments: list[dict]) -> list[dict]:
    """Tables drawn as row lines cut at the columns: {xs, ys, cells[row][col] = [segments]}. Only those
    with an empty box beside a label are kept; the rest stay as plain text."""
    # row lines with the same joints, give or take a border's width (outer lines often run a little longer)
    groups: list[tuple[list[float], list[dict]]] = []
    for r in rules:
        if r["cuts"]:
            at = [r["x0"], *r["cuts"], r["x1"]]
            group = next((g for g in groups if len(g[0]) == len(at) and all(abs(a - b) <= 2 for a, b in zip(g[0], at))), None)
            if group:
                group[1].append(r)
            else:
                groups.append((at, [r]))
    grids = []
    for _, rows in groups:
        if len(rows) < 2:
            continue
        rows.sort(key=lambda r: r["y"])
        xs = [rows[0]["x0"], *rows[0]["cuts"], rows[0]["x1"]]
        ys = [r["y"] for r in rows]
        step = statistics.median(b - a for a, b in zip(ys, ys[1:]))
        inside = lambda s, top, bottom: top <= (s["y0"] + s["y1"]) / 2 < bottom and xs[0] - 2 <= s["x0"] and s["x1"] <= xs[-1] + 2
        boxed = lambda s: any(xs[i] - 2 <= s["x0"] and s["x1"] <= xs[i + 1] + 2 for i in range(len(xs) - 1))
        # the rows above the first line and below the last have no line of their own: they are rows
        # only when what is written there sits inside the columns (not a heading over the table)
        # (a table closed by its border has none: what is over or under it is not in it)
        for top, bottom in ((ys[0] - step, ys[0]), (ys[-1], ys[-1] + step)):
            if rows[0 if bottom == ys[0] else -1]["box"]:
                continue
            band = [s for s in segments if inside(s, top, bottom)]
            if band and all(boxed(s) for s in band):
                ys[:] = [top, *ys] if bottom == ys[0] else [*ys, bottom]
        # the headings over the first row, each within its own column, are the table's top row
        heads = [s for s in segments if s["y1"] <= ys[0] + 1 and ys[0] - s["y1"] < step and xs[0] - 2 <= s["x0"] and s["x1"] <= xs[-1] + 2]
        if len(heads) >= 2 and not rows[0]["box"] and all(any(xs[i] - 2 <= s["x0"] and s["x1"] <= xs[i + 1] + 2 for i in range(len(xs) - 1)) for s in heads):
            middle = statistics.median((s["y0"] + s["y1"]) / 2 for s in heads)
            if max(s["y1"] for s in heads) - min(s["y0"] for s in heads) < 2 * max(s["size"] for s in heads):
                ys.insert(0, 2 * middle - ys[0])
        cells = [[[] for _ in xs[1:]] for _ in ys[1:]]
        for s in segments:
            for ri in range(len(ys) - 1):
                if inside(s, ys[ri], ys[ri + 1]):
                    mid = (s["x0"] + min(s["x1"], s["x0"] + 20)) / 2
                    ci = max(i for i in range(len(xs) - 1) if xs[i] <= mid or i == 0)
                    cells[ri][ci].append(s)
        # a box holding only a printed currency sign beside a label is still empty: the amount goes after
        # the sign, which stays where it is printed
        signs = {}
        for ri, row in enumerate(cells):
            for ci in range(1, len(row)):
                if row[ci] and row[ci - 1] and all(s["text"] in CURRENCY for s in row[ci]):
                    signs[ri, ci], row[ci] = row[ci], []
        # a two-column table is read as "label | value": a heading row over it ("Item | Amount") would be
        # taken for a label with its value, so it is left out of the table and written as it is
        bold = lambda cell: cell and all(r["bold"] for s in cell for r in s["runs"])
        if len(xs) == 3 and len(cells) > 2 and bold(cells[0][0]) and bold(cells[0][1]) and not any(row[1] for row in cells[1:]):
            ys, cells = ys[1:], cells[1:]
        blanks = sum(1 for row in cells for ci in range(1, len(row)) if not row[ci] and row[ci - 1])
        fits = all(s["x1"] <= xs[ci + 1] + 2 for row in cells for ci, cell in enumerate(row) for s in cell)
        if blanks and fits:  # text running across columns would wrap inside one: leave such a table as it is
            grids.append({"xs": xs, "ys": ys, "cells": cells, "blanks": blanks, "signs": signs})
    return grids


def _blank_lines(page, rules: list[dict], segments: list[dict], taken: set[int]) -> list[dict]:
    """Places to write on: {x0, x1, y, label, above}. A drawn line with nothing written on it, with the
    text to its left on the same line as `label`, else the text over it as `above`; and the space after
    a currency sign standing alone. A line whose only writing is below it is a signature line: left."""
    free = [s for s in segments if id(s) not in taken]
    left_edge = min((s["x0"] for s in segments), default=0)
    right_edge = max((s["x1"] for s in segments), default=page.rect.width)
    out: list[dict] = []
    for r in rules:
        x0, x1, y = r["x0"], r["x1"], r["y"]
        width = x1 - x0
        # a rule across most of the page, or across the whole width the text takes, divides the page;
        # measured against the page, as short labels make the text's own width narrower than any answer line
        across = x0 <= left_edge + 2 and x1 >= right_edge - 2 and right_edge - left_edge > 0.5 * page.rect.width
        if r["cuts"] or width < 24 or width > 0.7 * page.rect.width or across:
            continue
        over = [s for s in free if s["y1"] <= y + 1 and y - s["y1"] < 30 and s["x0"] < x1 and s["x1"] > x0]
        below = any(s["y0"] >= y - 1 and s["y0"] - y < 18 and s["x0"] < x1 and s["x1"] > x0 for s in free)
        on = [s for s in free if s["y1"] > y - 0.6 * s["size"] and s["y0"] < y and s["x1"] > x0 + 1 and s["x0"] < x1 - 1]
        label = None
        if on:  # writing already on the line ("₹"): the blank is what is left after it
            label = max(on, key=lambda s: s["x1"])
            if label["x1"] - x0 > 0.35 * width:
                continue
            x0 = label["x1"] + 3
        else:
            # the label sits on the line's own baseline, just before it; one further away only when
            # nothing is written over the line (a box with its label on top keeps that label)
            left = [s for s in free if abs(s["y1"] - y) <= 0.6 * s["size"] and s["x1"] <= x0 + 2 and x0 - s["x1"] < 160]
            if left:
                nearest = max(left, key=lambda s: s["x1"])
                if x0 - nearest["x1"] < 40 or not over:
                    label = nearest
            if label is None and below and not over:
                continue
        # the border of a box or table is not a line to write over: what is written over it is inside
        above = None if label or r["box"] else max(over, key=lambda s: s["y1"], default=None)
        if label is None and (above is None or y - above["y1"] < 0.9 * min(above["size"], 11)):
            continue  # nothing names it, or no room to write between the text and the line (an underline)
        if any(b["label"] is label and label is not None or b["above"] is above and above is not None for b in out):
            label = above = None  # one blank per label
        out.append({"x0": x0, "x1": x1, "y": y, "label": label, "above": above, "head": None})
    held = {id(b[k]) for b in out for k in ("label", "above") if b[k] is not None}
    for s in free:
        if s["text"] in CURRENCY and id(s) not in held:
            nxt = min((o["x0"] for o in free if o is not s and o["x0"] >= s["x1"] and o["y0"] < s["y1"] and o["y1"] > s["y0"]), default=right_edge)
            x1 = min(s["x1"] + 150, nxt - 6)
            if x1 - s["x1"] > 30:
                out.append({"x0": s["x1"] + 3, "x1": x1, "y": s["y1"], "label": s, "above": None, "head": None})
    # a line that stops short of the next thing on its row: what is written may run on to just before it
    for b in out:
        nxt = min((s["x0"] for s in free if s["x0"] >= b["x1"] and s["y0"] < b["y"] and s["y1"] > b["y"] - 10), default=None)
        if nxt is not None and 4 < nxt - b["x1"] <= 40:
            b["room"] = nxt - 4 - b["x1"]
    # a currency sign (or a stray mark) says nothing about what the amount is: the text before it on
    # its line does ("Tuition fee .... Rs. ____"), when no other blank sits between; else the heading over it
    held = {id(b[k]) for b in out for k in ("label", "above") if b[k] is not None}
    sign_like = lambda t: t in CURRENCY or not any(c.isalnum() for c in t)
    for b in out:
        sign = b["label"]
        if sign is None or not sign_like(sign["text"]):
            continue
        left = [s for s in free if id(s) not in held and abs(s["y1"] - sign["y1"]) <= 0.6 * s["size"] and s["x1"] <= sign["x0"] + 2]
        near = max(left, key=lambda s: s["x1"], default=None)
        if near and not any(o is not b and abs(o["y"] - b["y"]) < near["size"] and o["x1"] > near["x1"] and o["x0"] < sign["x0"] for o in out):
            b["label"] = near
            held.add(id(near))
            continue
        over = [s for s in free if id(s) not in held and s["y1"] <= sign["y0"] + 2 and sign["y0"] - s["y1"] < 30 and s["x0"] >= sign["x0"] - 2 and s["x1"] <= b["x1"] + 2]
        if over:
            b["head"] = max(over, key=lambda s: s["y1"])
            held.add(id(b["head"]))
    return out


def _turn(page) -> None:
    """A page turned with /Rotate, made unturned so its text, its drawings and its picture share the
    coordinates it is read in. Most often the content is drawn turned the other way so the page reads
    upright (a landscape form on a portrait sheet): the turn is kept, built into the content. When the
    text reads left to right only without the turn, the turn is what put it on its side: it is dropped."""
    if not page.rotation:
        return
    flat = turned = 0
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            n = sum(len(s["text"].strip()) for s in line["spans"])
            dx, dy = line.get("dir", (1, 0))
            if abs(dx - 1) <= 0.01 and abs(dy) <= 0.01:
                flat += n
            else:
                turned += n
    if flat > turned:
        page.set_rotation(0)
    else:
        page.remove_rotation()


def upright(data: bytes) -> bytes:
    """The PDF with no page turned by /Rotate (see `_turn`); the same bytes when none is."""
    doc = pymupdf.open(stream=data, filetype="pdf")
    try:
        if doc.needs_pass or not any(page.rotation for page in doc):
            return data
        for page in doc:
            _turn(page)
        return doc.tobytes()
    finally:
        doc.close()


def _read(page) -> dict:
    _turn(page)
    segments = _segments(page)
    rules = _rules(page)
    grids = _grids(rules, segments)
    taken = {id(s) for g in grids for row in g["cells"] for cell in row for s in cell}
    signs = {id(s) for g in grids for cell in g["signs"].values() for s in cell}  # written as they are, not blanks
    blanks = _blank_lines(page, rules, segments, taken | signs)
    return {"segments": segments, "grids": grids, "blanks": blanks, "taken": taken}


def is_form(doc) -> bool:
    """True when the pages hold drawn blanks: lines with nothing on them, or empty boxes beside labels."""
    total = letters = 0
    for page in doc:
        info = _read(page)
        total += len(info["blanks"]) + sum(g["blanks"] for g in info["grids"])
        letters += sum(len("".join(s["text"].split())) for s in info["segments"])
        letters += sum(4 if b["above"] else 2 + bool(b["label"]) + 2 * bool(b["head"]) for b in info["blanks"])
        letters += sum((len(g["ys"]) - 1) * len(g["xs"]) for g in info["grids"])
    return total >= MIN_BLANKS and letters >= MIN_TEXT


# ---------------------------------------------------------------- writing the .docx

W_NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
)
TINY = '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>'
tw = lambda pt: int(round(pt * 20))


def _xml(text: str) -> str:
    return escape(NOT_XML.sub("", text), {'"': "&quot;"})


def _rpr(run: dict, spacing: float = 0.0) -> str:
    color = f'{run["color"] & 0xFFFFFF:06X}'
    return (
        f'<w:rPr><w:rFonts w:ascii="{_xml(run["font"])}" w:hAnsi="{_xml(run["font"])}" w:cs="{_xml(run["font"])}"/>'
        + ("<w:b/><w:bCs/>" if run["bold"] else "")
        + ("<w:i/><w:iCs/>" if run["italic"] else "")
        + f'<w:color w:val="{color}"/>'
        + (f'<w:spacing w:val="{tw(spacing)}"/>' if abs(spacing) >= 0.15 else "")
        + f'<w:sz w:val="{int(round(run["size"] * 2))}"/><w:szCs w:val="{int(round(run["size"] * 2))}"/></w:rPr>'
    )


def _tracking(run: dict) -> float:
    """Letter spacing the text was set with (headings in spaced capitals), from how wide it really is."""
    text = run["text"].strip()
    if len(text) < 4 or not text.isascii() or run["font"] != "Arial":
        return 0.0
    plain = pymupdf.get_text_length(text, fontname="hebo" if run["bold"] else "helv", fontsize=run["size"])
    return (run["width"] - plain) / len(text) if run["width"] > 0 else 0.0


def _runs(seg: dict) -> str:
    return "".join(f'<w:r>{_rpr(r, _tracking(r))}<w:t xml:space="preserve">{_xml(r["text"])}</w:t></w:r>' for r in seg["runs"])


def _line(seg: dict, before: float = 0) -> str:
    height = max(seg["y1"] - seg["y0"], seg["size"] * 1.15)
    return f'<w:spacing w:before="{tw(before)}" w:after="0" w:line="{tw(height)}" w:lineRule="exact"/>'


def _frame(x: float, y: float, width: float) -> str:
    return f'<w:framePr w:w="{tw(width)}" w:wrap="around" w:vAnchor="page" w:hAnchor="page" w:x="{tw(x)}" w:y="{tw(y)}"/>'


def _ink(pix, scale: float, x: float, y: float, label: dict | None, dark: int, head: dict | None = None) -> dict:
    """The look of what gets written on a blank: the label's font; dark ink on a light page, the label's
    own colour on a dark one. After a currency sign the amount is written as large as the sign, in the
    font of the heading over it (the sign itself often comes from a symbol font)."""
    base = dict(label["runs"][-1]) if label else {"font": "Arial", "size": 9.5, "color": dark, "bold": False}
    if label is not None and label["text"] in CURRENCY:
        base["font"] = head["runs"][-1]["font"] if head else "Arial"
    px, py = min(pix.width - 1, max(0, int(x * scale))), min(pix.height - 1, max(0, int(y * scale)))
    r, g, b = pix.pixel(px, py)[:3]
    light = 0.299 * r + 0.587 * g + 0.114 * b > 140
    sign = label is not None and label["text"] in CURRENCY
    return {
        **base,
        "bold": base["bold"] if sign else False,
        "italic": False,
        "size": base["size"] if sign else min(base["size"], 11),
        "color": base["color"] if sign or not light else dark,
        "text": "",
        "width": 0,
    }


def _text_cell(seg: dict, left: float) -> str:
    return f'<w:p><w:pPr>{_line(seg)}<w:ind w:left="{tw(max(0, left))}"/></w:pPr>{_runs(seg)}</w:p>'


def _empty_cell(ink: dict, align: str = "", before: float = 0) -> str:
    return f'<w:p><w:pPr><w:spacing w:before="{tw(before)}" w:after="0" w:line="{tw(ink["size"] * 1.15)}" w:lineRule="exact"/>{align}{_rpr(ink)}</w:pPr></w:p>'


def _table(x: float, y: float, widths: list[float], rows: list[tuple[float, list[tuple[str, str]]]]) -> str:
    """A table placed on the page with no lines of its own (the page picture has them). Placed from the
    margins, which are zero: LibreOffice 7.4 drops some page-anchored tables to the top of the page.
    rows: (height, [(paragraph, vertical alignment)]); a row with one cell in a wider table spans it."""
    trs = ""
    for height, cells in rows:
        if len(cells) == 1 and len(widths) > 1:
            para, v = cells[0]
            tcs = f'<w:tc><w:tcPr><w:tcW w:w="{tw(sum(widths))}" w:type="dxa"/><w:gridSpan w:val="{len(widths)}"/><w:vAlign w:val="{v}"/></w:tcPr>{para}</w:tc>'
        else:
            tcs = "".join(
                f'<w:tc><w:tcPr><w:tcW w:w="{tw(w)}" w:type="dxa"/><w:vAlign w:val="{v}"/></w:tcPr>{para}</w:tc>' for w, (para, v) in zip(widths, cells)
            )
        trs += f'<w:tr><w:trPr><w:trHeight w:val="{tw(height)}" w:hRule="exact"/></w:trPr>{tcs}</w:tr>'
    grid = "".join(f'<w:gridCol w:w="{tw(w)}"/>' for w in widths)
    return (
        f'<w:tbl><w:tblPr><w:tblpPr w:leftFromText="0" w:rightFromText="0" w:vertAnchor="margin" w:horzAnchor="margin" w:tblpX="{tw(x)}" w:tblpY="{tw(y)}"/>'
        f'<w:tblOverlap w:val="overlap"/><w:tblW w:w="{tw(sum(widths))}" w:type="dxa"/><w:tblLayout w:type="fixed"/>'
        '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>'
        f"</w:tblPr><w:tblGrid>{grid}</w:tblGrid>{trs}</w:tbl><w:p><w:pPr>{TINY}</w:pPr></w:p>"
    )


def _page_xml(page, info: dict, pix, rid: str, n: int) -> str:
    segments, grids, blanks, taken = info["segments"], info["grids"], info["blanks"], info["taken"]
    colors: dict[int, int] = {}
    for s in segments:
        for r in s["runs"]:
            c = r["color"] & 0xFFFFFF
            if 0.299 * (c >> 16) + 0.587 * (c >> 8 & 255) + 0.114 * (c & 255) < 90:
                colors[c] = colors.get(c, 0) + len(r["text"])
    dark = max(colors, key=colors.get) if colors else 0x111827
    scale = pix.width / page.rect.width  # pixels per point of the background picture
    items: list[tuple[float, float, str]] = []
    used = {id(b[k]) for b in blanks for k in ("label", "above", "head") if b[k] is not None}

    for s in segments:
        if id(s) in taken or id(s) in used:
            continue
        ppr = _frame(s["x0"], s["y0"], s["x1"] - s["x0"] + max(8, 0.06 * (s["x1"] - s["x0"]))) + _line(s)
        items.append((s["y0"], s["x0"], f"<w:p><w:pPr>{ppr}</w:pPr>{_runs(s)}</w:p>"))

    # each blank is an empty cell with its label in the cell before it (beside) or over it (above):
    # nothing is drawn, so an unfilled blank looks as it did, and what is filled in sits on the drawn line
    for b in blanks:
        label, above = b["label"], b["above"]
        ink = _ink(pix, scale, (b["x0"] + b["x1"]) / 2, b["y"] - 4, label or above, dark, b["head"])
        need = ink["size"] * 1.2
        if label:
            top = min(label["y0"], b["y"] - need)
            head = b["head"]
            rows = [(b["y"] - top, [(f'<w:p><w:pPr>{_line(label)}</w:pPr>{_runs(label)}</w:p>', "top" if label["y0"] <= top + 0.5 else "bottom"), (_empty_cell(ink, '<w:ind w:left="40"/>'), "bottom")])]
            if head:
                rows.insert(0, (top - head["y0"], [(_text_cell(head, head["x0"] - label["x0"]), "top")]))
                top = head["y0"]
            items.append((top, label["x0"], _table(label["x0"], top, [b["x0"] - label["x0"], b["x1"] + b.get("room", 0) - b["x0"]], rows)))
        elif above:
            x = min(above["x0"], b["x0"])
            width = max(above["x1"] + 4, b["x1"]) - x
            gap = max(above["y1"] - above["y0"], b["y"] - need - above["y0"])
            xml = _table(x, above["y0"], [width], [(gap, [(_text_cell(above, above["x0"] - x), "top")]), (b["y"] - above["y0"] - gap, [(_empty_cell(ink, f'<w:ind w:left="{tw(b["x0"] - x)}"/>'), "bottom")])])
            items.append((above["y0"], x, xml))
        else:
            items.append((b["y"] - need, b["x0"], _table(b["x0"], b["y"] - need, [b["x1"] - b["x0"]], [(need, [(_empty_cell(ink), "bottom")])])))

    for g in grids:
        xs, ys, cells = g["xs"], g["ys"], g["cells"]
        # a column whose heading hugs its right edge is an amount column: what goes in does too
        hugs = lambda s, ci: s["x0"] - xs[ci] > 12 and xs[ci + 1] - s["x1"] < 0.5 * (s["x0"] - xs[ci])
        right: dict[int, float] = {}
        for ci in range(len(xs) - 1):
            first = next((row[ci][0] for row in cells if row[ci]), None)
            if first and hugs(first, ci):
                right[ci] = xs[ci + 1] - first["x1"]
        rows = []
        for ri, row in enumerate(cells):
            out = []
            # text at the top of a tall row (a table with padding, rows left room to write) stays at the
            # top, and so does what is written beside it; otherwise everything is centred in the row
            inked = [s for cell in row for s in cell]
            gap = min((s["y0"] for s in inked), default=0) - ys[ri]
            top = bool(inked) and (ys[ri + 1] - max(s["y1"] for s in inked)) - gap > max(4, 0.5 * max(s["size"] for s in inked))
            v = "top" if top else "center"
            before = lambda c: max(0, c[0]["y0"] - ys[ri]) if top else 0
            for ci, cell in enumerate(row):
                if cell and hugs(cell[0], ci):
                    out.append((f'<w:p><w:pPr>{_line(cell[0], before(cell))}<w:ind w:right="{tw(xs[ci + 1] - cell[-1]["x1"])}"/><w:jc w:val="right"/></w:pPr>{"".join(_runs(x) for x in cell)}</w:p>', v))
                elif cell:
                    out.append((f'<w:p><w:pPr>{_line(cell[0], before(cell))}<w:ind w:left="{tw(max(0, cell[0]["x0"] - xs[ci]))}"/></w:pPr>{"".join(_runs(x) for x in cell)}</w:p>', v))
                else:
                    near = next((row[k][0] for k in range(ci - 1, -1, -1) if row[k]), None)
                    ink = _ink(pix, scale, (xs[ci] + xs[ci + 1]) / 2, (ys[ri] + ys[ri + 1]) / 2, near, dark)
                    if near:
                        ink["bold"] = near["runs"][-1]["bold"]
                    pad = right.get(ci)
                    sign = g["signs"].get((ri, ci))
                    left = max(s["x1"] for s in sign) + 3 - xs[ci] if sign else min(10, (xs[ci + 1] - xs[ci]) * 0.08)
                    align = f'<w:ind w:right="{tw(pad)}"/><w:jc w:val="right"/>' if pad is not None else f'<w:ind w:left="{tw(left)}"/>'
                    out.append((_empty_cell(ink, align, gap if top else 0), v))
            rows.append((ys[ri + 1] - ys[ri], out))
        items.append((ys[0], xs[0], _table(xs[0], ys[0], [b - a for a, b in zip(xs, xs[1:])], rows)))

    cx, cy = int(page.rect.width * 12700), int(page.rect.height * 12700)
    picture = (
        f"<w:p><w:pPr>{TINY}</w:pPr><w:r><w:drawing>"
        '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>'
        f'<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="{cx}" cy="{cy}"/>'
        f'<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="{n}" name="Page {n}"/><wp:cNvGraphicFramePr/>'
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        f'<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="{n}" name="page{n}.png"/><pic:cNvPicPr/></pic:nvPicPr>'
        f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
        "</pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p>"
    )
    items.sort(key=lambda it: (round(it[0] / 4), it[1]))
    return picture + "".join(xml for _, _, xml in items)


def _background(page):
    """The page as a picture, without the text that is written back on top of it."""
    for s in _segments(page):
        page.add_redact_annot(pymupdf.Rect(s["x0"], s["y0"], s["x1"], s["y1"]), fill=False)
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
    scale = min(PX, (MAX_PIXELS / max(1, page.rect.width * page.rect.height)) ** 0.5)
    return page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)


def _picture(pix) -> tuple[str, bytes]:
    png = pix.tobytes("png")
    return ("png", png) if len(png) <= MAX_PICTURE else ("jpeg", pix.tobytes("jpeg", jpg_quality=85))


def _section(rect) -> str:
    orient = ' w:orient="landscape"' if rect.width > rect.height else ""
    return (
        f'<w:sectPr><w:pgSz w:w="{tw(rect.width)}" w:h="{tw(rect.height)}"{orient}/>'
        '<w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
    )


def to_docx(data: bytes) -> bytes:
    doc = pymupdf.open(stream=data, filetype="pdf")
    body, media, last = "", [], None
    try:
        for n, page in enumerate(doc, start=1):
            info = _read(page)
            pix = _background(page)
            media.append(_picture(pix))
            if last is not None:  # each page is a section of its own size: pages of one PDF need not match
                body += f"<w:p><w:pPr>{TINY}{_section(last)}</w:pPr></w:p>"
            body += _page_xml(page, info, pix, f"rId{n + 1}", n)
            last = page.rect
    finally:
        doc.close()
    document = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W_NS}><w:body>{body}'
        f"{_section(last)}</w:body></w:document>"
    )
    styles = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:rPrDefault>'
        '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:pPrDefault></w:docDefaults>'
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'
    )
    types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'
    )
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'<Relationship Id="rId1" Type="{rel}/officeDocument" Target="word/document.xml"/></Relationships>'
    )
    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'<Relationship Id="rId1" Type="{rel}/styles" Target="styles.xml"/>'
        + "".join(f'<Relationship Id="rId{i + 2}" Type="{rel}/image" Target="media/page{i + 1}.{ext}"/>' for i, (ext, _) in enumerate(media))
        + "</Relationships>"
    )
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", types)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/document.xml", document)
        z.writestr("word/styles.xml", styles)
        z.writestr("word/_rels/document.xml.rels", doc_rels)
        for i, (ext, picture) in enumerate(media):
            z.writestr(f"word/media/page{i + 1}.{ext}", picture)
    return out.getvalue()


# ---------------------------------------------------------------- checking the result

MOVED = 4.0  # points a word may sit away from where it was
MAX_MOVED = 0.02  # share of words allowed to; more and the rebuild is not trusted


def _holds(big: tuple, small: tuple) -> bool:
    return small[4] in big[4] and big[0] - MOVED <= small[0] and small[2] <= big[2] + MOVED and abs(big[1] - small[1]) <= MOVED


def _unmatched(want: list, got: list) -> int:
    """Words of `want` with no word of `got` where they are: the same word within MOVED points, or a
    word there that holds it or that it holds (text set in two fonts, "(₹)", is read as one word or several)."""
    by_text: dict[str, list] = {}
    for g in got:
        by_text.setdefault(g[4], []).append(g)
    off = 0
    for w in want:
        same = by_text.get(w[4], [])
        hit = next((g for g in same if abs(g[0] - w[0]) <= MOVED and abs(g[1] - w[1]) <= MOVED), None)
        if hit is not None:
            same.remove(hit)
        elif not any(_holds(g, w) or _holds(w, g) for g in got):
            off += 1
    return off


def same_layout(original: bytes, rendered: bytes) -> bool:
    """True when the rebuilt .docx, rendered back to PDF, has the original's pages with every word where
    it was, and no word the original does not show. Fonts differ a little between machines, so a few
    words a few points off still pass."""
    a = pymupdf.open(stream=original, filetype="pdf")
    b = pymupdf.open(stream=rendered, filetype="pdf")
    try:
        if len(a) != len(b):
            return False
        total = off = 0
        for pa, pb in zip(a, b):
            # each page its own size, the right way up
            if pa.rotation != pb.rotation or abs(pa.rect.width - pb.rect.width) > 2 or abs(pa.rect.height - pb.rect.height) > 2:
                return False
            hidden = _hidden(pa)  # not seen in the original, so not written back
            want = [w for w in pa.get_text("words") if (not hidden or _seen(w[4], w[:4], hidden)) and "\x00" not in w[4] and "\ufffd" not in w[4]]
            got = pb.get_text("words")
            total += max(len(want), len(got))
            off += _unmatched(want, got) + _unmatched(got, want)
        return total > 0 and off <= MAX_MOVED * total
    finally:
        a.close()
        b.close()
