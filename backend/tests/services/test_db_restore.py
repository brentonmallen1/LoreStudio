"""Restoring the whole database from a backup (services/db_restore.py)."""

import shutil
import sqlite3

import pytest
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from alembic import command
from app.models.user import User
from app.services.db_backup import create_backup
from app.services.db_migrate import _alembic_config, run_migrations
from app.services.db_restore import (
    BackupFromNewer,
    BackupRefused,
    restorable_backups,
    restore_backup,
)


def _usernames(engine) -> list[str]:
    with engine.connect() as conn:
        return sorted(conn.execute(text("SELECT username FROM users")).scalars())


def _add_user(engine, name: str) -> None:
    with Session(engine) as db:
        db.add(User(id=name, username=name, password_hash="x", display_name=name, settings={}))
        db.commit()


def _revision(path) -> str:
    con = sqlite3.connect(path)
    try:
        return con.execute("SELECT version_num FROM alembic_version").fetchone()[0]
    finally:
        con.close()


@pytest.fixture
def live(tmp_path):
    """A file database at the current schema, as a running LoreStudio has."""
    engine = create_engine(f"sqlite:///{tmp_path / 'lorestudio.db'}")
    run_migrations(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def backups(tmp_path):
    return tmp_path / "backups"


def test_restoring_an_older_backup_brings_back_its_rows_and_keeps_the_database_before(live, backups):
    # Given a backup holding "ada", then "bo" added after it
    _add_user(live, "ada")
    backup = create_backup(live, backups, keep=5)
    _add_user(live, "bo")

    # When that backup is restored
    before = restore_backup(live, backup.name, backups)

    # Then the database is the backup's, and the one it replaced is a restorable backup
    assert _usernames(live) == ["ada"]
    assert before is not None and before.name.startswith("before-restore-")
    kinds = {b["filename"]: b["kind"] for b in restorable_backups(backups)}
    assert kinds[before.name] == "before-restore"
    restore_backup(live, before.name, backups)
    assert _usernames(live) == ["ada", "bo"]


def test_a_backup_from_an_older_schema_is_migrated_to_the_current_one(live, backups, tmp_path):
    # Given a backup made by the previous version, one migration behind
    script = ScriptDirectory.from_config(_alembic_config(None))
    head = script.get_current_head()
    previous = script.get_revision(head).down_revision
    old = tmp_path / "old.db"
    old_engine = create_engine(f"sqlite:///{old}")
    with old_engine.connect() as conn:
        command.upgrade(_alembic_config(conn), previous)
        conn.commit()
    old_engine.dispose()
    backups.mkdir()
    shutil.copy(old, backups / "lorestudio-20260101-000000-000000.db")

    # When it is restored
    restore_backup(live, "lorestudio-20260101-000000-000000.db", backups)

    # Then the live database is on the current schema
    assert _revision(live.url.database) == head


def test_a_file_that_is_not_sqlite_is_refused_and_nothing_changes(live, backups):
    _add_user(live, "ada")
    backups.mkdir()
    (backups / "lorestudio-20260101-000000-000000.db").write_bytes(b"not a database at all, just text" * 200)

    with pytest.raises(BackupRefused):
        restore_backup(live, "lorestudio-20260101-000000-000000.db", backups)

    assert _usernames(live) == ["ada"]
    assert [b["kind"] for b in restorable_backups(backups)] == ["backup"]


def test_a_damaged_backup_is_refused(live, backups):
    # Given a real backup with pages past the header overwritten
    _add_user(live, "ada")
    backup = create_backup(live, backups, keep=5)
    data = bytearray(backup.read_bytes())
    data[4096:] = b"\xff" * (len(data) - 4096)
    backup.write_bytes(bytes(data))

    with pytest.raises(BackupRefused):
        restore_backup(live, backup.name, backups)

    assert _usernames(live) == ["ada"]


def test_a_sqlite_file_without_a_schema_version_is_refused(live, backups):
    backups.mkdir()
    con = sqlite3.connect(backups / "lorestudio-20260101-000000-000000.db")
    con.execute("CREATE TABLE t (x)")
    con.close()

    with pytest.raises(BackupRefused, match="no schema version"):
        restore_backup(live, "lorestudio-20260101-000000-000000.db", backups)


def test_a_backup_from_a_newer_version_is_refused(live, backups):
    backup = create_backup(live, backups, keep=5)
    con = sqlite3.connect(backup)
    con.execute("UPDATE alembic_version SET version_num = '9999_from_the_future'")
    con.commit()
    con.close()

    with pytest.raises(BackupFromNewer):
        restore_backup(live, backup.name, backups)

    assert not [b for b in restorable_backups(backups) if b["kind"] == "before-restore"]


@pytest.mark.parametrize("name", ["../lorestudio.db", "lorestudio-20260101-000000-000000.db", "notes.db"])
def test_a_name_not_in_the_folder_listing_finds_nothing(live, backups, name):
    create_backup(live, backups, keep=5)
    (backups / "notes.db").write_bytes(b"")

    assert restore_backup(live, name, backups) is None


def test_the_listing_holds_every_kind_newest_first(backups):
    backups.mkdir()
    for name in (
        "lorestudio-20260102-000000-000000.db",
        "before-restore-20260103-000000-000000.db",
        "before-upgrade-20260101-000000-0049_scene_takes.db",
        "something-else.db",
    ):
        (backups / name).write_bytes(b"")

    listed = restorable_backups(backups)

    assert [b["kind"] for b in listed] == ["before-restore", "backup", "before-upgrade"]


def test_no_folder_lists_nothing(tmp_path):
    assert restorable_backups(tmp_path / "missing") == []


def test_an_in_memory_database_cannot_be_restored():
    with pytest.raises(BackupRefused):
        restore_backup(create_engine("sqlite:///:memory:"), "lorestudio-20260101-000000-000000.db")
