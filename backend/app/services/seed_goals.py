"""Writing goals in "The Last Lighthouse": a word target and a deadline for the draft, targets on
its first scenes, and a fortnight of writing days, so the Overview and the status corner show
them on a new install. Quiet on purpose: some days have nothing, one day was spent cutting."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from ..models.story import Story
from ..models.structure import StructureNode
from ..models.writing_day import WritingDay

#: Days ago, and the net words written that day.
DAYS = ((13, 640), (12, 410), (10, 820), (7, 1_150), (6, -220), (4, 530), (2, 760), (1, 380))


def seed_lighthouse_goals(db: Session, story: Story, user_id: str, scenes: list[StructureNode]) -> None:
    today = datetime.now(UTC).date()
    story.word_target = 15_000
    story.deadline = (today + timedelta(days=45)).isoformat()
    for scene, target in zip(scenes, (1_200, 1_500, 1_000), strict=False):
        scene.target_words = target
    for ago, words in DAYS:
        day = (today - timedelta(days=ago)).isoformat()
        db.add(WritingDay(story_id=story.id, user_id=user_id, day=day, words=words))
    db.flush()
