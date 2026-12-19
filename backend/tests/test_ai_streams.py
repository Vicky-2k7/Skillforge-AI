from __future__ import annotations

import asyncio

import httpx
import pytest

from app.core.config import Settings
from app.services.ai.providers import GeminiProvider, OpenAIProvider
from app.services.ai.schemas import TutorTurnOutput
from app.services.tutor import TutorReplyStreamParser


def _settings() -> Settings:
    return Settings(
        _env_file=None,
        GEMINI_API_KEY="test-gemini-key",
        OPENAI_API_KEY="test-openai-key",
        AI_REQUEST_TIMEOUT_SECONDS=3,
        AI_MAX_OUTPUT_TOKENS=200,
    )


@pytest.mark.parametrize(
    ("provider_type", "body", "expected_path"),
    [
        (
            GeminiProvider,
            'data: {"candidates":[{"content":{"parts":[{"text":"{\\\"reply\\\":\\\"Hello\\\"}"}]}}]}\n\n',
            "/v1beta/models/",
        ),
        (
            OpenAIProvider,
            'data: {"choices":[{"delta":{"content":"{\\\"reply\\\":\\\"Hello\\\"}"}}]}\n\ndata: [DONE]\n\n',
            "/v1/chat/completions",
        ),
    ],
)
def test_provider_structured_stream_parses_sse_with_mock_transport(
    monkeypatch: pytest.MonkeyPatch, provider_type, body: str, expected_path: str
) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        assert expected_path in str(request.url)
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=body.encode())

    transport = httpx.MockTransport(handler)
    original_client = httpx.AsyncClient

    def client_factory(*args, **kwargs):
        return original_client(*args, transport=transport, **kwargs)

    monkeypatch.setattr("app.services.ai.providers.httpx.AsyncClient", client_factory)
    provider = provider_type(_settings())

    async def collect() -> str:
        return "".join([
            piece async for piece in provider.stream_structured(
                system="tutor system", user="student prompt", schema=TutorTurnOutput
            )
        ])

    output = asyncio.run(collect())
    assert output == '{"reply":"Hello"}'
    assert len(seen) == 1
    assert seen[0].headers.get("authorization") or seen[0].headers.get("x-goog-api-key")


def test_tutor_reply_stream_parser_decodes_split_unicode_surrogate_pairs() -> None:
    parser = TutorReplyStreamParser()

    assert parser.feed(r'{"reply":"\ud83d') == ""
    assert parser.feed(r'\ude80"}') == "🚀"
    assert "".join(parser.value) == "🚀"
