from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.services.documents.extraction import ExtractedDocument

CHAPTER_PATTERNS = [
    re.compile(r"^\s*(chapter|unit|part|section)\s+([0-9]+|[ivxlcdm]+)\b[:\-.\s]*(.{0,90})$", re.IGNORECASE),
    re.compile(r"^\s*([0-9]{1,2})\.\s+([A-Z][^\n]{2,80})$"),
]
HEADING_STYLE = re.compile(r"^#{1,2}\s+(.{2,100})$")
NUMBERED_HEADING = re.compile(r"^([0-9]{1,2}(?:\.[0-9]{1,2}){0,2})\s+([A-Za-z][^\n]{2,80})$")


@dataclass
class OutlineTopic:
    name: str
    description: str = ""
    start_page: int | None = None
    end_page: int | None = None
    chapter_index: int = 0


@dataclass
class OutlineChapter:
    chapter_index: int
    title: str
    start_page: int | None
    end_page: int | None
    summary: str = ""
    topics: list[OutlineTopic] = field(default_factory=list)


def _guess_title(line: str) -> str | None:
    stripped = line.strip()
    if not stripped or len(stripped) > 100:
        return None
    match = HEADING_STYLE.match(stripped)
    if match:
        return match.group(1).strip()
    for pattern in CHAPTER_PATTERNS[:1]:
        match = pattern.match(stripped)
        if match:
            title = stripped.strip()
            return title if len(title) <= 90 else None
    match = NUMBERED_HEADING.match(stripped)
    if match and not match.group(2).endswith("."):
        return stripped
    if stripped.isupper() and 3 <= len(stripped) <= 70 and any(c.isalpha() for c in stripped):
        return stripped.title()
    return None


def heuristic_outline(extracted: ExtractedDocument, document_title: str) -> list[OutlineChapter]:
    count = max(1, extracted.page_count)
    starts: list[tuple[int, str]] = []
    toc = [(title, page) for level, title, page in extracted.toc if level <= 2 and 1 <= page <= count]
    if toc:
        seen: set[int] = set()
        for title, page in sorted(toc, key=lambda item: item[1]):
            if page in seen:
                continue
            seen.add(page)
            starts.append((page, title[:160]))
    if not starts:
        for page in extracted.pages:
            if len(starts) >= 30:
                break
            for line in page.text.splitlines()[:12]:
                title = _guess_title(line)
                if title:
                    if not starts or starts[-1][0] != page.page_number:
                        starts.append((page.page_number, title))
                    break
    if not starts or starts[0][0] != 1:
        starts.insert(0, (1, document_title[:160] or "Overview"))
    # De-duplicate page numbers while preserving the first title.
    clean: list[tuple[int, str]] = []
    for page, title in starts:
        if clean and clean[-1][0] == page:
            continue
        clean.append((page, title))
    chapters: list[OutlineChapter] = []
    for index, (page, title) in enumerate(clean):
        end = (clean[index + 1][0] - 1) if index + 1 < len(clean) else count
        end = max(page, end)
        chapter = OutlineChapter(
            chapter_index=index,
            title=title.strip() or f"Chapter {index + 1}",
            start_page=page,
            end_page=end,
            summary="",
        )
        chapter.topics.append(
            OutlineTopic(
                name=chapter.title,
                description="",
                start_page=page,
                end_page=end,
                chapter_index=index,
            )
        )
        chapters.append(chapter)
    return chapters


def slugify(value: str, fallback: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return (slug or fallback)[:80]
