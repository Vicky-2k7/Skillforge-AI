from __future__ import annotations

from typing import Any


class AppError(Exception):
    """Typed domain error mapped to the API error envelope."""

    status_code = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, *, details: Any = None, code: str | None = None,
                 status_code: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code


class BadRequestError(AppError):
    status_code = 400
    code = "BAD_REQUEST"


class UnauthorizedError(AppError):
    status_code = 401
    code = "UNAUTHORIZED"


class ForbiddenError(AppError):
    status_code = 403
    code = "FORBIDDEN"


class NotFoundError(AppError):
    status_code = 404
    code = "RESOURCE_NOT_FOUND"


class ConflictError(AppError):
    status_code = 409
    code = "CONFLICT"


class DuplicateDocumentError(ConflictError):
    code = "DUPLICATE_DOCUMENT"


class AttemptAlreadySubmittedError(ConflictError):
    code = "QUIZ_ATTEMPT_ALREADY_SUBMITTED"


class PayloadTooLargeError(AppError):
    status_code = 413
    code = "FILE_TOO_LARGE"


class UnsupportedMediaTypeError(AppError):
    status_code = 415
    code = "UNSUPPORTED_MEDIA_TYPE"


class ValidationFailedError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"


class RateLimitedError(AppError):
    status_code = 429
    code = "RATE_LIMITED"


class AIQuotaExceededError(AppError):
    status_code = 429
    code = "AI_QUOTA_EXCEEDED"


class AIProviderError(AppError):
    status_code = 502
    code = "AI_PROVIDER_ERROR"


class ConfigurationError(AppError):
    status_code = 503
    code = "SERVICE_NOT_CONFIGURED"


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "SERVICE_UNAVAILABLE"
