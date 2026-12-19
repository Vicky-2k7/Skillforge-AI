from __future__ import annotations

import io
import re
import unicodedata
import zipfile
from dataclasses import dataclass, field

import pymupdf


class ExtractionError(Exception):
    """Raised when a document cannot be read at all."""


@dataclass
class PageText:
    page_number: int
    text: str
    needs_ocr: bool = False
    image_png: bytes | None = None


@dataclass
class ExtractedDocument:
    pages: list[PageText]
    page_count: int
    toc: list[tuple[int, str, int]] = field(default_factory=list)


def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text or "")
    text = text.replace("\u00ad", "")
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_pdf(data: bytes) -> ExtractedDocument:
    try:
        document = pymupdf.open(stream=data, filetype="pdf")
    except (pymupdf.FileDataError, RuntimeError, ValueError) as exc:
        raise ExtractionError("The PDF file could not be opened. It may be damaged.") from exc
    if document.needs_pass:
        document.close()
        raise ExtractionError("The PDF is password protected and cannot be processed.")
    toc: list[tuple[int, str, int]] = []
    try:
        for level, title, page in document.get_toc(simple=True) or []:
            if title and page >= 1:
                toc.append((int(level), str(title).strip(), int(page)))
    except (RuntimeError, TypeError, ValueError):
        toc = []
    pages: list[PageText] = []
    for index, page in enumerate(document, start=1):
        raw = page.get_text("text") or ""
        text = clean_text(raw)
        needs_ocr = len(text) < 40 and bool(page.get_images(full=True))
        png: bytes | None = None
        if needs_ocr:
            try:
                png = page.get_pixmap(dpi=150).tobytes("png")
            except (OSError, RuntimeError, ValueError):
                png = None
        pages.append(PageText(page_number=index, text=text, needs_ocr=needs_ocr, image_png=png))
    count = document.page_count
    document.close()
    if count == 0:
        raise ExtractionError("The PDF has no pages.")
    return ExtractedDocument(pages=pages, page_count=count, toc=toc)


def _extract_pptx(data: bytes) -> ExtractedDocument:
    from pptx import Presentation
    from pptx.exc import PackageNotFoundError

    try:
        deck = Presentation(io.BytesIO(data))
    except (PackageNotFoundError, zipfile.BadZipFile, KeyError, OSError, TypeError, ValueError) as exc:
        raise ExtractionError("The PPTX file could not be opened. It may be damaged.") from exc
    pages: list[PageText] = []
    for index, slide in enumerate(deck.slides, start=1):
        lines: list[str] = []
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False) and shape.text_frame is not None:
                for paragraph in shape.text_frame.paragraphs:
                    text = "".join(run.text for run in paragraph.runs).strip()
                    if text:
                        lines.append(text)
            if getattr(shape, "has_table", False):
                for row in shape.table.rows:
                    lines.append(" | ".join(cell.text.strip() for cell in row.cells))
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                lines.append(f"Speaker notes: {notes}")
        pages.append(PageText(page_number=index, text=clean_text("\n".join(lines))))
    if not pages:
        raise ExtractionError("The presentation has no slides.")
    return ExtractedDocument(pages=pages, page_count=len(pages))


def _extract_docx(data: bytes) -> ExtractedDocument:
    from docx import Document
    from docx.opc.exceptions import PackageNotFoundError

    try:
        document = Document(io.BytesIO(data))
    except (PackageNotFoundError, zipfile.BadZipFile, KeyError, OSError, TypeError, ValueError) as exc:
        raise ExtractionError("The DOCX file could not be opened. It may be damaged.") from exc
    pages: list[PageText] = []
    current: list[str] = []
    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if not text:
            continue
        style = (paragraph.style.name or "").lower() if paragraph.style is not None else ""
        if style.startswith("heading 1") and current:
            pages.append(PageText(page_number=len(pages) + 1, text=clean_text("\n".join(current))))
            current = []
        if style.startswith("heading"):
            current.append(f"# {text}")
        else:
            current.append(text)
    for table in document.tables:
        rows = [" | ".join(cell.text.strip() for cell in row.cells) for row in table.rows]
        current.append("\n".join(rows))
    if current:
        pages.append(PageText(page_number=len(pages) + 1, text=clean_text("\n".join(current))))
    # Logical pages can be long; split large blocks into roughly one-page segments.
    final: list[PageText] = []
    for page in pages:
        chunks = _split_long_page(page.text)
        for piece in chunks:
            final.append(PageText(page_number=len(final) + 1, text=piece))
        _ = page
    if not final:
        raise ExtractionError("The Word document has no readable text.")
    return ExtractedDocument(pages=final, page_count=len(final))


def _split_long_page(text: str, max_chars: int = 4000) -> list[str]:
    if len(text) <= max_chars:
        return [text]
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    pieces: list[str] = []
    buffer: list[str] = []
    size = 0
    for paragraph in paragraphs:
        if size + len(paragraph) > max_chars and buffer:
            pieces.append("\n\n".join(buffer))
            buffer, size = [], 0
        buffer.append(paragraph)
        size += len(paragraph)
    if buffer:
        pieces.append("\n\n".join(buffer))
    return pieces


def extract_document(data: bytes, file_type: str) -> ExtractedDocument:
    if file_type == "pdf":
        return _extract_pdf(data)
    if file_type == "pptx":
        return _extract_pptx(data)
    if file_type == "docx":
        return _extract_docx(data)
    raise ExtractionError("Unsupported file type.")
