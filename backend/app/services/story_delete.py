"""Deleting a story, the one way every route does it (DELETE /stories/{id}, and a series
deleted with its books). Flushes, never commits: the caller owns the transaction."""

import logging

from sqlalchemy.orm import Session

from ..models.story import Story
from . import deleted_stories
from .series import service as series_service

logger = logging.getLogger(__name__)


def delete_story(db: Session, story: Story) -> None:
    """The story and every row it owns (ORM cascades), with a copy kept for 30 days
    (services/deleted_stories.py). Out of its series first, so elements only it had and an
    emptied series go too."""
    # A copy first, so the delete can be taken back for 30 days (Settings › Versions and
    # backups). A copy that cannot be written does not stop the delete the author asked for.
    try:
        deleted_stories.keep(db, story)
    except OSError:
        logger.warning("No copy kept of deleted story %s", story.id, exc_info=True)
    series_service.detach_story(db, story.id)
    db.delete(story)
    db.flush()
