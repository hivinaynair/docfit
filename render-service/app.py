"""
Docfit render service on Modal: .docx → PDF with LibreOffice.

  POST /   multipart/form-data, one or more parts named "files" (.docx)
           Authorization: Bearer <DOCFIT_RENDER_TOKEN>
  → 200 {"results": [{"name", "pdf": base64, "pageCount"}]}   (input order)

Deploy:  modal deploy render-service/app.py
"""

from __future__ import annotations

from pathlib import Path

import modal

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install(
        "libreoffice-writer-nogui",
        "fonts-noto-core",  # includes Noto Sans Devanagari (Marathi / Hindi)
        "fonts-noto-extra",
        "fonts-liberation2",  # metric-compatible Arial, Times New Roman, Courier New
        "fonts-dejavu",
        "fonts-crosextra-carlito",  # metric-compatible Calibri
        "fonts-crosextra-caladea",  # metric-compatible Cambria
    )
    .pip_install("fastapi[standard]", "pypdf")
    .add_local_file(Path(__file__).parent / "convert.py", "/root/convert.py")
)

app = modal.App("docfit-render", image=image)

with image.imports():
    from fastapi import Request


@app.function(
    secrets=[modal.Secret.from_name("docfit-render")],
    timeout=300,  # 5 minutes per request
    scaledown_window=120,  # keep a warm container for 2 minutes so a class batch reuses it
    cpu=2.0,
    memory=2048,
)
@modal.concurrent(max_inputs=4)
@modal.fastapi_endpoint(method="POST", docs=False)
async def render(request: Request):
    import os

    from fastapi.concurrency import run_in_threadpool
    from fastapi.responses import JSONResponse

    from convert import MAX_REQUEST_BYTES, RenderError, check_token, convert_batch

    try:
        check_token(request.headers.get("authorization"), os.environ.get("DOCFIT_RENDER_TOKEN"))
        length = int(request.headers.get("content-length") or 0)
        if length <= 0 or length > MAX_REQUEST_BYTES:
            raise RenderError(413, "Request body missing or too large")
        form = await request.form(max_files=200)
        files = []
        for part in form.getlist("files"):
            if hasattr(part, "read"):
                files.append((part.filename or "document.docx", await part.read()))
        results = await run_in_threadpool(convert_batch, files)
        return JSONResponse({"results": results})
    except RenderError as e:
        return JSONResponse({"error": e.message}, status_code=e.status)
