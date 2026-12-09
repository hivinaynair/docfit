"""
Docfit render service on Modal: .docx → PDF with LibreOffice.

  POST /   multipart/form-data, one or more parts named "files" (.docx)
           Authorization: Bearer <Vercel OIDC token of the docfit project>
  → 200 {"results": [{"name", "pdf": base64, "pageCount"}]}   (input order)

  POST /?to=docx   one part named "files": an older Word file (.doc) or a PDF
  → 200 {"results": [{"name", "docx": base64}]}   (to use it as a template)
  → 401 for any other caller (see auth.py)

URL:     https://<modal-workspace>--docfit-render-convert.modal.run
Deploy:  modal deploy render-service/app.py   (GitHub Actions: .github/workflows/deploy-render.yml)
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
    .pip_install("fastapi[standard]", "pypdf", "pyjwt[crypto]>=2.15", "pdf2docx==0.5.13")
    .add_local_file(Path(__file__).parent / "convert.py", "/root/convert.py")
    .add_local_file(Path(__file__).parent / "pdf_form.py", "/root/pdf_form.py")
    .add_local_file(Path(__file__).parent / "auth.py", "/root/auth.py")
)

app = modal.App("docfit-render", image=image)

with image.imports():
    from fastapi import Request


@app.function(
    timeout=300,  # 5 minutes per request
    scaledown_window=120,  # keep a warm container for 2 minutes so a class batch reuses it
    cpu=2.0,
    memory=2048,
)
@modal.concurrent(max_inputs=4)
@modal.fastapi_endpoint(method="POST", docs=False)
async def convert(request: Request):
    from fastapi.concurrency import run_in_threadpool
    from fastapi.responses import JSONResponse

    from auth import verify_vercel_oidc
    from convert import MAX_REQUEST_BYTES, RenderError, convert_batch, to_docx, to_images

    try:
        # Fetching Vercel's keys is blocking I/O (cached after the first call).
        await run_in_threadpool(verify_vercel_oidc, request.headers.get("authorization"))
        length = int(request.headers.get("content-length") or 0)
        if length <= 0 or length > MAX_REQUEST_BYTES:
            raise RenderError(413, "Request body missing or too large")
        form = await request.form(max_files=200)
        files = []
        for part in form.getlist("files"):
            if hasattr(part, "read"):
                files.append((part.filename or "document.docx", await part.read()))
        if request.query_params.get("to") == "docx":
            if len(files) != 1:
                raise RenderError(400, "Send one file to convert")
            results = [await run_in_threadpool(to_docx, *files[0])]
        elif request.query_params.get("to") == "png":
            results = await run_in_threadpool(to_images, files)
        else:
            results = await run_in_threadpool(convert_batch, files)
        return JSONResponse({"results": results})
    except RenderError as e:
        return JSONResponse({"error": e.message}, status_code=e.status)
