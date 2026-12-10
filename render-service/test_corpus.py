"""
Every PDF in samples/hunt/pdf is read again and compared with what it gave last time
(samples/hunt/expected-pdf.json). Needs PyMuPDF only (no LibreOffice):
  python3 -I render-service/test_corpus.py            # check
  python3 -I render-service/test_corpus.py --update   # after a change that is meant: read the diff
A difference is not always a bug, but it is always a change in what a teacher's PDF turns into.
"""

import io
import json
import os
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pdf_form  # noqa: E402
from pdf_form import pymupdf  # noqa: E402

DIR = os.path.join(HERE, "..", "samples", "hunt")
FILE = os.path.join(DIR, "expected-pdf.json")


def label(blank: dict) -> str:
    seg = blank["label"] or blank["above"] or blank["head"]
    return seg["text"][:40] if seg else ""


def read(data: bytes):
    if not data.startswith(b"%PDF"):
        return "not a PDF"
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception:
        return "cannot open"
    try:
        if doc.needs_pass:
            return "locked"
    finally:
        doc.close()
    try:
        data = pdf_form.upright(data)
    except Exception:
        pass
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
        try:
            form = pdf_form.is_form(doc)
        finally:
            doc.close()
        doc = pymupdf.open(stream=data, filetype="pdf")
        try:
            pages = []
            for page in doc:
                info = pdf_form._read(page)
                pages.append(
                    {
                        "size": [round(page.rect.width), round(page.rect.height)],
                        "lines": sorted(label(b) for b in info["blanks"]),
                        "boxes": [g["blanks"] for g in info["grids"]],
                    }
                )
        finally:
            doc.close()
    except Exception:
        return "cannot read"
    out = {"form": form, "pages": pages}
    if form:  # the rebuilt file must come out as a .docx with one section per page
        try:
            xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(data))).read("word/document.xml").decode()
            out["sections"] = xml.count("<w:sectPr>")
        except Exception:
            out["sections"] = "failed"
    return out


names = sorted(n for n in os.listdir(os.path.join(DIR, "pdf")) if not n.startswith("."))
seen = {}
for name in names:
    with open(os.path.join(DIR, "pdf", name), "rb") as f:
        seen[name] = read(f.read())

if "--update" in sys.argv:
    with open(FILE, "w") as f:
        json.dump(seen, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"saved {len(seen)} results")
    sys.exit(0)

with open(FILE) as f:
    expected = json.load(f)
failed = 0
for name in sorted(set(seen) | set(expected)):
    got, want = seen.get(name, "file is gone"), expected.get(name, "new file: run with --update")
    if got != want:
        failed += 1
        print(f"FAIL {name}\n  was {json.dumps(want, ensure_ascii=False)}\n  now {json.dumps(got, ensure_ascii=False)}")
print(f"{len(seen) - failed} of {len(seen)} PDFs read as before")
sys.exit(1 if failed else 0)
