from __future__ import annotations

import json
import logging
import re
import sys
from datetime import UTC, datetime

SECRET_PATTERN = re.compile(
    r"(Bearer\s+[A-Za-z0-9._\-]+|eyJ[A-Za-z0-9._\-]+|[A-Za-z0-9_\-]{32,})",
)


def redact(value: object) -> str:
    text = str(value)
    # Only mask long opaque tokens and bearer headers, never ordinary paths or words.
    def _mask(match: re.Match[str]) -> str:
        token = match.group(0)
        if token.lower().startswith("bearer "):
            return "Bearer [REDACTED]"
        if len(token) >= 32 and any(c.isdigit() for c in token) and any(c.isalpha() for c in token):
            return "[REDACTED]"
        return token

    return SECRET_PATTERN.sub(_mask, text)


class RedactionFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact(record.msg)
        if record.args:
            record.args = tuple(redact(arg) if isinstance(arg, str) else arg for arg in record.args)  # type: ignore[assignment]
        return True


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact(record.getMessage()),
        }
        for key in ("request_id", "user_id", "method", "path", "status_code", "latency_ms", "event"):
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = value
        if record.exc_info:
            payload["exception"] = redact(self.formatException(record.exc_info))
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO", json_output: bool = True) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(RedactionFilter())
    if json_output:
        handler.setFormatter(JsonFormatter())
    else:
        handler.setFormatter(logging.Formatter("%(levelname)s %(name)s %(message)s"))
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level.upper())
    for noisy in ("httpx", "httpcore", "uvicorn.access"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)
