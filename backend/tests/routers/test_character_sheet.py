"""The character sheet's download. What the sheet says is tested in services/test_character_sheet.py."""

from datetime import UTC, datetime, timedelta
from urllib.parse import quote

import pytest

from app.models.character import Character
from app.models.story import Story
from app.models.user import User
from app.services import character_sheet

_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)


@pytest.fixture
def printed(monkeypatch) -> list[str]:
    """Every page sent to the printer, which needs Pango and so stays out of these tests."""
    pages: list[str] = []
    monkeypatch.setattr(character_sheet, "render_pdf", lambda page, portrait: pages.append(page) or b"%PDF-1.7 sheet")
    return pages


@pytest.fixture
def keeper(client) -> dict:
    sid = client.post("/api/stories", json={"title": "Lamp Light"}).json()["id"]
    cid = client.post(f"/api/stories/{sid}/characters", json={"name": "Ada Keeper"}).json()["id"]
    answers = {"age": "Forty", "personality": "Stubborn.", "flaws": "Proud."}
    made = client.patch(f"/api/characters/{cid}", json=answers).json()
    assert answers.items() <= made.items()
    return made


def _sheet(client, character_id: str, **params):
    return client.get(f"/api/characters/{character_id}/sheet", params=params)


def test_the_sheet_downloads_with_only_the_parts_asked_for(client, keeper, printed):
    r = _sheet(client, keeper["id"], parts=["key_facts", "arc"])
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF")
    assert "Forty" in printed[0] and "Proud." in printed[0]
    assert "Stubborn." not in printed[0]


def test_a_sheet_with_every_part_off_still_downloads(client, keeper, printed):
    assert _sheet(client, keeper["id"]).status_code == 200
    assert "Ada Keeper" in printed[0]
    assert "Forty" not in printed[0]


@pytest.mark.parametrize(
    ("name", "file"),
    [
        ("Ada Keeper", "Ada Keeper - character sheet.pdf"),
        ('Ada "Ash" / Keeper', "Ada _Ash_ _ Keeper - character sheet.pdf"),
        ("Nguyễn Ánh", "Nguyễn Ánh - character sheet.pdf"),
        ("???", "Character - character sheet.pdf"),
    ],
)
def test_the_file_is_named_for_the_character(client, db_session, keeper, printed, name, file):
    db_session.get(Character, keeper["id"]).name = name
    db_session.commit()
    r = _sheet(client, keeper["id"])
    assert r.headers["content-disposition"] == f"attachment; filename*=UTF-8''{quote(file)}"


@pytest.mark.parametrize(("params", "size"), [({}, "8.5in 11in"), ({"page_size": "a4"}, "8.27in 11.69in")])
def test_the_paper_is_letter_unless_a4_is_asked_for(client, keeper, printed, params, size):
    assert _sheet(client, keeper["id"], **params).status_code == 200
    assert f"size: {size}" in printed[0]


@pytest.mark.parametrize("params", [{"parts": "content_notes"}, {"page_size": "legal"}])
def test_an_unknown_part_or_paper_is_refused(client, keeper, printed, params):
    assert _sheet(client, keeper["id"], **params).status_code == 422
    assert printed == []


def test_the_foot_has_the_writers_own_day(client, keeper, printed):
    day = datetime.now(UTC).date() - timedelta(days=1)
    client.get(f"/api/characters/{keeper['id']}/sheet", headers={"X-Local-Day": day.isoformat()})
    assert f"{day:%B} {day.day}, {day.year}" in printed[0]


def test_the_portrait_is_on_the_sheet(client, keeper, printed):
    sid = keeper["story_id"]
    asset = client.post(f"/api/stories/{sid}/media/upload", files={"file": ("ada.png", _PNG, "image/png")}).json()
    attached = client.post(
        f"/api/media/{asset['id']}/attach",
        json={"object_type": "character", "object_id": keeper["id"], "role": "portrait"},
    )
    assert attached.status_code == 201, attached.text
    _sheet(client, keeper["id"])
    assert "<img" in printed[0] and "file://" in printed[0]


def test_another_writers_character_is_not_found(client, db_session, printed):
    other = User(username="someone-else", password_hash="x", display_name="Someone Else")
    db_session.add(other)
    db_session.flush()
    story = Story(title="Not yours", user_id=other.id)
    db_session.add(story)
    db_session.flush()
    theirs = Character(name="Hidden Person", story_id=story.id)
    db_session.add(theirs)
    db_session.commit()
    r = _sheet(client, theirs.id)
    assert (r.status_code, r.json()["detail"]) == (404, "Character not found")
    assert printed == []


def test_a_character_that_is_not_there_is_not_found(client, printed):
    r = _sheet(client, "nobody")
    assert (r.status_code, r.json()["detail"]) == (404, "Character not found")
