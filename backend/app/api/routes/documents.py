from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile

from app.api.deps import (
    get_current_user,
    get_storage,
    get_store,
    require_rate_limit,
    settings_dep,
)
from app.core.config import Settings
from app.core.exceptions import (
    ConflictError,
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
)
from app.core.security import AuthenticatedUser
from app.schemas.api import ProcessRequest
from app.services.documents.validation import (
    mime_for,
    sanitize_filename,
    sha256_hex,
    validate_document_bytes,
)
from app.services.storage import SupabaseStorage

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("", status_code=202)
async def upload_document(
    response: Response,
    subject_id: str = Form(...),
    title: str | None = Form(default=None),
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(get_current_user),
    store=Depends(get_store),
    storage: SupabaseStorage = Depends(get_storage),
    settings: Settings = Depends(settings_dep),
    _limit=Depends(require_rate_limit("upload", per_minute=10)),
):
    _ = response
    await store.get_subject(user.id, subject_id)
    filename = sanitize_filename(file.filename or "document.pdf")
    data = await file.read(settings.max_upload_bytes + 1)
    await file.close()
    if len(data) > settings.max_upload_bytes:
        raise PayloadTooLargeError(f"The file is larger than the {settings.MAX_UPLOAD_SIZE_MB} MB limit.")
    file_type = validate_document_bytes(
        filename, data, file.content_type, settings.max_upload_bytes, settings.allowed_extensions
    )
    data = data[: settings.max_upload_bytes]
    checksum = sha256_hex(data)
    document_key = uuid.uuid4()
    storage_path = f"{user.id}/{subject_id}/{document_key}/{filename}"
    await storage.upload(storage_path, data, mime_for(file_type))
    doc_title = (title or filename.rsplit(".", 1)[0] or filename).strip()[:255]
    try:
        document, job = await store.create_document_with_job(
            user.id,
            {
                "subject_id": subject_id,
                "title": doc_title,
                "original_filename": filename[:255],
                "file_type": file_type,
                "mime_type": mime_for(file_type),
                "file_size_bytes": len(data),
                "checksum_sha256": checksum,
                "storage_path": storage_path,
                "max_attempts": settings.WORKER_MAX_ATTEMPTS,
            },
            "ingest_document",
        )
    except Exception:
        # Clean up the orphaned storage object when the DB write fails.
        await storage.delete(storage_path)
        raise
    return {"document": document, "job": job}


@router.get("")
async def list_documents(
    subject_id: str | None = Query(default=None),
    processing_status: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
    store=Depends(get_store),
):
    if processing_status and processing_status not in ("pending", "processing", "completed", "failed"):
        raise ConflictError("Unknown processing status filter.", code="VALIDATION_ERROR", status_code=422)
    items = await store.list_documents(
        user.id, subject_id=subject_id, processing_status=processing_status, search=search
    )
    start = (page - 1) * page_size
    paged = items[start : start + page_size]
    return {"items": paged, "total": len(items), "page": page, "page_size": page_size}


@router.get("/{document_id}")
async def get_document(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                       store=Depends(get_store)):
    return await store.get_document_detail(user.id, document_id)


@router.get("/{document_id}/status")
async def document_status(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                          store=Depends(get_store)):
    return await store.get_document_status(user.id, document_id)


@router.get("/{document_id}/text")
async def document_text(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                        store=Depends(get_store)):
    """Return extracted, page-labelled text for secure previews of non-PDF documents."""
    document = await store.get_document(user.id, document_id)
    if document.get("processing_status") != "completed":
        raise ConflictError("This document is not ready yet. Wait for processing to complete.",
                            code="DOCUMENT_NOT_READY")
    items = await store.list_document_chunks(user.id, document_id)
    return {"items": items, "total": len(items)}


@router.post("/{document_id}/process", status_code=202)
async def reprocess_document(document_id: str, payload: ProcessRequest | None = None,
                             user: AuthenticatedUser = Depends(get_current_user),
                             store=Depends(get_store), settings: Settings = Depends(settings_dep)):
    job_type = (payload or ProcessRequest()).job_type
    job = await store.request_reprocess(user.id, document_id, job_type, settings.WORKER_MAX_ATTEMPTS)
    return {"job": job}


@router.get("/{document_id}/download-url")
async def download_url(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                       store=Depends(get_store), storage: SupabaseStorage = Depends(get_storage),
                       settings: Settings = Depends(settings_dep)):
    document = await store.get_document(user.id, document_id)
    signed_url = await storage.signed_url(document["storage_path"], settings.SIGNED_URL_TTL_SECONDS)
    return {"signed_url": signed_url, "expires_in_seconds": settings.SIGNED_URL_TTL_SECONDS}


@router.get("/{document_id}/file")
async def download_proxy(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                         store=Depends(get_store), storage: SupabaseStorage = Depends(get_storage)):
    """Stream the private file for PDF.js without exposing a permanent public URL."""
    document = await store.get_document(user.id, document_id)
    data = await storage.download(document["storage_path"])
    media_type = document.get("mime_type") or mime_for(document["file_type"])
    return Response(content=data, media_type=media_type, headers={
        "Content-Disposition": f'inline; filename="{sanitize_filename(document["original_filename"])}"',
        "Cache-Control": "private, no-store",
    })


@router.delete("/{document_id}", status_code=204)
async def delete_document(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                          store=Depends(get_store), storage: SupabaseStorage = Depends(get_storage)):
    path = await store.delete_document(user.id, document_id)
    if path:
        await storage.delete(path)
    return Response(status_code=204)


__all__ = ["UnsupportedMediaTypeError", "router"]
