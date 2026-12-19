"""A writing day: the words one writer added to one story on one day (services/writing_days.py)."""

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base

if TYPE_CHECKING:
    from .story import Story


class WritingDay(Base):
    """
    Net words from the author's own scene saves on a day, in the writer's own calendar
    (``X-Local-Day``). Imports, restores and undo never write here: only the editor's save
    does. History, not content, so a snapshot neither holds nor rewinds it.
    """

    __tablename__ = "writing_days"
    __table_args__ = (UniqueConstraint("story_id", "user_id", "day", name="uq_writing_day"),)

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    story_id: Mapped[str] = mapped_column(
        String, ForeignKey("stories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[str] = mapped_column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    #: YYYY-MM-DD, the writer's local date when the words were saved.
    day: Mapped[str] = mapped_column(String, nullable=False)
    #: Net words: a day spent cutting can be below zero.
    words: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    story: Mapped["Story"] = relationship("Story", back_populates="writing_days")
