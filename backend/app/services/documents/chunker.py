from __future__ import annotations

import re
from dataclasses import dataclass

SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


def estimate_tokens(text: str) -> int:
    """Cheap deterministic token estimate: ~1.3 tokens per word, at least 1."""
    words = len(re.findall(r"\S+", text))
    return max(1, round(words * 1.3))


@dataclass
class TextChunk:
    chunk_index: int
    page_number: int
    page_end: int
    content: str
    token_count: int
    chapter_index: int | None = None


def chunk_pages(
    pages: list[tuple[int, str]],
    *,
    target_tokens: int = 550,
    overlap_tokens: int = 80,
    chapter_start_pages: set[int] | None = None,
) -> list[TextChunk]:
    """Structure-aware chunking with overlap. Never crosses a chapter start page."""
    chapter_starts = chapter_start_pages or set()
    chunks: list[TextChunk] = []
    buffer: list[tuple[int, str]] = []  # (page, sentence)
    buffer_tokens = 0
    chapter_index: int | None = None

    def flush() -> None:
        nonlocal buffer, buffer_tokens
        if not buffer:
            return
        content = " ".join(sentence for _, sentence in buffer).strip()
        if content:
            first_page = buffer[0][0]
            last_page = buffer[-1][0]
            chunks.append(
                TextChunk(
                    chunk_index=len(chunks),
                    page_number=first_page,
                    page_end=max(first_page, last_page),
                    content=content,
                    token_count=estimate_tokens(content),
                    chapter_index=chapter_index,
                )
            )
            # Keep a small tail for overlap.
            if overlap_tokens > 0:
                tail: list[tuple[int, str]] = []
                tail_tokens = 0
                for item in reversed(buffer):
                    tokens = estimate_tokens(item[1])
                    if tail_tokens + tokens > overlap_tokens:
                        break
                    tail.insert(0, item)
                    tail_tokens += tokens
                buffer = tail
                buffer_tokens = tail_tokens
            else:
                buffer = []
                buffer_tokens = 0
        else:
            buffer = []
            buffer_tokens = 0

    for page_number, raw_text in pages:
        if page_number in chapter_starts and buffer:
            flush()
            buffer = []
            buffer_tokens = 0
            chapter_index = (chapter_index if chapter_index is not None else -1) + 1
        text = (raw_text or "").strip()
        if not text:
            continue
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        sentences: list[str] = []
        for paragraph in paragraphs:
            parts = [p.strip() for p in SENTENCE_SPLIT.split(paragraph) if p.strip()]
            sentences.extend(parts or [paragraph])
        for sentence in sentences:
            # A single very long sentence is split by words.
            words = sentence.split()
            pieces = [" ".join(words[i : i + 180]) for i in range(0, len(words), 180)] or [sentence]
            for piece in pieces:
                tokens = estimate_tokens(piece)
                if buffer and buffer_tokens + tokens > target_tokens:
                    flush()
                    # After flush, buffer holds overlap from the same/previous page.
                buffer.append((page_number, piece))
                buffer_tokens += tokens
                if buffer_tokens >= target_tokens and len(buffer) > 1:
                    flush()
    if buffer:
        content = " ".join(sentence for _, sentence in buffer).strip()
        if content:
            first_page = buffer[0][0]
            last_page = buffer[-1][0]
            # Avoid emitting a duplicate tail-only chunk.
            if not chunks or chunks[-1].content != content:
                chunks.append(
                    TextChunk(
                        chunk_index=len(chunks),
                        page_number=first_page,
                        page_end=max(first_page, last_page),
                        content=content,
                        token_count=estimate_tokens(content),
                        chapter_index=chapter_index,
                    )
                )
    # Renumber sequentially after any boundary handling.
    for index, chunk in enumerate(chunks):
        chunk.chunk_index = index
    return chunks
