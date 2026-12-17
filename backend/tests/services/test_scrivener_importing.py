"""Where a Scrivener binder goes: the Draft as headings at their levels, the rest sorted."""

import pytest

from app.services.scrivener.importing import Binder, _Draft, _sort, left_out, open_project
from app.services.scrivener.reader import Item, Project
from tests.fixtures.scrivener import make_project, pandoc_available


def _text(title: str, *children: Item, blocks: list[str] | None = None) -> Item:
    return Item(uuid="u", type="Text", title=title, path=title, children=list(children), blocks=blocks or [])


def _folder(title: str, *children: Item, kind: str = "Folder") -> Item:
    return Item(uuid="u", type=kind, title=title, path=title, children=list(children))


def _headings(items: list[Item], levels: int) -> list[tuple[str, str]]:
    draft = _Draft(Binder())
    draft.walk(items, 0, levels)
    return [(p.tag, p.text_preview) for p in draft.paragraphs if p.tag.startswith("h")]


def test_folders_in_folders_are_acts_and_chapters():
    # Given a Draft of parts holding chapters holding scenes
    items = [_folder("Part One", _folder("Chapter 1", _text("Arrival")))]
    # Then the parts are acts (h1), the chapters chapters (h2), the documents scenes (h3)
    assert _headings(items, 2) == [("h1", "Part One"), ("h2", "Chapter 1"), ("h3", "Arrival")]


def test_one_level_of_folders_are_chapters_and_a_loose_document_is_a_chapter_of_its_own():
    # Given chapters of scenes and a prologue document loose at the top
    items = [_text("Prologue", blocks=["<p>Before.</p>"]), _folder("Chapter 1", _text("Arrival"))]
    # Then the prologue is a chapter too (its text becomes its scene in Review structure)
    assert _headings(items, 1) == [("h2", "Prologue"), ("h2", "Chapter 1"), ("h3", "Arrival")]


def test_a_draft_of_documents_alone_is_scenes():
    assert _headings([_text("One"), _text("Two")], 0) == [("h3", "One"), ("h3", "Two")]


def test_a_document_holding_documents_is_a_chapter_and_a_title_is_escaped():
    items = [_text("A <b> & C", _text("Inside"))]
    draft = _Draft(Binder())
    draft.walk(items, 0, 1)
    assert draft.paragraphs[0].html == "<h2>A &lt;b&gt; &amp; C</h2>"
    assert [p.tag for p in draft.paragraphs] == ["h2", "h3"]


def test_an_image_in_the_draft_is_left_out_not_a_scene():
    binder = Binder()
    draft = _Draft(binder)
    draft.walk([_text("One"), Item(uuid="u", type="Image", title="Cover", path="Cover")], 0, 0)
    assert [p.text_preview for p in draft.paragraphs] == ["One"]
    assert [i.title for i in binder.media] == ["Cover"]


def test_the_binder_outside_the_draft_is_sorted_by_its_folders():
    # Given characters, places (as Locations), research, a loose note, templates and the Trash
    binder = Binder()
    _sort(
        [
            _folder("Draft", _text("Scene"), kind="DraftFolder"),
            _folder("Cast", _text("Elias")),
            _folder("Research", _folder("Locations", _text("The Light")), _text("Lenses"), kind="ResearchFolder"),
            _folder("Notes", _text("Ideas"), Item(uuid="u", type="PDF", title="Chart", path="Chart")),
            _folder("Template Sheets", _text("Sketch")),
            _folder("Trash", _text("Old"), _text("Older"), kind="TrashFolder"),
        ],
        "later",
        binder,
    )
    # Then each lands by the folder it is in
    assert [i.title for i in binder.character] == ["Elias"]
    assert [i.title for i in binder.place] == ["The Light"]
    assert [i.title for i in binder.research] == ["Lenses"]
    assert [i.title for i in binder.later] == ["Ideas"]
    assert [i.title for i in binder.media] == ["Chart"]
    assert (binder.trashed, binder.templates) == (2, 1)


def test_left_out_names_only_what_the_project_has():
    assert left_out(Project(title="P", binder=[]), Binder()) == []
    binder = Binder(media=[_text("Map")], trashed=2, templates=1)
    what = [x.what for x in left_out(Project(title="P", binder=[], comments=3, snapshots=1), binder)]
    assert what == [
        "1 image, PDF or other file",
        "2 documents in the Trash",
        "1 template sheet",
        "Comments in 3 documents",
        "Earlier versions of 1 document",
    ]


@pytest.mark.skipif(not pandoc_available(), reason="pandoc reads the RTF")
def test_the_project_opens_with_its_draft_and_what_comes_over():
    # Given the sample project
    paragraphs, title, imp = open_project(make_project())
    # Then the Draft is two chapters of three scenes, with its synopses and notes by heading
    assert title == "The Keeper"
    headings = [(p.tag, p.text_preview) for p in paragraphs if p.tag.startswith("h")]
    assert headings == [
        ("h2", "Chapter One"),
        ("h3", "Arrival"),
        ("h3", "The Lamp"),
        ("h2", "Chapter Two"),
        ("h3", "Storm"),
    ]
    assert imp.synopses == {0: "The keeper arrives.", 1: "He comes to the light."}
    assert imp.notes == {1: "Check the tide tables."}
    p = imp.preview
    assert (p.characters, p.places, p.research) == (["Elias Hale"], ["The Light"], ["Fresnel lenses"])
    assert p.waiting == ["Ideas", "Hostile"]
    assert p.left_out[0].examples == ["Cover", "Map of the coast"]
