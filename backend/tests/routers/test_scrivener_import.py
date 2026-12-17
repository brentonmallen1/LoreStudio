"""A zipped Scrivener project through the wizard: upload, finalize, and what the story holds."""

import pytest

from app.models import (
    Character,
    CompendiumEntry,
    ImportedItem,
    ImportRecord,
    Location,
    Note,
    Story,
    StructureNode,
)
from tests.fixtures.scrivener import make_project, pandoc_available

pytestmark = pytest.mark.skipif(not pandoc_available(), reason="pandoc reads the RTF")


@pytest.fixture(autouse=True)
def _templates(db_session):
    from app.models import StoryStructureTemplate
    from app.services.seed import STRUCTURE_TEMPLATES

    for t in STRUCTURE_TEMPLATES:
        if t["id"] in ("freeform", "three-act"):
            db_session.add(StoryStructureTemplate(**t, is_system=True))
    db_session.commit()


def _upload(client, data: bytes, name="The Keeper.zip"):
    return client.post("/api/import/upload", files={"file": (name, data, "application/zip")})


def _finalize(client, up):
    r = client.post(
        f"/api/import/{up['session_id']}/finalize",
        json={"title": "The Keeper", "template_id": up["preview"]["template_id"]},
    )
    assert r.status_code == 200, r.text
    return r.json()


def test_the_upload_shows_the_draft_as_chapters_and_scenes(client):
    # Given a zipped .scriv folder
    r = _upload(client, make_project())
    # Then the wizard opens on its Draft: two chapters, three scenes, under three-act's names
    assert r.status_code == 200, r.text
    up = r.json()
    assert up["source_format"] == "scrivener" and up["preview"]["template_id"] == "three-act"
    assert up["detected_title"] == "The Keeper"
    nodes = [(n["level"], n["level_type"], n["title"]) for n in up["preview"]["nodes"]]
    assert nodes == [
        (1, "chapter", "Chapter One"),
        (2, "scene", "Arrival"),
        (2, "scene", "The Lamp"),
        (1, "chapter", "Chapter Two"),
        (2, "scene", "Storm"),
    ]
    assert up["scrivener"]["characters"] == ["Elias Hale"] and up["scrivener"]["research"] == ["Fresnel lenses"]


def test_finalize_makes_the_story_its_lorebook_and_its_leftovers(client, db_session):
    # Given an uploaded project
    up = _upload(client, make_project(wrapped=False)).json()
    # When it is finalized
    out = _finalize(client, up)
    sid = out["id"]
    # Then the scenes hold their prose, the synopses and notes sit on their nodes
    nodes = {n.title: n for n in db_session.query(StructureNode).filter(StructureNode.story_id == sid)}
    assert nodes["Arrival"].content == "<p>The keeper climbed the stairs.</p><p>He lit the lamp <em>slowly</em>.</p>"
    assert nodes["Arrival"].parent_id == nodes["Chapter One"].id
    assert nodes["Arrival"].synopsis == "He comes to the light."
    assert nodes["Chapter One"].synopsis == "The keeper arrives." and not nodes["Chapter One"].content
    note = db_session.query(Note).filter(Note.story_id == sid).one()
    assert (note.node_id, note.content, note.source) == (nodes["Arrival"].id, "Check the tide tables.", "scrivener")
    # And the binder outside the Draft became Lorebook rows, a Compendium entry and leftovers
    elias = db_session.query(Character).filter(Character.story_id == sid).one()
    assert elias.name == "Elias Hale" and elias.background.startswith("The keeper.\n\nRole in story: the keeper.")
    assert db_session.query(Location).filter(Location.story_id == sid).one().name == "The Light"
    entry = db_session.query(CompendiumEntry).filter(CompendiumEntry.story_id == sid).one()
    assert (entry.title, entry.tags, entry.category) == ("Fresnel lenses", ["Lighthouses"], "research")
    assert "bends the light" in entry.content
    waiting = db_session.query(ImportedItem).filter(ImportedItem.story_id == sid).order_by(ImportedItem.position)
    assert [(i.name, i.status, i.origin) for i in waiting] == [
        ("Ideas", "waiting", "Notes/Ideas"),
        ("Hostile", "waiting", "Notes/Hostile"),
    ]
    # And the record says where everything went and what stayed behind
    record = db_session.get(ImportRecord, out["record_id"])
    assert record.source == "scrivener"
    kinds = [row["became_type"] for row in record.manifest]
    assert kinds == ["manuscript", "character", "location", "compendium", "imported_item", "imported_item"]
    assert [x["what"] for x in record.left_out][:2] == ["2 images, PDFs and other files", "1 document in the Trash"]
    report = client.get(f"/api/stories/{sid}/imports/{record.id}")
    assert report.status_code == 200 and report.json()["waiting"] == 2


def test_a_hostile_path_in_the_zip_refuses_the_whole_import(client, db_session):
    # Given a project zip with a file that climbs out of its folder
    r = _upload(client, make_project(extra={"../../evil": b"pwned"}))
    # Then nothing is read or made
    assert r.status_code == 422 and "outside its own folder" in r.json()["detail"]
    assert db_session.query(Story).count() == 0


def test_a_zip_that_is_neither_app_is_refused(client):
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("notes.txt", "hello")
    r = _upload(client, buf.getvalue(), name="notes.zip")
    assert r.status_code == 415 and "Scrivener" in r.json()["detail"]


def test_a_failure_making_the_lorebook_takes_the_story_with_it(client, db_session, monkeypatch):
    # Given the Scrivener finish fails part way
    from app.routers import import_router

    def broken(*a, **k):
        raise RuntimeError("disk full")

    monkeypatch.setattr(import_router, "finish_scrivener", broken)
    up = _upload(client, make_project()).json()
    # When it is finalized, Then it fails and no half-made story is left
    r = client.post(
        f"/api/import/{up['session_id']}/finalize", json={"title": "The Keeper", "template_id": "three-act"}
    )
    assert r.status_code == 500 and "disk full" in r.json()["detail"]
    assert db_session.query(Story).count() == 0
