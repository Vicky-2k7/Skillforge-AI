from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any, Protocol, TypeVar

from pydantic import BaseModel

TModel = TypeVar("TModel", bound=BaseModel)


@dataclass
class AIResult:
    data: Any
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    latency_ms: int = 0


@dataclass
class ProviderUsage:
    input_tokens: int = 0
    output_tokens: int = 0


class ProviderError(Exception):
    def __init__(self, message: str, *, status_code: int | None = None, retryable: bool = False,
                 rate_limited: bool = False) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable
        self.rate_limited = rate_limited


class AIProvider(Protocol):
    provider_name: str

    async def generate_text(
        self, *, system: str, messages: list[dict[str, str]], temperature: float = 0.3,
        max_tokens: int | None = None,
    ) -> AIResult: ...

    async def generate_structured(
        self, *, system: str, user: str, schema: type[TModel], temperature: float = 0.2,
        max_tokens: int | None = None,
    ) -> AIResult: ...

    def stream_structured(
        self, *, system: str, user: str, schema: type[TModel], temperature: float = 0.2,
        max_tokens: int | None = None,
    ) -> AsyncIterator[str]: ...

    async def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], ProviderUsage]: ...

    async def embed_query(self, text: str) -> tuple[list[float], ProviderUsage]: ...

    async def vision_ocr(self, image_png: bytes, page_number: int) -> str: ...


T = TypeVar("T")
