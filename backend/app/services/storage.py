from __future__ import annotations

import logging
from typing import Any, Protocol

import httpx

from app.core.config import Settings
from app.core.exceptions import ConfigurationError, ServiceUnavailableError

log = logging.getLogger(__name__)


class StorageService(Protocol):
    async def upload(self, path: str, data: bytes, content_type: str) -> None: ...
    async def download(self, path: str) -> bytes: ...
    async def delete(self, path: str) -> None: ...
    async def signed_url(self, path: str, ttl_seconds: int) -> str: ...
    async def bucket_status(self) -> tuple[bool, str]: ...


class SupabaseStorage:
    """Private Supabase Storage access through the Storage REST API with the service-role key."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.base = settings.SUPABASE_URL.rstrip("/")
        self.bucket = settings.SUPABASE_STORAGE_BUCKET
        self.timeout = httpx.Timeout(60.0)

    def _require(self) -> None:
        if not self.base or not self.settings.SUPABASE_SERVICE_ROLE_KEY:
            raise ConfigurationError(
                "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for document storage."
            )

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self.settings.SUPABASE_SERVICE_ROLE_KEY}",
            "apikey": self.settings.SUPABASE_SERVICE_ROLE_KEY,
        }
        if extra:
            headers.update(extra)
        return headers

    def _object_url(self, path: str) -> str:
        return f"{self.base}/storage/v1/object/{self.bucket}/{path}"

    async def upload(self, path: str, data: bytes, content_type: str) -> None:
        self._require()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(
                    self._object_url(path),
                    headers=self._headers({"Content-Type": content_type, "x-upsert": "false"}),
                    content=data,
                )
        except httpx.HTTPError as exc:
            raise ServiceUnavailableError("Could not reach the storage service.") from exc
        if response.status_code not in (200, 201):
            log.error("storage_upload_failed status=%s", response.status_code)
            raise ServiceUnavailableError("The file could not be saved to private storage.")

    async def download(self, path: str) -> bytes:
        self._require()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(self._object_url(path), headers=self._headers())
        except httpx.HTTPError as exc:
            raise ServiceUnavailableError("Could not reach the storage service.") from exc
        if response.status_code != 200:
            raise ServiceUnavailableError("The stored file could not be read.")
        return response.content

    async def delete(self, path: str) -> None:
        self._require()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.delete(self._object_url(path), headers=self._headers())
        except httpx.HTTPError:
            log.warning("storage_delete_unreachable")
            return
        if response.status_code not in (200, 204, 404):
            log.warning("storage_delete_failed status=%s", response.status_code)

    async def signed_url(self, path: str, ttl_seconds: int) -> str:
        self._require()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(
                    f"{self.base}/storage/v1/object/sign/{self.bucket}/{path}",
                    headers=self._headers({"Content-Type": "application/json"}),
                    json={"expiresIn": ttl_seconds},
                )
        except httpx.HTTPError as exc:
            raise ServiceUnavailableError("Could not reach the storage service.") from exc
        if response.status_code != 200:
            raise ServiceUnavailableError("A secure document link could not be created.")
        payload: dict[str, Any] = response.json()
        signed = payload.get("signedURL") or payload.get("signedUrl") or ""
        if not signed:
            raise ServiceUnavailableError("The storage service returned no signed link.")
        if signed.startswith("http"):
            return signed
        if signed.startswith("/object/"):
            return f"{self.base}/storage/v1{signed}"
        return f"{self.base}/storage/v1/{signed.lstrip('/')}"

    async def bucket_status(self) -> tuple[bool, str]:
        if not self.base or not self.settings.SUPABASE_SERVICE_ROLE_KEY:
            return False, "SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured."
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(10.0)) as client:
                response = await client.post(
                    f"{self.base}/storage/v1/object/list/{self.bucket}",
                    headers=self._headers({"Content-Type": "application/json"}),
                    json={"prefix": "", "limit": 1, "offset": 0},
                )
        except httpx.HTTPError:
            return False, "Storage endpoint is unreachable."
        if response.status_code == 200:
            return True, f"Private bucket {self.bucket!r} is reachable."
        if response.status_code == 404:
            return False, f"Private bucket {self.bucket!r} does not exist."
        return False, f"Storage check failed with HTTP {response.status_code}."
