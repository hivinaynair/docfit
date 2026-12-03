"""Regenerate every Docfit sample: templates, truth files and spreadsheets.

Run from anywhere:  python3 samples/_generate/make_all.py
Add --check to also render each template with LibreOffice (1 A4 page check) and verify truth files.
"""
import importlib
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

TEMPLATE_MODULES = [
    "ht01_underscores", "ht02_table_cells", "ht03_inline_sentence", "ht04_last_year_filled",
    "ht05_colon_only", "ht06_placeholders", "ht07_mixed_marathi", "ht08_tricky",
]


def main():
    from common import write_truth
    for name in TEMPLATE_MODULES:
        mod = importlib.import_module(name)
        out = mod.build()
        write_truth(mod.NAME, **mod.TRUTH)
        print("wrote", out.relative_to(HERE.parent.parent))
    import spreadsheets
    for out in spreadsheets.build_all():
        print("wrote", out.relative_to(HERE.parent.parent))
    import real_world_truth
    real_world_truth.write_all()
    if "--check" in sys.argv:
        rc = subprocess.call([sys.executable, str(HERE / "verify_truth.py")])
        rc |= subprocess.call([sys.executable, str(HERE / "render_check.py")])
        sys.exit(rc)


if __name__ == "__main__":
    main()
