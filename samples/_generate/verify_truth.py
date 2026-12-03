"""Verify every *.truth.json against its .docx.

Document text = the text of every w:p in body order, one line per paragraph, including paragraphs in
table cells (nested tables too) and in text boxes; the duplicate VML copy of a text box
(mc:Fallback) is skipped. Checks:
  * every anchor occurs EXACTLY once in that text
  * every existing_text and must_not_mark string occurs at least once
  * ids are unique snake_case; action/kind values are valid; leave => column null
  * column is a header of spreadsheets/class10_students.xlsx, "CONSTANT:<text>", or null

Only python-docx / lxml / zipfile are used to read files (downloaded ones are untrusted data).
Usage: python3 samples/_generate/verify_truth.py
"""
import json
import re
import sys
from pathlib import Path

import docx
from docx.oxml.ns import qn
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
SAMPLES = HERE.parent
MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
KINDS = {"text", "date", "number", "constant", "signature", "photo", "office_use"}


def paragraph_text(p) -> str:
    """Text of one w:p, excluding text that belongs to paragraphs nested inside it (text boxes)."""
    out = []
    for el in p.iter(qn("w:t"), qn("w:tab"), qn("w:br")):
        owner = next(a for a in el.iterancestors(qn("w:p")))
        if owner is not p:
            continue
        if any(a.tag == MC_FALLBACK for a in el.iterancestors()):
            continue
        if el.tag == qn("w:t"):
            out.append(el.text or "")
        elif el.tag == qn("w:tab"):
            out.append("\t")
        else:
            out.append("\n")
    return "".join(out)


def document_text(path: Path) -> str:
    d = docx.Document(str(path))
    lines = []
    for p in d.element.body.iter(qn("w:p")):
        if any(a.tag == MC_FALLBACK for a in p.iterancestors()):
            continue
        lines.append(paragraph_text(p))
    return "\n".join(lines)


def main() -> int:
    wb = load_workbook(SAMPLES / "spreadsheets" / "class10_students.xlsx", read_only=True)
    headers = {c for c in next(wb["Class 10"].iter_rows(min_row=1, max_row=1, values_only=True)) if c}
    truths = sorted((SAMPLES / "templates").glob("*.truth.json")) + sorted((SAMPLES / "real-world").glob("*.truth.json"))
    failures = 0
    for tp in truths:
        t = json.loads(tp.read_text(encoding="utf-8"))
        doc_path = tp.parent / t["template"]
        if not doc_path.exists():
            print(f"SKIP {tp.name}: {t['template']} not present")
            continue
        text = document_text(doc_path)
        errs = []
        ids = [p["id"] for p in t["places"]]
        if len(ids) != len(set(ids)):
            errs.append("duplicate ids")
        for p in t["places"]:
            pid = p["id"]
            if not re.fullmatch(r"[a-z][a-z0-9_]*", pid):
                errs.append(f"{pid}: id not snake_case")
            n = text.count(p["anchor"])
            if n != 1:
                errs.append(f"{pid}: anchor {p['anchor']!r} occurs {n}x")
            if p["existing_text"] is not None and p["existing_text"] not in text:
                errs.append(f"{pid}: existing_text {p['existing_text']!r} missing")
            if p["action"] not in ("fill", "leave"):
                errs.append(f"{pid}: bad action")
            if p["kind"] not in KINDS:
                errs.append(f"{pid}: bad kind {p['kind']}")
            if not p["label_keywords"] or any(k != k.lower() for k in p["label_keywords"]):
                errs.append(f"{pid}: label_keywords must be non-empty lowercase")
            col = p["column"]
            if p["action"] == "leave" and col is not None:
                errs.append(f"{pid}: leave must have column null")
            if col is not None and not col.startswith("CONSTANT:") and col not in headers:
                errs.append(f"{pid}: column {col!r} not a spreadsheet header")
            if p["kind"] == "constant" and not (col or "").startswith("CONSTANT:"):
                errs.append(f"{pid}: constant kind needs CONSTANT: column")
        for s in t["must_not_mark"]:
            if s not in text:
                errs.append(f"must_not_mark {s!r} missing")
        fills = sum(p["action"] == "fill" for p in t["places"])
        status = "OK  " if not errs else "FAIL"
        print(f"{status} {tp.parent.name}/{tp.name}: {len(t['places'])} places ({fills} fill, "
              f"{len(t['places']) - fills} leave), {len(t['must_not_mark'])} must_not_mark")
        for e in errs:
            print("     -", e)
        failures += bool(errs)
    print("ALL OK" if not failures else f"{failures} file(s) failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
