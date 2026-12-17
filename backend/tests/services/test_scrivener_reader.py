"""Reading a zipped Scrivener 3 project: the binder, each document's text, and the guards."""

import io
import zipfile

import pytest

from app.services.scrivener import reader
from app.services.scrivener.reader import NotAProject, html_blocks, looks_like_project, read_project, walk
from tests.fixtures.scrivener import files, make_project, pandoc_available, rtf

needs_pandoc = pytest.mark.skipif(not pandoc_available(), reason="pandoc reads the RTF")


def _zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in entries.items():
            zf.writestr(name, data)
    return buf.getvalue()


def _by_title(project):
    return {i.title: i for i in walk(project.binder)}


@needs_pandoc
@pytest.mark.parametrize("wrapped", [True, False])
def test_a_project_is_read_whether_the_folder_or_its_contents_were_zipped(wrapped):
    # Given a project zipped with its .scriv folder, or only what is inside it
    data = make_project(wrapped=wrapped)
    # When it is read
    project = read_project(data)
    # Then the binder, its paths and each document's text, synopsis and notes come back
    assert looks_like_project(data)
    assert project.title == "The Keeper"
    items = _by_title(project)
    assert items["Arrival"].path == "Draft/Chapter One/Arrival"
    assert items["Arrival"].blocks == [
        "<p>The keeper climbed the stairs.</p>",
        "<p>He lit the lamp <em>slowly</em>.</p>",
    ]
    assert items["Arrival"].synopsis == "He comes to the light."
    assert items["Arrival"].notes == "Check the tide tables."
    assert items["Chapter One"].synopsis == "The keeper arrives."
    assert (project.comments, project.snapshots) == (1, 1)


@needs_pandoc
def test_nothing_in_the_trash_and_no_hostile_uuid_is_read():
    # Given a binder with a document in the Trash and one whose UUID climbs out of its folder
    project = read_project(make_project())
    items = _by_title(project)
    # Then neither has any text read for it
    assert items["Old scene"].blocks == []
    assert items["Hostile"].uuid == "../../evil" and items["Hostile"].blocks == []


@pytest.mark.parametrize(
    ("entries", "says"),
    [
        ({"../../evil": b"x", **files()}, "outside its own folder"),
        ({"/etc/passwd": b"x", **files()}, "outside its own folder"),
        ({"notes.txt": b"x"}, "no Scrivener project"),
        ({"P.scrivx": b"<not xml", "Files/Data/x": b""}, "binder could not be read"),
        ({"P.scrivx": b"<ScrivenerProject/>", "Files/Docs/1.rtf": b""}, "Scrivener 2"),
    ],
)
def test_an_archive_it_cannot_trust_or_read_is_refused(entries, says):
    # Given a zip with a hostile path, no binder, a broken binder or the old format
    # When it is read, Then it is refused saying why
    with pytest.raises(NotAProject, match=says):
        read_project(_zip(entries))


def test_a_file_that_is_not_a_zip_is_refused():
    assert not looks_like_project(b"plain text")
    with pytest.raises(NotAProject, match="not a zip"):
        read_project(b"plain text")


def test_a_zip_bomb_is_refused_before_it_is_read(monkeypatch):
    # Given caps smaller than the project
    monkeypatch.setattr(reader, "MAX_TOTAL_BYTES", 100)
    with pytest.raises(NotAProject, match="too large once unpacked"):
        read_project(make_project())
    monkeypatch.setattr(reader, "MAX_TOTAL_BYTES", 10**9)
    monkeypatch.setattr(reader, "MAX_ENTRIES", 3)
    with pytest.raises(NotAProject, match="too many files"):
        read_project(make_project())


def test_one_oversized_document_is_refused(monkeypatch):
    monkeypatch.setattr(reader, "MAX_TEXT_BYTES", 10)
    with pytest.raises(NotAProject, match="too large"):
        read_project(make_project())


def test_a_mac_resource_fork_is_not_taken_for_the_binder():
    # Given a zip Finder made, with __MACOSX copies beside the real binder
    entries = {"__MACOSX/P.scrivx": b"", "P.scriv/._P.scrivx": b"", **files("P.scriv/")}
    # Then only the real one counts
    assert reader._binder_name(list(entries)) == "P.scriv/The Keeper.scrivx"
    assert reader._binder_name(["__MACOSX/P.scrivx", "a/b/deep.scrivx"]) is None


@needs_pandoc
def test_cocoa_paragraphs_are_paragraphs_and_an_escaped_backslash_is_text():
    # Given Cocoa RTF, whose paragraphs end in a backslash and a newline, and a literal backslash
    html = reader.rtf_to_html(rtf("One.", "Two \\\\", "Three.").encode())
    # Then each is its own paragraph
    assert html_blocks(html) == ["<p>One.</p>", "<p>Two \\</p>", "<p>Three.</p>"]


def test_headings_rules_and_comment_links_inside_a_document():
    # Given pandoc's HTML with a heading, a rule, an empty paragraph and a Scrivener comment link
    html = '<h1>Part</h1><hr/><p> </p><p>A <a href="scrivcmt://X">marked</a> word.</p>'
    # Then the heading is a paragraph, the rule and empty paragraph go, the link keeps its words
    assert html_blocks(html) == ["<p>Part</p>", "<p>A marked word.</p>"]


def test_pandoc_failing_says_so(monkeypatch):
    class Failed:
        returncode, stdout, stderr = 1, b"", b"bad rtf"

    monkeypatch.setattr(reader.subprocess, "run", lambda *a, **k: Failed())
    with pytest.raises(RuntimeError, match="bad rtf"):
        reader.rtf_to_html(b"{\\rtf1 x}")


def test_a_document_in_cp1252_is_decoded():
    assert reader._decode("café".encode("cp1252")) == "café"
