"""Render every template to PDF with LibreOffice and check it is exactly one A4 page.

Usage: python3 samples/_generate/render_check.py [--png OUTDIR] [names...]
Only our own generated templates are rendered (never third-party files).
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from pypdf import PdfReader

HERE = Path(__file__).resolve().parent
TEMPLATES = HERE.parent / "templates"


def main(argv):
    png_dir = None
    if "--png" in argv:
        i = argv.index("--png")
        png_dir = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    files = sorted(TEMPLATES.glob("*.docx"))
    if argv:
        files = [f for f in files if any(a in f.name for a in argv)]
    ok = True
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", tmp, *map(str, files)],
                       check=True, capture_output=True)
        for f in files:
            pdf = Path(tmp) / (f.stem + ".pdf")
            r = PdfReader(str(pdf))
            n = len(r.pages)
            box = r.pages[0].mediabox
            w, h = float(box.width), float(box.height)
            a4 = abs(w - 595.3) < 2 and abs(h - 841.9) < 2
            status = "OK " if (n == 1 and a4) else "BAD"
            ok &= status == "OK "
            print(f"{status} {f.name}: {n} page(s), {w:.0f}x{h:.0f} pt{' (A4)' if a4 else ''}")
            if png_dir:
                png_dir.mkdir(parents=True, exist_ok=True)
                subprocess.run(["pdftoppm", "-png", "-r", "70", "-f", "1", "-l", "1", str(pdf),
                                str(png_dir / f.stem)], check=True)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
