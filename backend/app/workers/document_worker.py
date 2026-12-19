from __future__ import annotations

import asyncio
import logging
import signal
import socket
import uuid
from typing import Any

from app.core.config import Settings, get_settings
from app.core.logging import configure_logging, get_logger
from app.services.ai.orchestrator import AIOrchestrator
from app.services.documents.processor import DocumentProcessor
from app.services.storage import SupabaseStorage

log = get_logger(__name__)


class DocumentWorker:
    def __init__(self, settings: Settings, store: Any, storage: Any, worker_id: str | None = None,
                 providers: dict[str, Any] | None = None) -> None:
        self.settings = settings
        self.store = store
        self.storage = storage
        self.providers = providers
        self.worker_id = worker_id or settings.WORKER_ID or f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"

    async def heartbeat(self) -> None:
        try:
            await self.store.upsert_worker_heartbeat(self.worker_id)
        except Exception:  # noqa: BLE001 - keep the long-running worker alive after an unexpected job error
            log.warning("worker_heartbeat_failed", extra={"event": "heartbeat_failed"})

    async def run_once(self) -> bool:
        await self.heartbeat()
        job = await self.store.claim_job(self.worker_id, self.settings.WORKER_LEASE_SECONDS)
        if not job:
            return False
        log.info("document_job_claimed", extra={"event": "job_claimed", "user_id": str(job.get("user_id"))})
        orchestrator = AIOrchestrator(
            self.settings, store=self.store, user_id=str(job["user_id"]), reference_id=str(job["id"]),
            providers=self.providers,
        )
        processor = DocumentProcessor(self.settings, self.store, self.storage, orchestrator)
        await processor.process(job)
        await self.heartbeat()
        return True

    async def run_forever(self, stop_event: asyncio.Event | None = None) -> None:
        stop = stop_event or asyncio.Event()
        log.info("worker_started", extra={"event": "worker_started"})
        while not stop.is_set():
            try:
                worked = await self.run_once()
                if not worked:
                    try:
                        await asyncio.wait_for(stop.wait(), timeout=self.settings.WORKER_POLL_INTERVAL_SECONDS)
                    except TimeoutError:
                        pass
            except Exception:
                log.exception("worker_loop_error", extra={"event": "worker_loop_error"})
                try:
                    await asyncio.wait_for(stop.wait(), timeout=self.settings.WORKER_POLL_INTERVAL_SECONDS)
                except TimeoutError:
                    pass
        log.info("worker_stopped", extra={"event": "worker_stopped"})


async def serve_forever(settings: Settings, store_factory, storage: Any, worker_id: str,
                       stop: asyncio.Event | None = None) -> None:  # pragma: no cover - integration loop
    """Production loop: one short database transaction per poll or job, committed before sleep."""
    stop_event = stop or asyncio.Event()
    log.info("worker_started", extra={"event": "worker_started"})
    while not stop_event.is_set():
        worked = False
        try:
            async with store_factory() as store:
                worker = DocumentWorker(settings, store, storage, worker_id)
                worked = await worker.run_once()
        except Exception:
            log.exception("worker_loop_error", extra={"event": "worker_loop_error"})
        if not worked:
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=settings.WORKER_POLL_INTERVAL_SECONDS)
            except TimeoutError:
                pass
    log.info("worker_stopped", extra={"event": "worker_stopped"})


async def _main() -> None:  # pragma: no cover - integration entrypoint
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)
    from contextlib import asynccontextmanager

    from app.core.db import create_engine, make_session_factory, privileged_session
    from app.repositories.store import PostgresStore

    engine = create_engine(settings)
    factory = make_session_factory(engine)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass

    @asynccontextmanager
    async def store_context():
        async with privileged_session(factory) as session:
            yield PostgresStore(session, session)

    worker_id = settings.WORKER_ID or f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"
    try:
        await serve_forever(settings, store_context, SupabaseStorage(settings), worker_id, stop)
    finally:
        await engine.dispose()


if __name__ == "__main__":  # pragma: no cover
    logging.getLogger(__name__)
    asyncio.run(_main())
