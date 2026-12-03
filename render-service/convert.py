"""
Docfit render service core: convert a batch of .docx files to PDF with ONE
LibreOffice call. Kept free of Modal and FastAPI imports so it can be tested
locally with plain Python (see test_local.py).
"""

from __future__ import annotations

import base64
import hmac
import os
import re
import shutil
import subprocess
import tempfile
import uuid

MAX_FILES = 200
MAX_FILE_BYTES = 15 * 1024 * 1024
MAX_REQUEST_BYTES = 100 * 1024 * 1024
CONVERT_TIMEOUT_SECONDS = 270


class RenderError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def check_token(authorization: str | None, expected: str | None) -> None:
    """Bearer-token check with a constant-time compare. Raises RenderError(401)."""
    if not expected:
        raise RenderError(500, "DOCFIT_RENDER_TOKEN is not configured")
    if not authorization or not authorization.startswith("Bearer "):
        raise RenderError(401, "Missing bearer token")
    if not hmac.compare_digest(authorization[len("Bearer ") :].strip(), expected):
        raise RenderError(401, "Wrong token")


def count_pages(pdf: bytes) -> int:
    try:
        from pypdf import PdfReader  # type: ignore
        import io

        return len(PdfReader(io.BytesIO(pdf)).pages)
    except ImportError:
        # Fallback: count page objects (good enough for LibreOffice output).
        return max(1, len(re.findall(rb"/Type\s*/Page(?!s)", pdf)))


def convert_batch(files: list[tuple[str, bytes]], soffice: str = "soffice") -> list[dict]:
    """Convert every .docx in `files` in one soffice call. Returns, in input order,
    {"name", "pdf" (base64), "pageCount"} per file."""
    if not files:
        raise RenderError(400, "No files")
    if len(files) > MAX_FILES:
        raise RenderError(413, f"At most {MAX_FILES} files per request")
    work = tempfile.mkdtemp(prefix="docfit-render-")
    try:
        inputs = []
        for i, (name, data) in enumerate(files):
            if len(data) > MAX_FILE_BYTES:
                raise RenderError(413, f"{name} is too large")
            if not data.startswith(b"PK"):
                raise RenderError(400, f"{name} is not a .docx file")
            path = os.path.join(work, f"doc{i:04d}.docx")
            with open(path, "wb") as f:
                f.write(data)
            inputs.append(path)
        out = os.path.join(work, "out")
        os.mkdir(out)
        # A fresh profile per call so concurrent calls on one container don't clash.
        profile = f"file:///tmp/lo-{uuid.uuid4().hex}"
        try:
            proc = subprocess.run(
                [
                    soffice,
                    f"-env:UserInstallation={profile}",
                    "--headless",
                    "--norestore",
                    "--nolockcheck",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    out,
                    *inputs,
                ],
                capture_output=True,
                timeout=CONVERT_TIMEOUT_SECONDS,
            )
        finally:
            shutil.rmtree(profile[len("file://") :], ignore_errors=True)
        results = []
        for i, (name, _) in enumerate(files):
            pdf_path = os.path.join(out, f"doc{i:04d}.pdf")
            if not os.path.exists(pdf_path):
                detail = proc.stderr.decode("utf-8", "replace")[-300:]
                raise RenderError(422, f"Could not convert {name}: {detail}")
            with open(pdf_path, "rb") as f:
                pdf = f.read()
            results.append({"name": name, "pdf": base64.b64encode(pdf).decode("ascii"), "pageCount": count_pages(pdf)})
        return results
    finally:
        shutil.rmtree(work, ignore_errors=True)
