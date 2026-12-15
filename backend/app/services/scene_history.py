"""A scene's history, read from what every save already writes to the change log.

Autosave records each save of the prose (action "content", before and after). Read in order,
those saves fall into sittings: a pause longer than `SITTING_GAP` starts the next one. A
version is the scene as it stood at the end of a sitting, plus the scene as it was before the
first save the log still holds. The log keeps its newest `change_log.RETENTION_ROWS_PER_STORY`
rows per story, so the history reaches back as far as they do.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..models.change import Change
from ..models.structure import StructureNode
from .word_count import count_words

#: A pause this long between two saves ends a sitting.
SITTING_GAP = timedelta(minutes=20)
#: The most versions listed, newest first.
MAX_VERSIONS = 100


@dataclass(frozen=True)
class Version:
    id: str  # "a<seq>": after that save; "b<seq>": before it (the earliest known text)
    at: datetime
    words: int
    current: bool
    label: str


def _text(side: dict | list | None) -> str | None:
    """The prose a change's before or after holds, when it holds prose."""
    content = side.get("content") if isinstance(side, dict) else None
    return content if isinstance(content, str) else None


def _saves(db: Session, node: StructureNode) -> list[tuple[Change, str]]:
    """Every save of the scene's prose, oldest first, with the text it left."""
    rows = (
        db.query(Change)
        .filter(Change.entity_type == "structure_node", Change.entity_id == node.id)
        .order_by(Change.seq.asc())
        .all()
    )
    return [(r, text) for r in rows if (text := _text(r.after)) is not None]


def versions(db: Session, node: StructureNode) -> list[Version]:
    saves = _saves(db, node)
    if not saves:
        return []
    out: list[Version] = []
    first = saves[0][0]
    before = _text(first.before)
    if before is not None:
        out.append(Version(f"b{first.seq}", first.created_at, count_words(before), False, "Before the first save here"))
    for i, (save, content) in enumerate(saves):
        nxt = saves[i + 1][0] if i + 1 < len(saves) else None
        if nxt is None or nxt.created_at - save.created_at > SITTING_GAP:
            out.append(Version(f"a{save.seq}", save.created_at, count_words(content), False, ""))
    newest = out[-1]
    if newest.id.startswith("a") and saves[-1][1] == (node.content or ""):
        out[-1] = Version(newest.id, newest.at, newest.words, True, "As it is now")
    return list(reversed(out))[:MAX_VERSIONS]


def content_of(db: Session, node: StructureNode, version_id: str) -> str | None:
    """The scene's prose at a version, or None when the version is not this scene's."""
    side, digits = version_id[:1], version_id[1:]
    if side not in ("a", "b") or not digits.isdigit():
        return None
    row = db.get(Change, int(digits))
    if row is None or row.entity_type != "structure_node" or row.entity_id != node.id:
        return None
    return _text(row.after if side == "a" else row.before)
