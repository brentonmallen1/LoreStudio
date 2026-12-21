"""Writing goals over HTTP: the scene save counts the day's words, nothing else does, and the
story's target, deadline and history come back in one read."""

from datetime import UTC, datetime, timedelta

from app.models import StructureNode, WritingDay
from app.services import change_log
from tests.fixtures.story_factory import build_full_story

# The server believes a local day only within a day of its own UTC date, so "today" is today.
TODAY = datetime.now(UTC).date()
DAY = {"X-Local-Day": TODAY.isoformat()}


def _scene(db, story) -> StructureNode:
    """The story's scene, emptied, so a save's words are all new."""
    scene = next(n for n in story.structure_nodes if not n.children and n.level_type == "scene")
    scene.content, scene.word_count = "", 0
    db.commit()
    return scene


def _words(n: int) -> str:
    return "<p>" + " ".join(["word"] * n) + "</p>"


def _today(db, story) -> int:
    rows = db.query(WritingDay).filter_by(story_id=story.id, day=DAY["X-Local-Day"]).all()
    return sum(r.words for r in rows)


def test_a_scene_save_counts_its_net_words_for_the_writers_day(client, db_session, test_user):
    # Given a scene of 10 words, with a stored count that has gone stale
    story = build_full_story(db_session, test_user)
    scene = _scene(db_session, story)
    scene.content, scene.word_count = _words(10), 999
    db_session.commit()
    # When the editor saves 25 words, then cuts to 20
    for n in (25, 20):
        r = client.patch(f"/api/structure/{scene.id}", json={"content": _words(n), "word_count": n}, headers=DAY)
        assert r.status_code == 200, r.text
    # Then the day holds the 10 words written, counted from the text and not the stale count
    rows = db_session.query(WritingDay).filter_by(story_id=story.id, day=DAY["X-Local-Day"]).all()
    assert [r.words for r in rows] == [10]


def test_a_save_that_changes_no_prose_counts_nothing(client, db_session, test_user):
    # Given a scene
    story = build_full_story(db_session, test_user)
    scene = _scene(db_session, story)
    before = _today(db_session, story)
    # When its title and target change, and its prose is saved unchanged
    client.patch(f"/api/structure/{scene.id}", json={"title": "Renamed", "target_words": 1500}, headers=DAY)
    client.patch(f"/api/structure/{scene.id}", json={"content": scene.content}, headers=DAY)
    # Then nothing is counted
    assert _today(db_session, story) == before


def test_a_rewrite_and_its_undo_do_not_count_as_writing(client, db_session, test_user):
    # Given 40 words written in the editor
    story = build_full_story(db_session, test_user)
    scene = _scene(db_session, story)
    client.patch(f"/api/structure/{scene.id}", json={"content": _words(40)}, headers=DAY)
    assert _today(db_session, story) == 40
    # When a rewrite (a replace) cuts the scene to 5 words, and is undone
    change_log.rewrite_prose(
        db_session, scene, _words(5), label="Replace", batch_id="b1", actor_id=test_user.id, client_id=None
    )
    db_session.commit()
    r = client.post(f"/api/stories/{story.id}/changes/b1/undo")
    assert r.status_code == 200, r.text
    db_session.refresh(scene)
    # Then neither counted, and the next save counts only what the editor added
    assert _today(db_session, story) == 40
    client.patch(f"/api/structure/{scene.id}", json={"content": _words(45)}, headers=DAY)
    assert _today(db_session, story) == 45


def test_a_scene_target_is_kept_and_cleared(client, db_session, test_user):
    story = build_full_story(db_session, test_user)
    scene = _scene(db_session, story)
    r = client.patch(f"/api/structure/{scene.id}", json={"target_words": 1500})
    assert r.json()["target_words"] == 1500
    r = client.patch(f"/api/structure/{scene.id}", json={"target_words": None})
    assert r.json()["target_words"] is None


def test_the_story_keeps_a_target_and_a_real_deadline(client, db_session, test_user):
    story = build_full_story(db_session, test_user)
    r = client.patch(f"/api/stories/{story.id}", json={"word_target": 80000, "deadline": "2027-03-01"})
    assert (r.json()["word_target"], r.json()["deadline"]) == (80000, "2027-03-01")
    # A day that does not exist, and a target of nothing, are refused
    assert client.patch(f"/api/stories/{story.id}", json={"deadline": "2027-02-30"}).status_code == 422
    assert client.patch(f"/api/stories/{story.id}", json={"word_target": 0}).status_code == 422
    r = client.patch(f"/api/stories/{story.id}", json={"word_target": None, "deadline": None})
    assert (r.json()["word_target"], r.json()["deadline"]) == (None, None)


def test_the_writing_read_gives_today_the_history_and_the_pace(client, db_session, test_user):
    # Given a story with a target and deadline, and words written today
    story = build_full_story(db_session, test_user)
    scene = _scene(db_session, story)
    client.patch(
        f"/api/stories/{story.id}", json={"word_target": 100000, "deadline": (TODAY + timedelta(days=9)).isoformat()}
    )
    client.patch(f"/api/structure/{scene.id}", json={"content": _words(30)}, headers=DAY)
    # When the writing figures are read for that day
    r = client.get(f"/api/stories/{story.id}/writing", headers=DAY)
    assert r.status_code == 200, r.text
    out = r.json()
    # Then today, thirty days of history and the pace to the deadline come back
    assert (out["today"], out["today_words"], out["today_everywhere"]) == (DAY["X-Local-Day"], 30, 30)
    assert len(out["days"]) == 30 and out["days"][-1] == {"day": DAY["X-Local-Day"], "words": 30}
    assert out["days_left"] == 10
    assert out["per_day"] == -(-(100000 - out["current"]) // 10)
    assert "today included" in out["per_day_rule"]


def test_the_overview_measures_against_the_writers_own_target(client, db_session, test_user):
    story = build_full_story(db_session, test_user)
    client.patch(f"/api/stories/{story.id}", json={"intended_length": "novel", "word_target": 50000})
    target = client.get(f"/api/stories/{story.id}/overview").json()["word_count_target"]
    assert (target["max"], target["warning_level"]) == (50000, "normal")


def test_another_writers_story_is_not_found(client, db_session, test_user):
    from app.models import User

    other = User(username="other", password_hash="x", display_name="Other")
    db_session.add(other)
    db_session.commit()
    story = build_full_story(db_session, other)
    assert client.get(f"/api/stories/{story.id}/writing").status_code == 404
