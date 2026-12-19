"""Writing goals: words written per day, and what a target and a deadline ask of each day.

A day's words are the net change the author's own scene saves made to the prose (the
editor's PATCH), counted by ``count_words`` on the stored text before and after, so a stale
stored count never leaks in. Imports, restores, undo, renames and every other route that
rewrites prose write nothing here: they are not writing.

The day is the writer's own: the browser sends its local date as ``X-Local-Day``. A date more
than a day from the server's UTC date is not believed, and the UTC date stands in.
"""

import math
from datetime import UTC, date, datetime, timedelta

from fastapi import Header
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models.structure import StructureNode
from ..models.writing_day import WritingDay

#: How far back the history goes.
HISTORY_DAYS = 30

#: The rule the words-a-day figure is built on, said where it is shown.
PER_DAY_RULE = "The words left, spread evenly over the days to the deadline, today included."


def parse_day(raw: str | None, now: datetime | None = None) -> date:
    """The writer's local date, or the server's UTC date when it is missing or implausible."""
    utc = (now or datetime.now(UTC)).date()
    try:
        day = date.fromisoformat(raw or "")
    except ValueError:
        return utc
    return day if abs((day - utc).days) <= 1 else utc


def writing_day(x_local_day: str | None = Header(default=None)) -> date:
    """FastAPI dependency: the day a save counts toward."""
    return parse_day(x_local_day)


def record_words(db: Session, *, story_id: str, user_id: str, day: date, delta: int) -> None:
    """Add a save's net words to the day's row (made on the first save of the day)."""
    if delta == 0:
        return
    key = day.isoformat()
    row = db.query(WritingDay).filter_by(story_id=story_id, user_id=user_id, day=key).first()
    if row is None:
        db.add(WritingDay(story_id=story_id, user_id=user_id, day=key, words=delta))
    else:
        row.words = (row.words or 0) + delta


def history(db: Session, story_id: str, user_id: str, today: date, days: int = HISTORY_DAYS) -> list[dict]:
    """Every day of the last ``days``, oldest first, with its words (0 for a day with none)."""
    start = today - timedelta(days=days - 1)
    rows = (
        db.query(WritingDay.day, WritingDay.words)
        .filter(WritingDay.story_id == story_id, WritingDay.user_id == user_id)
        .filter(WritingDay.day >= start.isoformat(), WritingDay.day <= today.isoformat())
        .all()
    )
    by_day = dict(rows)
    return [
        {"day": (d := start + timedelta(days=i)).isoformat(), "words": by_day.get(d.isoformat(), 0)}
        for i in range(days)
    ]


def today_everywhere(db: Session, user_id: str, today: date) -> int:
    """The writer's words today across all their stories, for the daily goal."""
    total = (
        db.query(func.sum(WritingDay.words))
        .filter(WritingDay.user_id == user_id, WritingDay.day == today.isoformat())
        .scalar()
    )
    return int(total or 0)


def story_words(db: Session, story_id: str) -> int:
    """The story's words as the Overview counts them: the scenes, not their containers."""
    nodes = db.query(StructureNode.id, StructureNode.parent_id, StructureNode.word_count).filter(
        StructureNode.story_id == story_id
    )
    rows = nodes.all()
    parents = {r.parent_id for r in rows if r.parent_id}
    return sum(r.word_count or 0 for r in rows if r.id not in parents)


def pace(target: int | None, deadline: str | None, current: int, today: date) -> dict:
    """Where the story stands against its target, and what each day to the deadline asks.

    ``days_left`` counts today; ``per_day`` is None without a target and a deadline, once the
    target is met, or once the deadline has passed.
    """
    left = max(0, target - current) if target else None
    days_left = per_day = None
    if deadline:
        days_left = (date.fromisoformat(deadline) - today).days + 1
        if left and days_left > 0:
            per_day = math.ceil(left / days_left)
    return {"words_left": left, "days_left": days_left, "per_day": per_day, "per_day_rule": PER_DAY_RULE}
