"""Restore the whole database from one of its backups (Settings › Versions and backups).

A backup is chosen by name from the backups folder's own listing, never joined into a path. It
must open as SQLite, pass ``PRAGMA integrity_check`` and carry an Alembic revision this version
knows; one from a newer LoreStudio is refused. The live database is copied first, as a
``before-restore-…`` backup restorable the same way, then the backup is written over it online
with sqlite3's backup API, and an older schema is migrated to head.
"""

from __future__ import annotations

import logging
import re
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import Engine

from ..config import settings
from .db_backup import _BEFORE_UPGRADE, KEEP_BEFORE_UPGRADE, _is_sqlite

logger = logging.getLogger(__name__)

BEFORE_RESTORE = "before-restore-"
#: The kinds of copy in the backups folder that can be restored, and how each name reads.
_KINDS = (
    ("backup", re.compile(r"^lorestudio-(\d{8}-\d{6}-\d{6})\.db$"), "%Y%m%d-%H%M%S-%f"),
    ("before-restore", re.compile(rf"^{BEFORE_RESTORE}(\d{{8}}-\d{{6}}-\d{{6}})\.db$"), "%Y%m%d-%H%M%S-%f"),
    ("before-upgrade", re.compile(rf"^{_BEFORE_UPGRADE}(\d{{8}}-\d{{6}})-[A-Za-z0-9_+.-]*\.db$"), "%Y%m%d-%H%M%S"),
)


class BackupRefused(ValueError):
    """The chosen file is not a backup this version can restore. Nothing was changed."""


class BackupFromNewer(BackupRefused):
    """The backup was made by a newer LoreStudio than this one."""


def _folder(backups_dir: Path | None) -> Path:
    return Path(backups_dir or settings.backups_path)


def restorable_backups(backups_dir: Path | None = None) -> list[dict]:
    """Every copy in the backups folder that can be restored, newest first."""
    d = _folder(backups_dir)
    if not d.is_dir():
        return []
    out = []
    for f in d.glob("*.db"):
        for kind, pattern, fmt in _KINDS:
            m = pattern.match(f.name)
            if m:
                made = datetime.strptime(m.group(1), fmt).replace(tzinfo=UTC)
                out.append(
                    {"filename": f.name, "kind": kind, "created_at": made.isoformat(), "size_bytes": f.stat().st_size}
                )
                break
    return sorted(out, key=lambda b: b["created_at"], reverse=True)


def _chosen(name: str, backups_dir: Path | None) -> Path | None:
    """The backup asked for by name, found in the folder's own listing: the path is the
    folder's, never built from what the request said."""
    listed = {b["filename"] for b in restorable_backups(backups_dir)}
    if name not in listed:
        return None
    return next((p for p in _folder(backups_dir).glob("*.db") if p.name == name), None)


def _revision_of(path: Path) -> str:
    """The backup's Alembic revision, once it has opened as a sound SQLite database."""
    try:
        con = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    except sqlite3.Error as e:
        raise BackupRefused("That backup could not be opened.") from e
    try:
        check = con.execute("PRAGMA integrity_check").fetchall()
        if [r[0] for r in check] != ["ok"]:
            raise BackupRefused("That backup is damaged: SQLite's integrity check found problems.")
        has_table = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='alembic_version'").fetchone()
        revisions = [r[0] for r in con.execute("SELECT version_num FROM alembic_version")] if has_table else []
    except sqlite3.DatabaseError as e:
        raise BackupRefused("That file is not a LoreStudio database.") from e
    finally:
        con.close()
    if len(revisions) != 1:
        raise BackupRefused("That file is not a LoreStudio database: it has no schema version.")
    return revisions[0]


def _schema() -> tuple[set[str], set[str]]:
    from alembic.script import ScriptDirectory

    from .db_migrate import _alembic_config

    script = ScriptDirectory.from_config(_alembic_config(None))
    return {r.revision for r in script.walk_revisions()}, set(script.get_heads())


def _before_restore(engine: Engine, d: Path) -> Path:
    """The live database as it is, kept as a backup the same restore can bring back. The
    three newest are kept; the rotating backups' pruning never touches them."""
    d.mkdir(parents=True, exist_ok=True)
    target = d / f"{BEFORE_RESTORE}{datetime.now(UTC).strftime('%Y%m%d-%H%M%S-%f')}.db"
    with engine.connect() as conn:
        conn.execute(text("VACUUM INTO :path"), {"path": str(target)})
    for old in sorted(d.glob(f"{BEFORE_RESTORE}*.db"), reverse=True)[KEEP_BEFORE_UPGRADE:]:
        old.unlink(missing_ok=True)
    return target


def restore_backup(engine: Engine, name: str, backups_dir: Path | None = None) -> Path | None:
    """Replace the live database with the backup called ``name``. Returns the copy taken
    before, or None when ``name`` is not in the folder's listing. Raises BackupRefused (and
    changes nothing) for a file that is not a sound LoreStudio database of this schema or older."""
    if not _is_sqlite(engine):
        raise BackupRefused("Restoring needs a file-based SQLite database.")
    source = _chosen(name, backups_dir)
    if source is None:
        return None
    revision = _revision_of(source)
    known, heads = _schema()
    if revision not in known:
        raise BackupFromNewer(
            f"That backup was made by a newer LoreStudio (schema {revision}). Install that version or newer to "
            "restore it. Nothing was changed."
        )
    before = _before_restore(engine, _folder(backups_dir))
    # Pooled connections would keep reading the old pages (WAL keeps a snapshot per reader):
    # let them go before the copy, and again after, so every later request opens afresh.
    engine.dispose()
    src = sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True)
    dst = sqlite3.connect(str(engine.url.database), timeout=30)
    try:
        src.backup(dst)
    finally:
        src.close()
        dst.close()
    engine.dispose()
    if revision not in heads:
        from .db_migrate import run_migrations

        run_migrations(engine)
    logger.warning("database restored from %s (the database before is %s)", source.name, before.name)
    return before
