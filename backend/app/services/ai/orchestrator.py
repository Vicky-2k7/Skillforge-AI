from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from typing import Any, TypeVar

from pydantic import BaseModel

from app.core.config import Settings
from app.core.exceptions import (
    AIProviderError,
    AIQuotaExceededError,
    ConfigurationError,
)
from app.core.logging import get_logger
from app.services.ai.interfaces import AIProvider, AIResult, ProviderError
from app.services.ai.providers import build_provider, provider_configured

log = get_logger(__name__)
T = TypeVar("T", bound=BaseModel)

# Rough USD per 1M tokens for usage estimates only (not billing).
PRICES_PER_MILLION = {
    "gemini-2.5-flash": (0.30, 2.50),
    "gemini-2.0-flash": (0.10, 0.40),
    "gemini-embedding-001": (0.15, 0.0),
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4.1-mini": (0.40, 1.60),
    "text-embedding-3-small": (0.02, 0.0),
    "text-embedding-3-large": (0.13, 0.0),
}


def estimate_cost(model: str, input_tokens: int, output_tokens: int) -> float:
    base = model.split("/")[-1]
    price_in, price_out = PRICES_PER_MILLION.get(base, (0.0, 0.0))
    return round((input_tokens * price_in + output_tokens * price_out) / 1_000_000, 6)


class AIOrchestrator:
    """Single entry point for all AI calls: quota check, retry, fallback, validation, usage logging."""

    def __init__(
        self,
        settings: Settings,
        store: Any = None,
        user_id: str | None = None,
        providers: dict[str, AIProvider] | None = None,
        reference_id: str | None = None,
    ) -> None:
        self.settings = settings
        self.store = store
        self.user_id = user_id
        self.reference_id = reference_id
        if providers is not None:
            self.providers = providers
        else:
            self.providers = {}
            for name in {settings.AI_DEFAULT_PROVIDER, settings.AI_FALLBACK_PROVIDER, settings.AI_EMBEDDING_PROVIDER}:
                provider = build_provider(name, settings)
                if provider is not None:
                    self.providers[name] = provider

    def _provider(self, name: str) -> AIProvider:
        provider = self.providers.get(name)
        if provider is None:
            ok, var = provider_configured(name, self.settings)
            if not ok:
                raise ConfigurationError(f"{var} is not configured for the {name} provider.")
            raise ConfigurationError(f"AI provider {name!r} is not available.")
        return provider

    async def _check_quota(self) -> None:
        if not self.store or not self.user_id:
            return
        tokens, cost = await self.store.quota_today(self.user_id)
        if tokens >= self.settings.AI_DAILY_TOKEN_LIMIT_PER_USER:
            raise AIQuotaExceededError("Daily AI token limit reached. Try again tomorrow.")
        if float(cost) >= self.settings.AI_DAILY_COST_LIMIT_USD_PER_USER:
            raise AIQuotaExceededError("Daily AI cost limit reached. Try again tomorrow.")

    async def _record(self, *, feature: str, provider: str, model: str, operation: str,
                      input_tokens: int, output_tokens: int, latency_ms: int, status: str) -> None:
        if not self.store or not self.user_id:
            return
        try:
            await self.store.record_ai_usage(
                self.user_id,
                {
                    "feature": feature,
                    "provider": provider,
                    "model": model,
                    "operation": operation,
                    "input_tokens": max(0, int(input_tokens)),
                    "output_tokens": max(0, int(output_tokens)),
                    "estimated_cost_usd": estimate_cost(model, input_tokens, output_tokens),
                    "latency_ms": max(0, int(latency_ms)),
                    "status": status,
                    "reference_id": self.reference_id,
                },
            )
        except Exception:  # noqa: BLE001 - telemetry must never fail the learning request
            log.warning("ai_usage_log_failed", extra={"event": "ai_usage_log_failed", "user_id": self.user_id})

    def _provider_chain(self, primary: str | None) -> list[str]:
        names: list[str] = []
        first = primary or self.settings.AI_DEFAULT_PROVIDER
        for name in (first, self.settings.AI_FALLBACK_PROVIDER):
            if name and name in self.providers and name not in names:
                names.append(name)
        if not names:
            missing = []
            for name in (self.settings.AI_DEFAULT_PROVIDER, self.settings.AI_FALLBACK_PROVIDER):
                ok, var = provider_configured(name, self.settings)
                if not ok:
                    missing.append(var)
            missing_text = ", ".join(dict.fromkeys(missing)) or "an AI provider key"
            raise ConfigurationError(f"No AI provider is configured. Set {missing_text}.")
        return names

    async def _call_with_retry(self, chain: list[str], call):
        last_error: Exception | None = None
        for index, name in enumerate(chain):
            provider = self._provider(name)
            for attempt in range(2):
                try:
                    return await call(provider)
                except ProviderError as exc:
                    last_error = exc
                    if exc.retryable:
                        await asyncio.sleep(0.4 * (attempt + 1))
                        continue
                    break
            if index < len(chain) - 1:
                log.warning("ai_provider_fallback", extra={"event": "ai_provider_fallback"})
                continue
        if isinstance(last_error, ProviderError) and last_error.status_code == 429:
            raise AIProviderError("The AI provider is rate limited right now. Try again shortly.")
        raise AIProviderError("The AI provider could not complete the request. Check provider status and keys.")

    async def generate_text(self, *, feature: str, system: str, messages: list[dict[str, str]],
                            temperature: float = 0.3, max_tokens: int | None = None,
                            provider_override: str | None = None) -> AIResult:
        await self._check_quota()
        chain = self._provider_chain(provider_override)
        started = time.perf_counter()
        try:
            result = await self._call_with_retry(
                chain,
                lambda p: p.generate_text(system=system, messages=messages, temperature=temperature, max_tokens=max_tokens),
            )
        except ProviderError as exc:
            raise AIProviderError(str(exc)) from exc
        await self._record(feature=feature, provider=result.provider, model=result.model, operation="generate",
                           input_tokens=result.input_tokens, output_tokens=result.output_tokens,
                           latency_ms=int((time.perf_counter() - started) * 1000), status="success")
        return result

    async def generate_structured(self, *, feature: str, schema: type[T], system: str, user: str,
                                  temperature: float = 0.2, max_tokens: int | None = None,
                                  provider_override: str | None = None) -> AIResult:
        await self._check_quota()
        chain = self._provider_chain(provider_override)
        started = time.perf_counter()
        try:
            result = await self._call_with_retry(
                chain,
                lambda p: p.generate_structured(system=system, user=user, schema=schema,
                                                temperature=temperature, max_tokens=max_tokens),
            )
        except ProviderError as exc:
            raise AIProviderError(str(exc)) from exc
        await self._record(feature=feature, provider=result.provider, model=result.model, operation="structured",
                           input_tokens=result.input_tokens, output_tokens=result.output_tokens,
                           latency_ms=int((time.perf_counter() - started) * 1000), status="success")
        return result

    async def generate_structured_stream(self, *, feature: str, schema: type[T], system: str, user: str,
                                         temperature: float = 0.2, max_tokens: int | None = None,
                                         provider_override: str | None = None) -> AsyncIterator[str]:
        """Stream a structured response. Retry/fallback is only safe before text is emitted."""
        await self._check_quota()
        chain = self._provider_chain(provider_override)
        started = time.perf_counter()
        for provider_index, name in enumerate(chain):
            provider = self._provider(name)
            for attempt in range(2):
                emitted = False
                pieces: list[str] = []
                try:
                    async for piece in provider.stream_structured(
                        system=system, user=user, schema=schema, temperature=temperature, max_tokens=max_tokens
                    ):
                        if piece:
                            emitted = True
                            pieces.append(piece)
                            yield piece
                    text = "".join(pieces)
                    self.last_stream_result = {
                        "provider": getattr(provider, "provider_name", name),
                        "model": self._structured_model(name),
                    }
                    await self._record(
                        feature=feature, provider=getattr(provider, "provider_name", name),
                        model=self._structured_model(name), operation="structured",
                        input_tokens=max(1, len(user + system) // 4), output_tokens=max(1, len(text) // 4),
                        latency_ms=int((time.perf_counter() - started) * 1000), status="success",
                    )
                    return
                except ProviderError as exc:
                    await self._record(
                        feature=feature, provider=getattr(provider, "provider_name", name),
                        model=self._structured_model(name), operation="structured",
                        input_tokens=0, output_tokens=max(0, sum(map(len, pieces)) // 4),
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        status="rate_limited" if exc.rate_limited else "error",
                    )
                    if emitted:
                        raise AIProviderError("The tutor response stream stopped early. Try again to get a complete response.") from exc
                    if exc.retryable and attempt == 0:
                        await asyncio.sleep(0.4)
                        continue
                    if provider_index < len(chain) - 1:
                        log.warning("ai_provider_fallback", extra={"event": "ai_provider_fallback"})
                        break
                    if exc.status_code == 429:
                        raise AIProviderError("The AI provider is rate limited right now. Try again shortly.") from exc
                    raise AIProviderError("The AI provider could not complete the streamed request.") from exc
        raise AIProviderError("No configured AI provider could stream the tutor response.")

    def _structured_model(self, name: str) -> str:
        if name == "gemini":
            return self.settings.GEMINI_STRUCTURED_MODEL
        if name == "openai":
            return self.settings.OPENAI_STRUCTURED_MODEL
        return "unknown"

    async def vision_ocr(self, *, feature: str, image_png: bytes, page_number: int) -> str:
        chain = self._provider_chain(None)
        started = time.perf_counter()
        result_holder: dict[str, Any] = {}

        async def call(provider: AIProvider) -> str:
            text = await provider.vision_ocr(image_png, page_number)
            result_holder["provider"] = provider.provider_name
            return text

        try:
            text = await self._call_with_retry(chain, call)
        except ProviderError as exc:
            raise AIProviderError(str(exc)) from exc
        provider_name = result_holder.get("provider", chain[0])
        await self._record(feature=feature, provider=provider_name, model=f"{provider_name}-vision-ocr",
                           operation="generate", input_tokens=0, output_tokens=max(1, len(text) // 4),
                           latency_ms=int((time.perf_counter() - started) * 1000), status="success")
        return text

    async def embed_texts(self, *, feature: str, texts: list[str], provider_name: str | None = None) -> tuple[list[list[float]], str, str]:
        await self._check_quota()
        name = provider_name or self.settings.AI_EMBEDDING_PROVIDER
        provider = self._provider(name)
        pending = list(texts)
        vectors: list[list[float]] = []
        model = self._embedding_model(name)
        started = time.perf_counter()
        while pending:
            batch, pending = pending[:32], pending[32:]
            try:
                batch_vectors, usage = await provider.embed_texts(batch)
            except ProviderError as exc:
                await self._record(feature="embedding", provider=name, model=model, operation="embed",
                                   input_tokens=0, output_tokens=0, latency_ms=0,
                                   status="rate_limited" if exc.rate_limited else "error")
                if exc.rate_limited:
                    raise AIProviderError("The embedding provider is rate limited right now.") from exc
                raise AIProviderError("The embedding provider could not embed the text.") from exc
            for vector in batch_vectors:
                if len(vector) != self.settings.AI_EMBEDDING_DIMENSIONS:
                    raise AIProviderError(
                        f"Embedding dimension mismatch: expected {self.settings.AI_EMBEDDING_DIMENSIONS}, "
                        f"got {len(vector)}. The database column is vector({self.settings.AI_EMBEDDING_DIMENSIONS})."
                    )
                vectors.append(vector)
            await self._record(feature=feature, provider=getattr(provider, "provider_name", name), model=model,
                               operation="embed", input_tokens=usage.input_tokens, output_tokens=0,
                               latency_ms=int((time.perf_counter() - started) * 1000), status="success")
        return vectors, getattr(provider, "provider_name", name), model

    async def embed_query(self, *, feature: str, text: str, provider_name: str | None = None) -> list[float]:
        await self._check_quota()
        name = provider_name or self.settings.AI_EMBEDDING_PROVIDER
        provider = self._provider(name)
        model = self._embedding_model(name)
        started = time.perf_counter()
        try:
            vector, usage = await provider.embed_query(text)
        except ProviderError as exc:
            await self._record(feature="embedding", provider=name, model=model, operation="embed",
                               input_tokens=0, output_tokens=0, latency_ms=0,
                               status="rate_limited" if exc.rate_limited else "error")
            raise AIProviderError("The embedding provider is not available.") from exc
        if len(vector) != self.settings.AI_EMBEDDING_DIMENSIONS:
            raise AIProviderError(
                f"Embedding dimension mismatch: expected {self.settings.AI_EMBEDDING_DIMENSIONS}, got {len(vector)}."
            )
        await self._record(feature=feature, provider=getattr(provider, "provider_name", name), model=model,
                           operation="embed", input_tokens=usage.input_tokens, output_tokens=0,
                           latency_ms=int((time.perf_counter() - started) * 1000), status="success")
        return vector

    def _embedding_model(self, name: str) -> str:
        if name == "gemini":
            return self.settings.GEMINI_EMBEDDING_MODEL
        if name == "openai":
            return self.settings.OPENAI_EMBEDDING_MODEL
        return "unknown"
