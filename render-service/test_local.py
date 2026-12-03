"""
Local check of the render service logic without Modal:
  python3 -I render-service/test_local.py samples/templates/ht06_placeholders.docx ...
Runs the same token check and batch conversion the endpoint uses.
"""

import base64
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from convert import RenderError, check_token, convert_batch  # noqa: E402

paths = sys.argv[1:] or ["samples/templates/ht06_placeholders.docx", "samples/templates/ht07_mixed_marathi.docx"]

for header, ok in [(None, False), ("Bearer nope", False), ("Bearer s3cret", True)]:
    try:
        check_token(header, "s3cret")
        assert ok, f"token {header!r} should be rejected"
    except RenderError as e:
        assert not ok and e.status == 401, (header, e.status)
print("token checks: ok")

files = [(os.path.basename(p), open(p, "rb").read()) for p in paths]
t = time.time()
results = convert_batch(files)
print(f"converted {len(results)} files in one soffice call in {time.time() - t:.1f}s")
for r in results:
    pdf = base64.b64decode(r["pdf"])
    assert pdf.startswith(b"%PDF"), r["name"]
    print(f"  {r['name']}: {r['pageCount']} page(s), {len(pdf)} bytes")

try:
    convert_batch([("bad.docx", b"not a zip")])
    raise SystemExit("bad file should fail")
except RenderError as e:
    assert e.status == 400
print("bad input rejected: ok")
