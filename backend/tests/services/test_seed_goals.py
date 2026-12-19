"""The sample novel's writing goals (services/seed_goals.py)."""

from datetime import UTC, datetime

from app.services.seed_goals import DAYS, seed_lighthouse_goals
from app.services.writing_days import history
from tests.fixtures.story_factory import build_full_story


def test_the_sample_has_a_target_a_deadline_scene_targets_and_recent_days(db_session, test_user):
    # Given a story and its scenes
    story = build_full_story(db_session, test_user)
    scenes = [n for n in story.structure_nodes if n.level_type == "scene"]
    # When the goals are seeded
    seed_lighthouse_goals(db_session, story, test_user.id, scenes)
    db_session.commit()
    # Then the draft has a target and a deadline ahead, the first scene a target
    today = datetime.now(UTC).date()
    assert story.word_target == 15_000
    assert story.deadline > today.isoformat()
    assert scenes[0].target_words == 1_200
    # And the last thirty days show the seeded writing, a day of cutting among them
    days = history(db_session, story.id, test_user.id, today)
    written = [d["words"] for d in days if d["words"]]
    assert len(written) == len(DAYS)
    assert any(w < 0 for w in written)
