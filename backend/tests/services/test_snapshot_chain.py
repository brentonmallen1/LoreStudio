"""Automatic versions are kept as differences from the manual version before them: deleting
that manual version must not take them with it."""

from pathlib import Path

from app.config import settings
from app.models import Character
from app.models.snapshot import StorySnapshot
from app.services import snapshot_service as svc
from tests.fixtures.story_factory import build_full_story


def test_deleting_a_manual_version_keeps_the_automatic_ones_built_on_it(db_session, test_user, tmp_path, monkeypatch):
    monkeypatch.setattr(svc.app_settings, "snapshots_path", str(tmp_path))
    story = build_full_story(db_session, test_user)
    manual = svc.create_snapshot(story.id, db_session, trigger="manual", name="Draft one", force=True)
    db_session.commit()
    db_session.add(Character(story_id=story.id, name="Late Arrival"))
    story.title = "Second draft"
    db_session.commit()
    auto = svc.create_snapshot(story.id, db_session, trigger="auto", force=True)
    db_session.commit()
    assert auto.snapshot_type == "delta" and auto.base_snapshot_id == manual.id
    expected = svc.resolve_snapshot_data(auto, db_session)

    svc.delete_snapshot(manual, db_session)
    db_session.commit()
    db_session.expire_all()

    kept = db_session.get(StorySnapshot, auto.id)
    assert db_session.get(StorySnapshot, manual.id) is None
    assert kept.snapshot_type == "full" and kept.base_snapshot_id is None
    assert svc.resolve_snapshot_data(kept, db_session) == expected
    restored = svc.restore_snapshot(kept, db_session, create_safety_backup=False)
    db_session.commit()
    assert restored.title == "Second draft"
    assert any(c.name == "Late Arrival" for c in restored.characters)


def test_the_delete_route_keeps_them_too(client, db_session, test_user, tmp_path, monkeypatch):
    monkeypatch.setattr(svc.app_settings, "snapshots_path", str(tmp_path))
    story = build_full_story(db_session, test_user)
    manual = client.post(f"/api/stories/{story.id}/snapshots", json={"name": "Draft one"}).json()
    story.title = "Second draft"
    db_session.commit()
    auto = svc.create_snapshot(story.id, db_session, trigger="auto", force=True)
    db_session.commit()

    assert client.delete(f"/api/stories/{story.id}/snapshots/{manual['id']}").status_code == 204

    r = client.post(f"/api/stories/{story.id}/snapshots/{auto.id}/restore", json={"create_safety_backup": False})
    assert r.status_code == 200, r.text


def test_a_snapshot_lands_in_the_tests_own_folder(db_session, test_user, tmp_path):
    """No folder named here: conftest keeps every test out of the developer's data/snapshots."""
    assert Path(settings.snapshots_path).is_relative_to(tmp_path)
    story = build_full_story(db_session, test_user)
    snapshot = svc.create_snapshot(story.id, db_session, trigger="manual", name="Draft one", force=True)

    assert [p.name for p in tmp_path.rglob("*.zip")] == [f"{snapshot.id}.lorestudio.zip"]
