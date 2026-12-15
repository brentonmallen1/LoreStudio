"""A deleted story can be brought back for 30 days: a whole copy is kept when it is deleted,
listed in Settings › Versions and backups, and restored as it was, under its own id."""

import os
import time
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import settings
from app.models.character import Character
from app.models.story import Story
from app.models.structure import StructureNode
from app.models.user import User
from app.services import deleted_stories
from tests.fixtures.story_factory import build_full_story


@pytest.fixture(autouse=True)
def backups(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "backups_path", str(tmp_path))
    return tmp_path


def test_a_deleted_story_is_listed_and_comes_back_as_it_was(client: TestClient, db_session: Session, test_user):
    story = build_full_story(db_session, test_user)
    sid, title = story.id, story.title
    scenes = db_session.query(StructureNode).filter_by(story_id=sid).count()
    cast = sorted(c.name for c in story.characters)

    assert client.delete(f"/api/stories/{sid}").status_code == 204
    assert db_session.get(Story, sid) is None

    listed = client.get("/api/deleted-stories").json()
    assert [(d["story_id"], d["title"]) for d in listed] == [(sid, title)]
    assert listed[0]["deleted_at"]

    res = client.post(f"/api/deleted-stories/{sid}/restore")
    assert res.status_code == 200, res.text
    assert res.json()["story_id"] == sid

    db_session.expire_all()
    back = db_session.get(Story, sid)
    assert back is not None and back.title == title and back.user_id == test_user.id
    assert db_session.query(StructureNode).filter_by(story_id=sid).count() == scenes
    assert sorted(c.name for c in db_session.query(Character).filter_by(story_id=sid)) == cast
    assert client.get("/api/deleted-stories").json() == []


def test_another_account_neither_sees_nor_restores_it(client: TestClient, db_session: Session, test_user):
    other = User(id=str(uuid.uuid4()), username="other", password_hash="x", display_name="Other", settings={})
    db_session.add(other)
    theirs = Story(user_id=other.id, title="Theirs")
    db_session.add(theirs)
    db_session.commit()
    deleted_stories.keep(db_session, theirs)

    assert client.get("/api/deleted-stories").json() == []
    assert client.post(f"/api/deleted-stories/{theirs.id}/restore").status_code == 404


def test_copies_older_than_thirty_days_are_let_go(client: TestClient, db_session: Session, test_user, backups):
    old = Story(user_id=test_user.id, title="Long gone")
    db_session.add(old)
    db_session.commit()
    path = deleted_stories.keep(db_session, old)
    month_ago = time.time() - 31 * 24 * 3600
    os.utime(path, (month_ago, month_ago))

    recent = Story(user_id=test_user.id, title="Just now")
    db_session.add(recent)
    db_session.commit()
    client.delete(f"/api/stories/{recent.id}")

    assert [d["title"] for d in client.get("/api/deleted-stories").json()] == ["Just now"]
