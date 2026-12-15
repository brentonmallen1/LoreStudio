"""A .lorestudio.zip is a file from outside: it can say anything, and only the story it is
imported into may change, and only files under the uploads folder may be read or removed."""

import io
import json
import uuid
import zipfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.character import Character
from app.models.media import StoryAsset
from app.models.story import Story
from app.models.user import User
from app.services import media_files
from app.services.snapshot_service import FORMAT_VERSION


@pytest.fixture
def uploads(tmp_path, monkeypatch):
    folder = tmp_path / "uploads"
    folder.mkdir()
    monkeypatch.setattr(media_files, "UPLOADS_DIR", folder)
    return folder


@pytest.fixture
def secret(tmp_path):
    """A file beside the uploads folder, which no story owns."""
    path = tmp_path / "secret.txt"
    path.write_text("not yours")
    return path


@pytest.fixture
def story(db_session: Session, test_user) -> Story:
    s = Story(title="Mine", user_id=test_user.id)
    db_session.add(s)
    db_session.commit()
    return s


@pytest.fixture
def someone_elses(db_session: Session) -> Story:
    other = User(id=str(uuid.uuid4()), username="other", password_hash="x", display_name="Other", settings={})
    db_session.add(other)
    s = Story(title="Theirs", user_id=other.id)
    db_session.add(s)
    db_session.commit()
    return s


def _zip(state: dict) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", json.dumps({"format_version": FORMAT_VERSION}))
        zf.writestr("story.json", json.dumps(state))
    return buf.getvalue()


def _asset(story_id: str, user_id: str, stored_path: str) -> dict:
    return {
        "id": str(uuid.uuid4()),
        "story_id": story_id,
        "user_id": user_id,
        "original_filename": "map.txt",
        "stored_path": stored_path,
        "mime_type": "text/plain",
    }


@pytest.mark.parametrize("stored_path", ["../secret.txt", "{tmp}/secret.txt"])
def test_an_imported_file_path_cannot_reach_outside_uploads(
    client: TestClient, db_session: Session, story, test_user, uploads, secret, auth_token, stored_path
):
    stored_path = stored_path.format(tmp=secret.parent)
    asset = _asset(story.id, test_user.id, stored_path)
    state = {"story": {"id": story.id, "title": "Mine"}, "media_assets": [asset]}

    res = client.post(
        f"/api/stories/{story.id}/snapshots/import",
        params={"create_safety_backup": False},
        files={"file": ("x.lorestudio.zip", _zip(state), "application/zip")},
    )
    assert res.status_code == 200, res.text

    served = client.get(f"/api/media/{asset['id']}/file", params={"token": auth_token})
    assert served.status_code == 404
    assert "not yours" not in served.text

    client.delete(f"/api/media/{asset['id']}")
    assert secret.read_text() == "not yours"


def test_a_row_already_pointing_outside_uploads_is_not_served_or_deleted(
    client: TestClient, db_session: Session, story, test_user, uploads, secret, auth_token
):
    # A database written before the import check, or edited by hand.
    asset = StoryAsset(**_asset(story.id, test_user.id, "../secret.txt"))
    db_session.add(asset)
    db_session.commit()

    assert client.get(f"/api/media/{asset.id}/file", params={"token": auth_token}).status_code == 404
    assert media_files.read_bytes(asset) == b""
    client.delete(f"/api/media/{asset.id}")
    assert secret.read_text() == "not yours"


@pytest.mark.parametrize("route", ["into", "new"])
def test_imported_rows_land_only_in_the_story_imported_into(
    client: TestClient, db_session: Session, story, someone_elses, route
):
    planted = {"id": str(uuid.uuid4()), "story_id": someone_elses.id, "name": "Stowaway"}
    state = {"story": {"id": str(uuid.uuid4()), "title": "Mine"}, "characters": [planted]}
    url = f"/api/stories/{story.id}/snapshots/import" if route == "into" else "/api/stories/import"

    res = client.post(
        url,
        params={"create_safety_backup": False} if route == "into" else None,
        files={"file": ("x.lorestudio.zip", _zip(state), "application/zip")},
    )
    assert res.status_code == 200, res.text

    target = story.id if route == "into" else res.json()["story_id"]
    db_session.expire_all()
    assert db_session.query(Character).filter(Character.story_id == someone_elses.id).count() == 0
    landed = db_session.get(Character, planted["id"])
    assert landed is not None and landed.story_id == target
