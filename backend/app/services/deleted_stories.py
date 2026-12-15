"""Deleted stories, kept for a while (`KEEP_DAYS`) so a delete can be taken back.

A delete writes the whole story, in the .lorestudio.zip format an import reads, to
`{backups}/deleted-stories/{story_id}.lorestudio.zip`; Settings › Versions and backups lists
an account's copies and brings one back under its own id, so its images (left on disk by the
delete) are found again. A copy older than `KEEP_DAYS` goes the next time a story is deleted.
A book of a series comes back on its own, outside the series.
"""

from __future__ import annotations

import io
import json
import logging
import time
import zipfile
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.orm import Session

from ..config import settings
from ..models.activity_log import ActivityLog
from ..models.story import Story
from ..models.user import User
from .snapshot_import import claim_imported_state
from .snapshot_service import FORMAT_VERSION, _insert_story_content, serialize_story

logger = logging.getLogger(__name__)

KEEP_DAYS = 30
SUFFIX = ".lorestudio.zip"


def folder() -> Path:
    path = Path(settings.backups_path) / "deleted-stories"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _path(story_id: str) -> Path:
    """Where a story's copy is written (the id is the story's own, from the database)."""
    return folder() / f"{story_id}{SUFFIX}"


def _kept(story_id: str) -> Path | None:
    """The copy of a story asked for by id, found in the folder's own listing: the path is
    the folder's, never built from what the request said."""
    wanted = f"{story_id}{SUFFIX}"
    return next((p for p in folder().glob(f"*{SUFFIX}") if p.name == wanted), None)


def keep(db: Session, story: Story) -> Path:
    """Write the story's copy before it is deleted, and let go of copies past their time."""
    state = serialize_story(story.id, db)
    manifest = {
        "format_version": FORMAT_VERSION,
        "deleted_at": datetime.now(UTC).isoformat(),
        "story_id": story.id,
        "user_id": story.user_id,
        "story_title": story.title or "Untitled",
        "word_count": sum((n.get("word_count") or 0) for n in state.get("structure_nodes", [])),
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", json.dumps(manifest))
        zf.writestr("story.json", json.dumps(state, default=str))
    path = _path(story.id)
    path.write_bytes(buf.getvalue())
    prune()
    return path


def prune(now: float | None = None) -> None:
    cutoff = (now or time.time()) - KEEP_DAYS * 24 * 3600
    for path in folder().glob(f"*{SUFFIX}"):
        if path.stat().st_mtime < cutoff:
            path.unlink(missing_ok=True)


def _read(path: Path) -> tuple[dict, dict] | None:
    try:
        with zipfile.ZipFile(path) as zf:
            return json.loads(zf.read("manifest.json")), json.loads(zf.read("story.json"))
    except (OSError, zipfile.BadZipFile, KeyError, json.JSONDecodeError):
        logger.warning("Unreadable deleted-story copy %s", path)
        return None


def listed(user: User) -> list[dict]:
    """The account's deleted stories, newest first."""
    out = []
    for path in folder().glob(f"*{SUFFIX}"):
        try:
            with zipfile.ZipFile(path) as zf:
                manifest = json.loads(zf.read("manifest.json"))
        except (OSError, zipfile.BadZipFile, KeyError, json.JSONDecodeError):
            continue
        if manifest.get("user_id") != user.id:
            continue
        kept_until = datetime.fromtimestamp(path.stat().st_mtime + KEEP_DAYS * 24 * 3600, UTC)
        out.append(
            {
                "story_id": manifest["story_id"],
                "title": manifest.get("story_title") or "Untitled",
                "deleted_at": manifest.get("deleted_at"),
                "word_count": manifest.get("word_count", 0),
                "kept_until": kept_until.isoformat(),
            }
        )
    return sorted(out, key=lambda d: d["deleted_at"] or "", reverse=True)


class NotKept(LookupError):
    """No copy of that story for this account."""


class StillThere(ValueError):
    """A story with that id exists: there is nothing to bring back."""


def restore(db: Session, story_id: str, user: User) -> Story:
    """Bring the story back as it was when deleted, under its own id; its copy is let go.
    Flushes, never commits: the caller owns the transaction."""
    path = _kept(story_id)
    read = _read(path) if path is not None else None
    if path is None or read is None or read[0].get("user_id") != user.id:
        raise NotKept(story_id)
    if db.get(Story, story_id) is not None:
        raise StillThere(story_id)
    manifest, state = read
    state = claim_imported_state(state, story_id, user.id)
    story = Story(id=story_id, user_id=user.id, title=manifest.get("story_title") or "Untitled")
    db.add(story)
    db.flush()
    # The Chronicle kept the story's activity when it was deleted (story_id set to NULL):
    # those rows are linked back, and only the ones it no longer has are written again.
    logs = state.get("activity_logs", [])
    kept = {row.id: row for row in db.query(ActivityLog).filter(ActivityLog.id.in_([log["id"] for log in logs]))}
    for row in kept.values():
        row.story_id = story_id
    state["activity_logs"] = [log for log in logs if log["id"] not in kept]
    _insert_story_content(state, db)
    db.flush()
    path.unlink(missing_ok=True)
    return story
