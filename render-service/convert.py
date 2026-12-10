"""
Docfit render service core: convert a batch of .docx files to PDF with ONE
LibreOffice call. Kept free of Modal and FastAPI imports so it can be tested
locally with plain Python (see test_local.py).
"""

from __future__ import annotations

import base64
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


def _soffice_to_docx(data: bytes, ext: str, soffice: str, infilter: str | None = None) -> bytes:
    work = tempfile.mkdtemp(prefix="docfit-todocx-")
    profile = f"file:///tmp/lo-{uuid.uuid4().hex}"
    try:
        src = os.path.join(work, f"in.{ext}")
        with open(src, "wb") as f:
            f.write(data)
        out = os.path.join(work, "out")
        os.mkdir(out)
        args = [soffice, f"-env:UserInstallation={profile}", "--headless", "--norestore", "--nolockcheck"]
        if infilter:
            args.append(f"--infilter={infilter}")
        args += ["--convert-to", "docx:MS Word 2007 XML", "--outdir", out, src]
        proc = subprocess.run(args, capture_output=True, timeout=CONVERT_TIMEOUT_SECONDS)
        path = os.path.join(out, "in.docx")
        if not os.path.exists(path):
            raise RenderError(422, "Could not convert the file: " + proc.stderr.decode("utf-8", "replace")[-300:])
        with open(path, "rb") as f:
            return f.read()
    finally:
        shutil.rmtree(profile[len("file://") :], ignore_errors=True)
        shutil.rmtree(work, ignore_errors=True)


def _form_pdf(data: bytes, soffice: str) -> bytes | None:
    """A PDF designed as a form (drawn lines and empty boxes to write in), rebuilt so its blanks are
    real. None for any other PDF, when it cannot be read this way, or when the rebuilt file does not
    come out looking like the original: pdf2docx takes those."""
    try:
        import pdf_form

        doc = pdf_form.pymupdf.open(stream=data, filetype="pdf")
        try:
            form = not doc.needs_pass and pdf_form.is_form(doc)
        finally:
            doc.close()
        if not form:
            return None
        docx = pdf_form.to_docx(data)
        rendered = base64.b64decode(convert_batch([("form.docx", docx)], soffice)[0]["pdf"])
        return docx if pdf_form.same_layout(data, rendered) else None
    except Exception:
        return None


def _pdf_to_docx(data: bytes, soffice: str = "soffice") -> bytes:
    # pages turned with /Rotate are unturned first: both converters read them wrong otherwise
    try:
        import pdf_form

        data = pdf_form.upright(data)
    except Exception:
        pass
    form = _form_pdf(data, soffice)
    if form is not None:
        return form
    # pdf2docx rebuilds real paragraphs and tables (LibreOffice's PDF import makes floating text boxes).
    from pdf2docx import Converter  # type: ignore

    work = tempfile.mkdtemp(prefix="docfit-pdf-")
    try:
        src, dst = os.path.join(work, "in.pdf"), os.path.join(work, "out.docx")
        with open(src, "wb") as f:
            f.write(data)
        cv = Converter(src)
        try:
            cv.convert(dst, multi_processing=False)
        finally:
            cv.close()
        with open(dst, "rb") as f:
            return f.read()
    except RenderError:
        raise
    except Exception as e:  # encrypted, damaged, or nothing pdf2docx can parse
        raise RenderError(422, f"Could not convert the PDF: {e}"[:300])
    finally:
        shutil.rmtree(work, ignore_errors=True)


def to_docx(name: str, data: bytes, soffice: str = "soffice") -> dict:
    """Turn an older Word file (.doc) or a PDF into a .docx template. Returns {"name", "docx" (base64)}."""
    if not data:
        raise RenderError(400, "No file")
    if len(data) > MAX_FILE_BYTES:
        raise RenderError(413, f"{name} is too large")
    if data.startswith(b"%PDF"):
        docx = _pdf_to_docx(data, soffice)
    elif data.startswith(b"\xd0\xcf\x11\xe0"):  # OLE compound file: .doc
        docx = _soffice_to_docx(data, "doc", soffice)
    elif data.lstrip()[:5].lower() == b"{\\rtf":
        docx = _soffice_to_docx(data, "rtf", soffice)
    else:
        raise RenderError(400, f"{name} is not a .doc or PDF file")
    return {"name": name, "docx": base64.b64encode(docx).decode("ascii")}


MAX_IMAGE_PAGES = 3
IMAGE_LONG_SIDE = 1500  # pixels: enough to read 9pt text, small enough for a vision model


def to_images(files: list[tuple[str, bytes]]) -> list[dict]:
    """The first pages of each PDF as pictures, for the AI check of a template. Returns, in input
    order, {"name", "pages": [base64 PNG or JPEG], "types": ["image/png" | "image/jpeg"]}."""
    if not files:
        raise RenderError(400, "No files")
    if len(files) > 4:
        raise RenderError(413, "At most 4 files per request")
    try:
        import pymupdf  # type: ignore
    except ImportError:  # older PyMuPDF
        import fitz as pymupdf  # type: ignore

    results = []
    for name, data in files:
        if len(data) > MAX_FILE_BYTES:
            raise RenderError(413, f"{name} is too large")
        if not data.startswith(b"%PDF"):
            raise RenderError(400, f"{name} is not a PDF file")
        try:
            doc = pymupdf.open(stream=data, filetype="pdf")
        except Exception as e:
            raise RenderError(422, f"Could not read {name}: {e}"[:300])
        try:
            pages, types = [], []
            for page in list(doc)[:MAX_IMAGE_PAGES]:
                scale = IMAGE_LONG_SIDE / max(page.rect.width, page.rect.height, 1)
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
                png = pix.tobytes("png")
                small = len(png) <= 600_000
                pages.append(base64.b64encode(png if small else pix.tobytes("jpeg", jpg_quality=80)).decode("ascii"))
                types.append("image/png" if small else "image/jpeg")
            results.append({"name": name, "pages": pages, "types": types})
        finally:
            doc.close()
    return results
