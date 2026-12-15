"""SQLite backup with retention, plus status for Settings › Backups. When it runs is Settings ›
Automatic work's (services/automatic.py, doc 22).

``VACUUM INTO`` writes a consistent copy of the live database without locking
writers for long. Files are named ``lorestudio-YYYYMMDD-HHMMSS-ffffff.db``.
"""

from __future__ import annotations

import logging
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import Engine

from ..config import settings

logger = logging.getLogger(__name__)

_NAME = re.compile(r"^lorestudio-(\d{8}-\d{6}-\d{6})\.db$")
#: Copies taken before an upgrade. Named apart from the rotating backups, which never prune them.
_BEFORE_UPGRADE = "before-upgrade-"
KEEP_BEFORE_UPGRADE = 3


def _is_sqlite(engine: Engine) -> bool:
    return engine.url.get_backend_name() == "sqlite" and engine.url.database not in (None, "", ":memory:")


def list_backups(backups_dir: Path | None = None) -> list[dict]:
    d = Path(backups_dir or settings.backups_path)
    if not d.is_dir():
        return []
    out = []
    for f in sorted(d.iterdir(), reverse=True):
        m = _NAME.match(f.name)
        if not m:
            continue
        out.append(
            {
                "filename": f.name,
                "created_at": datetime.strptime(m.group(1), "%Y%m%d-%H%M%S-%f").replace(tzinfo=UTC).isoformat(),
                "size_bytes": f.stat().st_size,
            }
        )
    return out


def create_backup(engine: Engine, backups_dir: Path | None = None, keep: int | None = None) -> Path | None:
    """Write one backup and prune old ones. Returns the path, or None for non-file databases."""
    if not _is_sqlite(engine):
        return None
    d = Path(backups_dir or settings.backups_path)
    d.mkdir(parents=True, exist_ok=True)
    target = d / f"lorestudio-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S-%f')}.db"
    with engine.connect() as conn:
        conn.execute(text("VACUUM INTO :path"), {"path": str(target)})
    keep = settings.db_backup_keep if keep is None else keep
    for old in [d / b["filename"] for b in list_backups(d)][keep:]:
        old.unlink(missing_ok=True)
    logger.info("db backup written: %s", target.name)
    _copy_elsewhere(target, keep)
    return target


def _copy_elsewhere(backup: Path, keep: int) -> None:
    """The backup again in BACKUPS_COPY_PATH, pruned the same way, so losing the data volume
    does not lose the backups with it. A copy that fails is logged, never the backup's failure."""
    if not settings.backups_copy_path:
        return
    second = Path(settings.backups_copy_path)
    try:
        second.mkdir(parents=True, exist_ok=True)
        shutil.copy2(backup, second / backup.name)
        for old in [second / b["filename"] for b in list_backups(second)][keep:]:
            old.unlink(missing_ok=True)
    except OSError:
        logger.warning("db backup not copied to %s", second, exc_info=True)


def backup_before_upgrade(engine: Engine, revision: str, backups_dir: Path | None = None) -> Path | None:
    """The database as it was, before an upgrade's migrations change it (docs/upgrading.md).
    The three newest are kept; the rotating backups' pruning never touches them."""
    if not _is_sqlite(engine):
        return None
    d = Path(backups_dir or settings.backups_path)
    d.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9_+.-]", "", revision)[:80]
    target = d / f"{_BEFORE_UPGRADE}{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}-{safe}.db"
    with engine.connect() as conn:
        conn.execute(text("VACUUM INTO :path"), {"path": str(target)})
    for old in sorted(d.glob(f"{_BEFORE_UPGRADE}*.db"), reverse=True)[KEEP_BEFORE_UPGRADE:]:
        old.unlink(missing_ok=True)
    logger.info("copy before upgrading written: %s", target.name)
    return target


def backup_status(backups_dir: Path | None = None) -> dict:
    backups = list_backups(backups_dir)
    return {
        "enabled": settings.db_backup_enabled,
        "path": str(Path(backups_dir or settings.backups_path)),
        "keep": settings.db_backup_keep,
        "count": len(backups),
        "latest": backups[0] if backups else None,
        "copy_path": settings.backups_copy_path or None,
        "copy_count": len(list_backups(Path(settings.backups_copy_path))) if settings.backups_copy_path else 0,
    }
