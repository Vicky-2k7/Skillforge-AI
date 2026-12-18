from __future__ import annotations

import base64
import json
import re
import time
from collections.abc import AsyncIterator
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel

from app.core.config import Settings
from app.services.ai.interfaces import AIResult, ProviderError, ProviderUsage

T = TypeVar("T", bound=BaseModel)

JSON_BLOCK = re.compile(r"```(?:json)?\s*(\{.*\})\s*```", re.DOTALL)


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    match = JSON_BLOCK.search(cleaned)
    if match:
        cleaned = match.group(1)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start >= 0 and end > start:
            return json.loads(cleaned[start : end + 1])
        raise ProviderError("The AI provider did not return valid JSON.", retryable=False)


def _classify_status(status_code: int) -> ProviderError:
    if status_code == 429:
        return ProviderError("AI provider rate limit reached.", status_code=429, retryable=True, rate_limited=True)
    if status_code in (408, 409, 425, 500, 502, 503, 504):
        return ProviderError("AI provider is temporarily unavailable.", status_code=status_code, retryable=True)
    if status_code in (401, 403):
        return ProviderError("AI provider rejected the configured credentials.", status_code=status_code)
    return ProviderError("AI provider request failed.", status_code=status_code)


async def _sse_data(response: httpx.Response) -> AsyncIterator[str]:
    """Yield data payloads from an event-stream response, ignoring comments and DONE markers."""
    data_lines: list[str] = []
    async for line in response.aiter_lines():
        if not line:
            if data_lines:
                payload = "\n".join(data_lines)
                data_lines.clear()
                if payload != "[DONE]":
                    yield payload
            continue
        if line.startswith(":"):
            continue
        field, separator, value = line.partition(":")
        if separator and field == "data":
            data_lines.append(value.removeprefix(" "))
    if data_lines:
        payload = "\n".join(data_lines)
        if payload != "[DONE]":
            yield payload


class GeminiProvider:
    provider_name = "gemini"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.api_key = settings.GEMINI_API_KEY
        self.base_url = settings.GEMINI_BASE_URL.rstrip("/")

    def _headers(self) -> dict[str, str]:
        return {"x-goog-api-key": self.api_key, "Content-Type": "application/json"}

    async def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.api_key:
            raise ProviderError("GEMINI_API_KEY is not configured.")
        timeout = httpx.Timeout(self.settings.AI_REQUEST_TIMEOUT_SECONDS)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(f"{self.base_url}/{path}", headers=self._headers(), json=payload)
        except httpx.TimeoutException as exc:
            raise ProviderError("AI provider request timed out.", retryable=True) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("Could not reach the AI provider.", retryable=True) from exc
        if response.status_code >= 400:
            raise _classify_status(response.status_code)
        return response.json()

    async def generate_text(self, *, system: str, messages: list[dict[str, str]], temperature: float = 0.3,
                            max_tokens: int | None = None) -> AIResult:
        start = time.perf_counter()
        contents = [
            {"role": "user" if m.get("role") == "user" else "model", "parts": [{"text": m.get("content", "")}]}
            for m in messages
        ]
        payload = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens or self.settings.AI_MAX_OUTPUT_TOKENS,
            },
        }
        data = await self._post(f"models/{self.settings.GEMINI_CHAT_MODEL}:generateContent", payload)
        text = _gemini_text(data)
        usage = data.get("usageMetadata") or {}
        return AIResult(
            data=text,
            provider=self.provider_name,
            model=self.settings.GEMINI_CHAT_MODEL,
            input_tokens=int(usage.get("promptTokenCount") or 0),
            output_tokens=int(usage.get("candidatesTokenCount") or 0),
            latency_ms=int((time.perf_counter() - start) * 1000),
        )

    async def generate_structured(self, *, system: str, user: str, schema: type[T], temperature: float = 0.2,
                                  max_tokens: int | None = None) -> AIResult:
        start = time.perf_counter()
        instruction = (
            f"{system}\n\nReturn only one JSON object that matches this JSON schema:\n"
            f"{json.dumps(schema.model_json_schema(), separators=(',', ':'))}"
        )
        payload = {
            "systemInstruction": {"parts": [{"text": instruction}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens or self.settings.AI_MAX_OUTPUT_TOKENS,
                "responseMimeType": "application/json",
            },
        }
        data = await self._post(f"models/{self.settings.GEMINI_STRUCTURED_MODEL}:generateContent", payload)
        text = _gemini_text(data)
        try:
            parsed = schema.model_validate(_extract_json(text))
        except Exception as exc:
            raise ProviderError("The AI provider returned an invalid structured response.", retryable=False) from exc
        usage = data.get("usageMetadata") or {}
        return AIResult(
            data=parsed,
            provider=self.provider_name,
            model=self.settings.GEMINI_STRUCTURED_MODEL,
            input_tokens=int(usage.get("promptTokenCount") or 0),
            output_tokens=int(usage.get("candidatesTokenCount") or 0),
            latency_ms=int((time.perf_counter() - start) * 1000),
        )

    async def stream_structured(self, *, system: str, user: str, schema: type[T], temperature: float = 0.2,
                                max_tokens: int | None = None) -> AsyncIterator[str]:
        if not self.api_key:
            raise ProviderError("GEMINI_API_KEY is not configured.")
        instruction = (
            f"{system}\n\nReturn only one JSON object that matches this JSON schema:\n"
            f"{json.dumps(schema.model_json_schema(), separators=(',', ':'))}"
        )
        payload = {
            "systemInstruction": {"parts": [{"text": instruction}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens or self.settings.AI_MAX_OUTPUT_TOKENS,
                "responseMimeType": "application/json",
            },
        }
        timeout = httpx.Timeout(self.settings.AI_REQUEST_TIMEOUT_SECONDS)
        url = f"{self.base_url}/models/{self.settings.GEMINI_STRUCTURED_MODEL}:streamGenerateContent"
        emitted = False
        try:
            async with httpx.AsyncClient(timeout=timeout) as client, client.stream(
                "POST", url, params={"alt": "sse"}, headers=self._headers(), json=payload
            ) as response:
                    if response.status_code >= 400:
                        await response.aread()
                        raise _classify_status(response.status_code)
                    async for raw in _sse_data(response):
                        try:
                            data = json.loads(raw)
                        except json.JSONDecodeError as exc:
                            raise ProviderError("The AI provider returned an invalid stream event.") from exc
                        text = _gemini_text(data) if data.get("candidates") else ""
                        if text:
                            emitted = True
                            yield text
        except httpx.TimeoutException as exc:
            raise ProviderError("AI provider request timed out.", retryable=True) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("Could not reach the AI provider.", retryable=True) from exc
        if not emitted:
            raise ProviderError("The AI provider returned no streamed content.", retryable=True)

    async def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], ProviderUsage]:
        requests = [
            {
                "model": f"models/{self.settings.GEMINI_EMBEDDING_MODEL}",
                "content": {"parts": [{"text": text}]},
                "outputDimensionality": self.settings.AI_EMBEDDING_DIMENSIONS,
            }
            for text in texts
        ]
        data = await self._post(f"models/{self.settings.GEMINI_EMBEDDING_MODEL}:batchEmbedContents", {"requests": requests})
        vectors = [list(map(float, item.get("values", []))) for item in data.get("embeddings", [])]
        if len(vectors) != len(texts):
            raise ProviderError("The embedding provider returned an unexpected number of vectors.")
        return vectors, ProviderUsage(input_tokens=sum(max(1, len(t) // 4) for t in texts))

    async def embed_query(self, text: str) -> tuple[list[float], ProviderUsage]:
        vectors, usage = await self.embed_texts([text])
        return vectors[0], usage

    async def vision_ocr(self, image_png: bytes, page_number: int) -> str:
        payload = {
            "systemInstruction": {"parts": [{"text": "Transcribe all readable text from this page image. Return only the text."}]},
            "contents": [{
                "role": "user",
                "parts": [
                    {"text": f"Page {page_number}. Transcribe all text exactly as printed."},
                    {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(image_png).decode("ascii")}},
                ],
            }],
            "generationConfig": {"temperature": 0.0},
        }
        data = await self._post(f"models/{self.settings.GEMINI_CHAT_MODEL}:generateContent", payload)
        return _gemini_text(data).strip()


def _gemini_text(data: dict[str, Any]) -> str:
    try:
        parts = data["candidates"][0]["content"]["parts"]
        return "".join(part.get("text", "") for part in parts)
    except (KeyError, IndexError) as exc:
        raise ProviderError("The AI provider returned no content.") from exc


class OpenAIProvider:
    provider_name = "openai"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.api_key = settings.OPENAI_API_KEY
        self.base_url = settings.OPENAI_BASE_URL.rstrip("/")

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}

    async def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.api_key:
            raise ProviderError("OPENAI_API_KEY is not configured.")
        timeout = httpx.Timeout(self.settings.AI_REQUEST_TIMEOUT_SECONDS)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(f"{self.base_url}/{path}", headers=self._headers(), json=payload)
        except httpx.TimeoutException as exc:
            raise ProviderError("AI provider request timed out.", retryable=True) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("Could not reach the AI provider.", retryable=True) from exc
        if response.status_code >= 400:
            raise _classify_status(response.status_code)
        return response.json()

    async def generate_text(self, *, system: str, messages: list[dict[str, str]], temperature: float = 0.3,
                            max_tokens: int | None = None) -> AIResult:
        start = time.perf_counter()
        payload = {
            "model": self.settings.OPENAI_CHAT_MODEL,
            "messages": [{"role": "system", "content": system}, *messages],
            "temperature": temperature,
            "max_tokens": max_tokens or self.settings.AI_MAX_OUTPUT_TOKENS,
        }
        data = await self._post("chat/completions", payload)
        text = data["choices"][0]["message"]["content"]
        usage = data.get("usage") or {}
        return AIResult(
            data=text,
            provider=self.provider_name,
            model=self.settings.OPENAI_CHAT_MODEL,
            input_tokens=int(usage.get("prompt_tokens") or 0),
            output_tokens=int(usage.get("completion_tokens") or 0),
            latency_ms=int((time.perf_counter() - start) * 1000),
        )

    async def generate_structured(self, *, system: str, user: str, schema: type[T], temperature: float = 0.2,
                                  max_tokens: int | None = None) -> AIResult:
        start = time.perf_counter()
        payload = {
            "model": self.settings.OPENAI_STRUCTURED_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        f"{system}\n\nReturn only one JSON object that matches this JSON schema:\n"
                        f"{json.dumps(schema.model_json_schema(), separators=(',', ':'))}"
                    ),
                },
                {"role": "user", "content": user},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens or self.settings.AI_MAX_OUTPUT_TOKENS,
            "response_format": {"type": "json_object"},
        }
        data = await self._post("chat/completions", payload)
        text = data["choices"][0]["message"]["content"]
        try:
            parsed = schema.model_validate(_extract_json(text))
        except Exception as exc:
            raise ProviderError("The AI provider returned an invalid structured response.", retryable=False) from exc
        usage = data.get("usage") or {}
        return AIResult(
            data=parsed,
            provider=self.provider_name,
            model=self.settings.OPENAI_STRUCTURED_MODEL,
            input_tokens=int(usage.get("prompt_tokens") or 0),
            output_tokens=int(usage.get("completion_tokens") or 0),
            latency_ms=int((time.perf_counter() - start) * 1000),
        )

    async def stream_structured(self, *, system: str, user: str, schema: type[T], temperature: float = 0.2,
                                max_tokens: int | None = None) -> AsyncIterator[str]:
        if not self.api_key:
            raise ProviderError("OPENAI_API_KEY is not configured.")
        payload = {
            "model": self.settings.OPENAI_STRUCTURED_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        f"{system}\n\nReturn only one JSON object that matches this JSON schema:\n"
                        f"{json.dumps(schema.model_json_schema(), separators=(',', ':'))}"
                    ),
                },
                {"role": "user", "content": user},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens or self.settings.AI_MAX_OUTPUT_TOKENS,
            "response_format": {"type": "json_object"},
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        timeout = httpx.Timeout(self.settings.AI_REQUEST_TIMEOUT_SECONDS)
        emitted = False
        try:
            async with httpx.AsyncClient(timeout=timeout) as client, client.stream(
                "POST", f"{self.base_url}/chat/completions", headers=self._headers(), json=payload
            ) as response:
                    if response.status_code >= 400:
                        await response.aread()
                        raise _classify_status(response.status_code)
                    async for raw in _sse_data(response):
                        try:
                            data = json.loads(raw)
                        except json.JSONDecodeError as exc:
                            raise ProviderError("The AI provider returned an invalid stream event.") from exc
                        choices = data.get("choices") or []
                        if choices:
                            content = (choices[0].get("delta") or {}).get("content")
                            if isinstance(content, str) and content:
                                emitted = True
                                yield content
        except httpx.TimeoutException as exc:
            raise ProviderError("AI provider request timed out.", retryable=True) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("Could not reach the AI provider.", retryable=True) from exc
        if not emitted:
            raise ProviderError("The AI provider returned no streamed content.", retryable=True)

    async def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], ProviderUsage]:
        payload = {
            "model": self.settings.OPENAI_EMBEDDING_MODEL,
            "input": texts,
            "dimensions": self.settings.AI_EMBEDDING_DIMENSIONS,
        }
        data = await self._post("embeddings", payload)
        vectors = [list(map(float, item.get("embedding", []))) for item in sorted(data.get("data", []), key=lambda d: d.get("index", 0))]
        if len(vectors) != len(texts):
            raise ProviderError("The embedding provider returned an unexpected number of vectors.")
        usage = data.get("usage") or {}
        return vectors, ProviderUsage(input_tokens=int(usage.get("prompt_tokens") or 0))

    async def embed_query(self, text: str) -> tuple[list[float], ProviderUsage]:
        vectors, usage = await self.embed_texts([text])
        return vectors[0], usage

    async def vision_ocr(self, image_png: bytes, page_number: int) -> str:
        payload = {
            "model": self.settings.OPENAI_CHAT_MODEL,
            "messages": [{
                "role": "user",
                "content": [
                    {"type": "text", "text": f"Page {page_number}. Transcribe all readable text in this image. Return only the text."},
                    {"type": "image_url", "image_url": {"url": "data:image/png;base64," + base64.b64encode(image_png).decode("ascii")}},
                ],
            }],
            "temperature": 0.0,
        }
        data = await self._post("chat/completions", payload)
        return str(data["choices"][0]["message"]["content"]).strip()


def provider_configured(provider: str, settings: Settings) -> tuple[bool, str]:
    if provider == "gemini":
        return bool(settings.GEMINI_API_KEY), "GEMINI_API_KEY"
    if provider == "openai":
        return bool(settings.OPENAI_API_KEY), "OPENAI_API_KEY"
    return False, f"AI provider {provider!r}"


def build_provider(name: str, settings: Settings) -> GeminiProvider | OpenAIProvider | None:
    ok, _ = provider_configured(name, settings)
    if not ok:
        return None
    if name == "gemini":
        return GeminiProvider(settings)
    if name == "openai":
        return OpenAIProvider(settings)
    return None
