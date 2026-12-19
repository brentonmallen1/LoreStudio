"""POST /api/system/backups/restore: an admin replaces the whole database with one backup."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.config import settings
from app.database import get_db
from app.main import app
from app.models.user import User
from app.services.db_backup import create_backup
from app.services.db_migrate import run_migrations


@pytest.fixture
def live(tmp_path):
    """A file database at the current schema with one admin and one writer."""
    engine = create_engine(f"sqlite:///{tmp_path / 'lorestudio.db'}")
    run_migrations(engine)
    with Session(engine) as db:
        db.add(User(id="admin", username="admin", password_hash="x", display_name="Admin", is_admin=True, settings={}))
        db.add(User(id="writer", username="writer", password_hash="x", display_name="W", is_admin=False, settings={}))
        db.commit()
    yield engine
    engine.dispose()


def _client(engine, user_id: str) -> TestClient:
    def session():
        with Session(engine) as db:
            yield db

    def user():
        with Session(engine) as db:
            return db.get(User, user_id)

    app.dependency_overrides[get_db] = session
    app.dependency_overrides[get_current_user] = user
    return TestClient(app)


@pytest.fixture(autouse=True)
def _clear_overrides():
    yield
    app.dependency_overrides.clear()


def _names(engine) -> set[str]:
    with Session(engine) as db:
        return {u.username for u in db.query(User)}


def test_an_admin_restores_a_backup_and_the_database_before_is_kept(live):
    # Given a backup, then a new account made after it
    backup = create_backup(live, keep=5)
    with Session(live) as db:
        db.add(User(id="later", username="later", password_hash="x", display_name="L", settings={}))
        db.commit()

    # When the admin restores it
    res = _client(live, "admin").post("/api/system/backups/restore", json={"filename": backup.name})

    # Then the account made later is gone and a before-restore copy is listed
    assert res.status_code == 204
    assert _names(live) == {"admin", "writer"}
    status = _client(live, "admin").get("/api/system/status").json()
    assert [b["kind"] for b in status["backups"]["restorable"]] == ["before-restore", "backup"]


def test_a_writer_who_is_not_admin_is_refused(live):
    backup = create_backup(live, keep=5)

    res = _client(live, "writer").post("/api/system/backups/restore", json={"filename": backup.name})

    assert res.status_code == 403


def test_a_name_not_in_the_listing_is_not_found(live):
    create_backup(live, keep=5)

    res = _client(live, "admin").post("/api/system/backups/restore", json={"filename": "../lorestudio.db"})

    assert res.status_code == 404


def test_a_file_that_is_not_a_database_is_refused(live):
    folder = Path(settings.backups_path)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "lorestudio-20260101-000000-000000.db").write_bytes(b"plain text" * 500)

    res = _client(live, "admin").post(
        "/api/system/backups/restore", json={"filename": "lorestudio-20260101-000000-000000.db"}
    )

    assert res.status_code == 400
    assert _names(live) == {"admin", "writer"}


def test_a_backup_from_a_newer_version_is_a_conflict(live):
    import sqlite3

    backup = create_backup(live, keep=5)
    con = sqlite3.connect(backup)
    con.execute("UPDATE alembic_version SET version_num = '9999_from_the_future'")
    con.commit()
    con.close()

    res = _client(live, "admin").post("/api/system/backups/restore", json={"filename": backup.name})

    assert res.status_code == 409
