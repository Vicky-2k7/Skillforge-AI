from __future__ import annotations

import hashlib
import io
import re
import zipfile
from pathlib import Path

from app.core.exceptions import PayloadTooLargeError, UnsupportedMediaTypeError

SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str, max_length: int = 120) -> str:
    name = Path(filename or "file").name
    name = SAFE_NAME.sub("_", name).strip("._") or "file"
    if len(name) > max_length:
        stem, dot, suffix = name.rpartition(".")
        if dot and len(suffix) <= 10:
            name = stem[: max_length - len(suffix) - 1] + "." + suffix
        else:
            name = name[:max_length]
    return name


def extension_of(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def validate_document_bytes(filename: str, data: bytes, content_type: str | None,
                            max_bytes: int, allowed_extensions: set[str]) -> str:
    """Validate extension, size and magic bytes. Returns the canonical file type."""
    ext = extension_of(filename)
    if ext not in allowed_extensions or ext not in ("pdf", "pptx", "docx"):
        raise UnsupportedMediaTypeError(
            "Only PDF, PPTX and DOCX study files are supported.",
            details={"allowed_extensions": sorted(allowed_extensions & {"pdf", "pptx", "docx"})},
        )
    if len(data) == 0:
        raise UnsupportedMediaTypeError("The selected file is empty.")
    if len(data) > max_bytes:
        raise PayloadTooLargeError(
            f"The file is larger than the {max_bytes // (1024 * 1024)} MB limit."
        )
    _ = content_type  # The server trusts magic bytes, not the client MIME type.
    if ext == "pdf":
        if not data.startswith(b"%PDF-"):
            raise UnsupportedMediaTypeError("The file does not look like a valid PDF document.")
        return "pdf"
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = set(archive.namelist())
    except zipfile.BadZipFile as exc:
        raise UnsupportedMediaTypeError("The file does not look like a valid Office document.") from exc
    if "[Content_Types].xml" not in names:
        raise UnsupportedMediaTypeError("The Office file is missing its content types part.")
    if ext == "pptx" and "ppt/presentation.xml" not in names:
        raise UnsupportedMediaTypeError("The file does not contain a PowerPoint presentation.")
    if ext == "docx" and "word/document.xml" not in names:
        raise UnsupportedMediaTypeError("The file does not contain a Word document.")
    return ext


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def mime_for(file_type: str) -> str:
    return {
        "pdf": "application/pdf",
        "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }[file_type]
