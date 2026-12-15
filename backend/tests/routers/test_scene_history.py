"""A scene's history (every save is already in the change log): the scene as it stood at the
end of each sitting, its words, and a way to put one back, undoably."""

from datetime import datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.change import Change
from app.models.story import Story
from app.models.structure import StructureNode


def _scene(client: TestClient, db: Session, test_user) -> StructureNode:
    story = Story(user_id=test_user.id, title="History")
    db.add(story)
    db.commit()
    res = client.post(
        f"/api/stories/{story.id}/structure",
        json={"title": "The Light", "level": 0, "level_type": "scene", "content": "<p>First words.</p>"},
    )
    return db.get(StructureNode, res.json()["id"])


def _type(client: TestClient, node: StructureNode, html: str) -> None:
    res = client.patch(f"/api/structure/{node.id}", json={"content": html})
    assert res.status_code == 200, res.text


def _age(db: Session, node: StructureNode, hours: float) -> None:
    """Push every save so far back in time: what follows is a later sitting."""
    for change in db.query(Change).filter(Change.entity_id == node.id):
        change.created_at = change.created_at - timedelta(hours=hours)
    db.commit()


def test_each_sitting_is_a_version_newest_first(client: TestClient, db_session: Session, test_user):
    node = _scene(client, db_session, test_user)
    _type(client, node, "<p>First words. Then more.</p>")
    _type(client, node, "<p>First words. Then more, and more.</p>")
    _age(db_session, node, 3)
    _type(client, node, "<p>A new day, a new opening.</p>")

    versions = client.get(f"/api/structure/{node.id}/history").json()

    assert [v["words"] for v in versions] == [6, 6, 2]
    assert versions[0]["current"] is True
    assert all(not v["current"] for v in versions[1:])
    assert versions[-1]["label"] == "Before the first save here"
    at = [datetime.fromisoformat(v["at"]) for v in versions]
    assert at == sorted(at, reverse=True)


def test_a_version_reads_as_it_stood(client: TestClient, db_session: Session, test_user):
    node = _scene(client, db_session, test_user)
    _type(client, node, "<p>First words. Then more.</p>")
    _age(db_session, node, 3)
    _type(client, node, "<p>Rewritten.</p>")
    older = client.get(f"/api/structure/{node.id}/history").json()[1]

    res = client.get(f"/api/structure/{node.id}/history/{older['id']}")

    assert res.status_code == 200
    assert res.json()["content"] == "<p>First words. Then more.</p>"


def test_putting_a_version_back_is_one_undoable_step(client: TestClient, db_session: Session, test_user):
    node = _scene(client, db_session, test_user)
    _type(client, node, "<p>First words. Then more.</p>")
    _age(db_session, node, 3)
    _type(client, node, "<p>Rewritten badly.</p>")
    older = client.get(f"/api/structure/{node.id}/history").json()[1]

    res = client.post(f"/api/structure/{node.id}/history/{older['id']}/restore")

    assert res.status_code == 200, res.text
    assert res.headers.get("X-Change-Batch")
    db_session.expire_all()
    assert db_session.get(StructureNode, node.id).content == "<p>First words. Then more.</p>"
    undone = client.post(f"/api/stories/{node.story_id}/undo")
    assert undone.status_code == 200, undone.text
    db_session.expire_all()
    assert db_session.get(StructureNode, node.id).content == "<p>Rewritten badly.</p>"


def test_another_scenes_version_is_not_found_here(client: TestClient, db_session: Session, test_user):
    one = _scene(client, db_session, test_user)
    two = _scene(client, db_session, test_user)
    _type(client, one, "<p>Only in one.</p>")
    version = client.get(f"/api/structure/{one.id}/history").json()[0]

    assert client.get(f"/api/structure/{two.id}/history/{version['id']}").status_code == 404


def test_history_is_empty_for_a_scene_never_saved_since(client: TestClient, db_session: Session, test_user):
    node = _scene(client, db_session, test_user)
    assert client.get(f"/api/structure/{node.id}/history").json() == []
