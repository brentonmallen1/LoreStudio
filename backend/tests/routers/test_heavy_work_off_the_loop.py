"""Long local work (reading a document with pandoc, finding names with spaCy, drawing a PDF)
runs beside the server, not in it: the one server process keeps answering, autosaves
included, while it runs. Each test makes that work slow and asks for /health meanwhile."""

import asyncio
import time

import httpx
import pytest
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.main import app
from app.routers import export as export_router
from app.routers import import_router

SLOW = 1.0


@pytest.fixture
def overridden(db_session: Session, test_user):
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_current_user] = lambda: test_user
    yield
    app.dependency_overrides.clear()


async def _health_answers_first(slow_request) -> float:
    """Seconds from starting `slow_request` until /health answered, asked 0.3 s in."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # Timed from the start: work run in the server's own loop stalls this very wait.
        started = time.monotonic()
        slow = asyncio.create_task(slow_request(client))
        await asyncio.sleep(0.3)  # let the slow work begin
        health = await client.get("/health")
        took = time.monotonic() - started
        assert health.status_code == 200
        done = await slow
        assert done.status_code == 200, done.text
        return took


def _slowed(real):
    def slow(*args, **kwargs):
        time.sleep(SLOW)
        return real(*args, **kwargs)

    return slow


def test_reading_an_imported_document_leaves_the_server_answering(overridden, monkeypatch):
    monkeypatch.setattr(import_router, "parse_document", _slowed(import_router.parse_document))

    async def upload(client):
        return await client.post("/api/import/upload", files={"file": ("book.txt", b"A paragraph.", "text/plain")})

    assert asyncio.run(_health_answers_first(upload)) < SLOW / 2


def test_drawing_a_pdf_leaves_the_server_answering(overridden, client, monkeypatch):
    sid = client.post("/api/stories", json={"title": "Lamp"}).json()["id"]
    client.post(
        f"/api/stories/{sid}/structure",
        json={"title": "One", "level": 0, "level_type": "scene", "content": "<p>Words.</p>"},
    )

    class SlowHTML:
        def __init__(self, **_kwargs):
            pass

        def write_pdf(self):
            time.sleep(SLOW)
            return b"%PDF-1.7"

    monkeypatch.setattr(export_router.weasyprint, "HTML", SlowHTML)

    async def export(client):
        return await client.post(f"/api/stories/{sid}/export", json={"format": "pdf"})

    assert asyncio.run(_health_answers_first(export)) < SLOW / 2
