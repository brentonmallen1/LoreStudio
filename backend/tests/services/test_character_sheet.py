"""The printed character sheet: which words reach the page, and how the page is laid out.

What is on the sheet is checked on its HTML, over every combination of the ten parts. The page
itself (size, breaks, footers) is checked by WeasyPrint in a child process, because conftest.py
replaces it with a mock in this one.
"""

from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import sys
from datetime import date
from itertools import combinations
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

from app.models.character import Character, CharacterRelationship
from app.models.media import AssetAttachment, StoryAsset
from app.models.story import Story
from app.schemas.character_sheet import SHEET_PARTS, SheetPart
from app.services import media_files
from app.services.character_sheet import build_sheet, portrait_path, render_html

TODAY = date(2027, 1, 1)
BACKEND = Path(__file__).resolve().parents[2]

#: Each part's fields, as the spec splits them. Every one holds its own marker, "mk" + its name.
FIELDS: dict[SheetPart, list[str]] = {
    "key_facts": ["age", "pronouns", "languages", "thinking"],
    "looks": ["personality", "appearance", "speech_patterns", "quirks"],
    "background": ["background", "heritage", "faith", "family", "circumstances"],
    "wants": ["mission_statement", "motivation"],
    "relationships": [],
    "arc": ["conflict", "stakes", "need", "flaws", "epiphany", "arc_notes"],
    "hides": ["lie", "sore_spots", "takes_personally", "shows_hurt", "copes", "holds_on"],
    "identity": ["gender", "presentation", "sex", "orientation"],
    "own_words": ["arc_in_own_words"],
    "planning": ["narrative_intent", "character_type", "jungian_archetype", "narrative_archetype"],
}
FACET_KEYS = ("name", "since", "days", "impact", "page", "understood")
FORMATIVE_KEYS = ("title", "when", "what", "impact", "page")
ATTRIBUTES = (
    "intelligence",
    "education",
    "moral_alignment",
    "disposition",
    "temperament",
    "social_manner",
    "sensitivity",
)


def mk(name: str) -> str:
    return "mk" + name.replace("_", "")


def entry(prefix: str, keys: tuple[str, ...], **kw: Any) -> dict:
    return {"id": prefix, **{k: mk(prefix + k) for k in keys}, "known_to": [], "known_note": "", **kw}


def relation(prefix: str, **kw: Any) -> CharacterRelationship:
    return CharacterRelationship(
        related_character=Character(name=mk(prefix + "name")),
        relationship_type=mk(prefix + "type"),
        description=mk(prefix + "description"),
        narrative_purpose=[mk(prefix + "purpose")],
        notes=mk(prefix + "notes"),
        **{"visibility": "public", "is_suggested": False, **kw},
    )


def full_character() -> Character:
    """A character with every field filled, each with a word found nowhere else."""
    knower = Character(id="knower", name=mk("knower"))
    character = Character(
        id="c1",
        name="Ada Quill",
        role="protagonist",
        aliases=[mk("never_alias")],
        **{f: mk(f) for fields in FIELDS.values() for f in fields},
        traits={mk("trait_label"): mk("trait_value")},
        attributes={a: mk("attribute_" + a) for a in ATTRIBUTES},
        interview_prompts=[mk("never_prompt")],
        arc_milestones=[{"id": "m", "text": mk("milestone"), "completed": True}],
        discovery_notes=[{"id": "d", "text": mk("discovery"), "timestamp": "", "confirmed": False}],
        facets=[
            entry("open_facet", FACET_KEYS, area="moving", known="everyone"),
            entry("some_facet", FACET_KEYS, area="health", known="some", known_to=["knower"], known_note=mk("note")),
            entry("secret_facet", FACET_KEYS, area="other", known="only_them"),
        ],
        formative=[
            entry("open_formed", FORMATIVE_KEYS, known="everyone", notes=[mk("never_content_open")]),
            entry("secret_formed", FORMATIVE_KEYS, known="only_them", notes=[mk("never_content_secret")]),
        ],
        relationships_out=[
            relation("open_rel"),
            relation("hidden_rel", visibility="hidden"),
            relation("never_rel", is_suggested=True),
            relation("never_hidden_rel", is_suggested=True, visibility="hidden"),
        ],
    )
    Story(title="The Salt Road", characters=[character, knower])
    return character


def _marks(prefix: str, keys: tuple[str, ...]) -> set[str]:
    return {mk(prefix + k) for k in keys}


REL = ("name", "type", "description")
REL_PLANNING = ("purpose", "notes")

#: Each part's markers, written out from the spec rather than read from the code.
MARKERS: dict[SheetPart, set[str]] = {part: {mk(f) for f in fields} for part, fields in FIELDS.items()}
MARKERS["key_facts"] |= {mk("trait_label"), mk("trait_value")}
MARKERS["looks"] |= _marks("open_facet", FACET_KEYS)
MARKERS["background"] |= _marks("open_formed", FORMATIVE_KEYS)
MARKERS["relationships"] |= _marks("open_rel", REL)
MARKERS["arc"] |= {mk("milestone")}
MARKERS["hides"] |= (
    _marks("some_facet", FACET_KEYS)
    | _marks("secret_facet", FACET_KEYS)
    | _marks("secret_formed", FORMATIVE_KEYS)
    | _marks("hidden_rel", REL)
    | {mk("knower"), mk("note")}
)
MARKERS["planning"] |= {mk("attribute_" + a) for a in ATTRIBUTES} | {mk("discovery")}
# An open relationship's notes name the person they are about.
MARKERS["planning"] |= _marks("open_rel", (*REL_PLANNING, "name"))


def expected(parts: tuple[SheetPart, ...]) -> set[str]:
    found = set().union(*(MARKERS[p] for p in parts))
    # A hidden relationship's planning notes are both planning and hidden: it takes both parts.
    if "hides" in parts and "planning" in parts:
        found |= _marks("hidden_rel", REL_PLANNING)
    return found


def html_of(character: Character, parts: Any = SHEET_PARTS, **kw: Any) -> str:
    return render_html(build_sheet(character, parts), **{"page_size": "letter", "today": TODAY, **kw})


def text_of(html: str) -> str:
    """The words on the page (the foot of it is drawn by the page rules, so it is not among them)."""
    body = html.split("<body", 1)[1].split(">", 1)[1]
    return " ".join(re.sub(r"<[^>]+>", " ", body).split())


def markers_in(html: str) -> set[str]:
    return set(re.findall(r"mk[a-z]+", html.lower()))


def test_every_choice_of_parts_prints_its_fields_and_no_others():
    # Given a character with every field filled, each with its own word
    character = full_character()
    choices = [c for n in range(len(SHEET_PARTS) + 1) for c in combinations(SHEET_PARTS, n)]
    assert len(choices) == 1024
    for parts in choices:
        # When the sheet is made with any choice of parts
        found = markers_in(html_of(character, parts))
        # Then it holds all of theirs and none of the rest
        assert found == expected(parts), parts
        # And nothing marked never printed: content notes, interview prompts, suggestions
        assert not {m for m in found if m.startswith("mknever")}, parts


def test_the_line_under_the_name_goes_with_wants():
    character = full_character()
    assert build_sheet(character, ["wants"]).want == mk("mission_statement")
    assert build_sheet(character, [p for p in SHEET_PARTS if p != "wants"]).want == ""


def test_parts_print_in_the_dialogs_order_whatever_order_they_are_asked_in():
    character = full_character()
    words = [
        mk("age"),
        mk("personality"),
        mk("background"),
        mk("motivation"),
        mk("open_rel_name"),
        mk("conflict"),
        mk("lie"),
        mk("gender"),
        mk("arc_in_own_words"),
        mk("narrative_intent"),
    ]
    text = text_of(html_of(character, list(reversed(SHEET_PARTS)))).lower()
    places = [text.index(w) for w in words]
    assert places == sorted(places)


def test_what_is_hidden_prints_only_under_what_they_hide():
    # Given one hidden relationship, one entry of each kind not known to everyone, one suggestion
    character = full_character()
    hidden = {mk("hidden_rel_name"), mk("some_facet_name"), mk("secret_facet_name"), mk("secret_formed_title")}
    # When every part but What they hide is on, then none of them prints
    without = markers_in(html_of(character, [p for p in SHEET_PARTS if p != "hides"]))
    assert not without & hidden
    # When What they hide is on by itself, then all of them do, after its heading
    html = html_of(character, ["hides"])
    assert hidden <= markers_in(html)
    text = text_of(html)
    assert all(text.index("What they hide") < text.lower().index(word) for word in hidden)
    # And a suggested relationship never does
    assert mk("never_rel_name") not in without | markers_in(html)


def test_an_entry_with_no_word_on_who_knows_is_kept_off_the_open_parts():
    """An older entry can lack `known`: a formative one is private until said otherwise."""
    character = Character(name="Ada", formative=[{"id": "f", "title": "The fire"}], facets=[])
    assert "The fire" not in html_of(character, ["background"])
    assert "The fire" in html_of(character, ["hides"])


# ── Empty fields ──────────────────────────────────────────────────────────────

#: The label each field prints under, for a character with no pronoun set.
LABELS = {
    "age": "Age (fact)",
    "pronouns": "Pronouns (fact)",
    "languages": "Languages (fact)",
    "thinking": "Thinks (fact)",
    "personality": "Who they are",
    "appearance": "Looks",
    "speech_patterns": "How they talk",
    "quirks": "Habits",
    "facets": "Body and mind",
    "background": "Background",
    "heritage": "Heritage",
    "faith": "Faith",
    "family": "Family",
    "circumstances": "Money and class",
    "formative": "What formed them",
    "motivation": "What they want",
    "relationships_out": "Relationships",
    "conflict": "What stands in their way",
    "stakes": "What they stand to lose",
    "need": "What they need",
    "flaws": "Flaws",
    "epiphany": "What they learn",
    "arc_notes": "Arc notes",
    "arc_milestones": "Milestones",
    "lie": "What they believe that isn’t so",
    "sore_spots": "What gets under their skin",
    "takes_personally": "How personally they take things",
    "shows_hurt": "How hurt shows",
    "copes": "How they cope",
    "holds_on": "How long they hold on",
    "gender": "Gender",
    "presentation": "Presents as",
    "sex": "Sex",
    "orientation": "Orientation",
    "arc_in_own_words": "In their own words",
    "narrative_intent": "What they are for",
    "character_type": "Character type",
    "jungian_archetype": "Jungian archetype",
    "narrative_archetype": "Narrative archetype",
    "attributes": "Attributes",
    "discovery_notes": "Discovery notes",
}
LISTS = {"facets", "formative", "arc_milestones", "discovery_notes", "relationships_out"}


def labels_in(character: Character) -> set[str]:
    sheet = build_sheet(character, SHEET_PARTS)
    found = {f"{label} (fact)" for label, _ in sheet.facts}  # an attribute is labelled "Thinks" too
    for block in sheet.blocks:
        found |= {block.heading, *(label for label, _ in block.lines)}
    return found


@pytest.mark.parametrize("field", LABELS)
@pytest.mark.parametrize("blank", ["empty", "spaces"])
def test_an_empty_field_leaves_no_label(field: str, blank: str):
    # Given a full sheet, which has the field's label
    character = full_character()
    before = labels_in(character)
    assert LABELS[field] in before
    # When the field is emptied
    empty: Any = [] if field in LISTS else {} if field == "attributes" else "" if blank == "empty" else " \n "
    setattr(character, field, empty)
    # Then the label goes too, and every other field keeps its own
    after = labels_in(character)
    assert LABELS[field] not in after
    assert {label for f, label in LABELS.items() if f != field and label in before} <= after


def test_empty_words_inside_lists_leave_no_label():
    # Given entries an author added and left blank, and an attribute left at Unknown
    character = Character(
        name="Ada",
        traits={"Home": "", "Skill": None},
        attributes={"intelligence": "unknown", "education": ""},
        arc_milestones=[{"id": "m", "text": " "}],
        discovery_notes=[{"id": "d", "text": ""}],
        facets=[{"id": "f", "area": "moving", "name": "", "known": "everyone"}],
        formative=[{"id": "g", "title": "", "known": "only_them"}],
        # A relationship with no purpose and no notes: nothing for the planning notes to say.
        relationships_out=[CharacterRelationship(related_character=Character(name="Tam"), notes="")],
    )
    sheet = build_sheet(character, [p for p in SHEET_PARTS if p != "relationships"])
    # Then none of them leaves anything
    assert (sheet.facts, sheet.blocks) == ([], [])


@pytest.mark.parametrize("part", [p for p in SHEET_PARTS if p not in ("key_facts", "wants")])
def test_a_part_with_nothing_in_it_leaves_no_heading(part: SheetPart):
    assert build_sheet(full_character(), [part]).blocks
    assert build_sheet(Character(name="Ada"), [part]).blocks == []


def test_a_character_with_only_a_name_still_makes_a_sheet():
    for parts in (SHEET_PARTS, ()):
        assert text_of(html_of(Character(name="Ada Quill"), parts)) == "Ada Quill"


def test_with_every_part_off_the_name_role_and_portrait_stay():
    html = html_of(full_character(), (), portrait=Path("/uploads/ada.png"))
    assert text_of(html) == "Protagonist Ada Quill"
    assert 'src="file:///uploads/ada.png"' in html


# ── Wording ───────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("pronouns", "headings"),
    [
        ("she/her", ("Who she is", "How she talks", "What she wants", "What she hides", "In her own words")),
        ("She / Her / Hers", ("Who she is", "How she talks", "What she wants", "What she hides", "In her own words")),
        ("he/him", ("Who he is", "How he talks", "What he wants", "What he hides", "In his own words")),
        ("they/them", ("Who they are", "How they talk", "What they want", "What they hide", "In their own words")),
        ("she/they", ("Who they are", "How they talk", "What they want", "What they hide", "In their own words")),
        ("xe/xem", ("Who they are", "How they talk", "What they want", "What they hide", "In their own words")),
        ("", ("Who they are", "How they talk", "What they want", "What they hide", "In their own words")),
    ],
)
def test_headings_follow_the_pronouns(pronouns: str, headings: tuple[str, ...]):
    character = full_character()
    character.pronouns = pronouns
    found = labels_in(character)
    assert set(headings) <= found
    # And no heading of another set is left behind
    subject = headings[0].split()[1]
    others = {"she", "her", "he", "him", "his", "they", "them", "their"}
    others -= {"she": {"she", "her"}, "he": {"he", "him", "his"}, "they": {"they", "them", "their"}}[subject]
    assert not [h for h in found if others & set(h.lower().replace("’", " ").split())]


def test_stored_choices_print_as_the_form_says_them():
    character = Character(
        name="Ada",
        role="love_interest",
        narrative_archetype="threshold_guardian",
        attributes={"intelligence": "slow", "moral_alignment": "self-serving", "sensitivity": "thick_skinned"},
        relationships_out=[
            CharacterRelationship(
                related_character=Character(name="Tam"), relationship_type="ally", narrative_purpose=["twist-setup"]
            )
        ],
    )
    text = text_of(html_of(character, ["planning"]))
    for words in (
        "Love interest",
        "Threshold guardian",
        "Unhurriedly",
        "Self-serving",
        "Thick-skinned",
        "Sets up a twist",
    ):
        assert words in text
    assert "Slow" not in text and "_" not in text


def test_a_purpose_reads_as_the_form_shows_it():
    # Given every purpose the form offers, and two of the author's own
    form = (BACKEND.parent / "frontend/src/lib/characters/relationshipPurposes.ts").read_text()
    offered = dict(re.findall(r'value: "([^"]+)",\s*label: "([^"]+)"', form))
    assert len(offered) == form.count('hint: "') > 0
    character = Character(name="Ada")
    bond = relation("r")
    bond.narrative_purpose = [*offered, "co-conspirator", "her_rival"]
    character.relationships_out = [bond]
    # Then the known ones have their labels, and the author's are as typed
    printed = ", ".join([*offered.values(), "co-conspirator", "her_rival"])
    assert f"What it is for: {printed}" in text_of(html_of(character, ["planning"]))


def test_a_key_fact_keeps_its_line_breaks():
    character = Character(name="Ada", thinking="In maps.\n\nIn tides,\nthen in weather.", traits={"Home": "Here"})
    html = html_of(character, ["key_facts"])
    assert "<dd><p>In maps.</p><p>In tides,\nthen in weather.</p></dd>" in html
    assert "<dd><p>Here</p></dd>" in html


def test_a_trait_that_repeats_a_key_fact_prints_once():
    """Margaret, in the sample novel, has her age both as her age and as a trait."""
    character = Character(name="Margaret", age="74", traits={"Age": "74", "Status": "Resident"})
    assert build_sheet(character, ["key_facts"]).facts == [("Age", "74"), ("Status", "Resident")]


def test_what_the_author_typed_is_text_not_markup():
    character = Character(name="<b>Ada</b> & Co", personality="1 < 2\n\n<script>x</script>")
    html = html_of(character, ["looks"])
    assert "<script>" not in html and "<b>Ada" not in html
    assert "&lt;b&gt;Ada&lt;/b&gt; &amp; Co" in html


# ── The portrait ──────────────────────────────────────────────────────────────

#: One grey pixel.
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010800000000"
    "3a7e9b550000000a49444154789c636800000082008177cd72b60000000049454e44ae426082"
)


@pytest.fixture
def stored(db_session, test_user):
    """A saved character, and a way to attach an image to them."""
    story = Story(title="The Salt Road", user_id=test_user.id)
    character = Character(name="Ada Quill", story=story)
    db_session.add_all([story, character])
    db_session.commit()

    def attach(role: str = "portrait", mime: str = "image/png", contents: bytes = PNG) -> StoryAsset:
        asset = StoryAsset(
            story_id=story.id,
            user_id=test_user.id,
            original_filename="ada.png",
            stored_path=media_files.write_upload(story.id, "a1", "ada.png", contents),
            mime_type=mime,
        )
        db_session.add(asset)
        db_session.flush()
        db_session.add(AssetAttachment(asset_id=asset.id, object_type="character", object_id=character.id, role=role))
        db_session.commit()
        return asset

    return character, attach


def test_the_portrait_is_the_image_set_as_one(db_session, stored):
    character, attach = stored
    assert portrait_path(db_session, character) is None
    attach(role="reference")
    assert portrait_path(db_session, character) is None
    asset = attach()
    assert portrait_path(db_session, character) == media_files.file_of(asset.stored_path)


def test_a_portrait_whose_file_is_gone_or_outside_the_uploads_is_left_out(db_session, stored):
    character, attach = stored
    asset = attach()
    asset.stored_path = "../../secret.png"
    db_session.commit()
    assert portrait_path(db_session, character) is None
    asset.stored_path = f"{character.story_id}/gone.png"
    db_session.commit()
    assert portrait_path(db_session, character) is None


# ── The page, drawn ───────────────────────────────────────────────────────────

RENDER = """
import json, sys
from pathlib import Path
from app.services.character_sheet import document
def words(box):
    return " ".join(b.text for b in box.descendants() if hasattr(b, "text"))
out = []
for html, portrait in json.load(sys.stdin):
    pages = []
    for page in document(html, portrait and Path(portrait)).render().pages:
        boxes = list(page._page_box.descendants())
        pages.append({
            "size": [round(page.width), round(page.height)],
            "text": words(page._page_box),
            "foot": " ".join(words(b) for b in page._page_box.children if getattr(b, "at_keyword", "")),
            "name_width": next((b.width for b in boxes if b.element_tag == "h1"), None),
            "images": sum(b.element_tag == "img" for b in boxes),
        })
    out.append(pages)
json.dump(out, sys.stdout)
"""


def in_child(script: str, given: Any, timeout: float | None = None) -> Any:
    """What a script prints as JSON, run where WeasyPrint is the real one. Past `timeout` it is killed."""
    env = {**os.environ, "PYTHONPATH": str(BACKEND)}
    if sys.platform == "darwin":
        env["DYLD_LIBRARY_PATH"] = "/opt/homebrew/lib"  # Pango, as `just backend` does
    probe = subprocess.run([sys.executable, "-c", "import weasyprint"], env=env, capture_output=True, text=True)
    if probe.returncode and "cannot load library" in probe.stderr:
        pytest.skip("WeasyPrint's system libraries (Pango) are not installed")
    done = subprocess.run(
        [sys.executable, "-c", script],
        input=json.dumps(given),
        env=env,
        capture_output=True,
        text=True,
        cwd=BACKEND,
        timeout=timeout,
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def draw(*sheets: str | tuple[str, Path]) -> list[list[dict]]:
    """Each sheet's pages as WeasyPrint lays them out: size, text, foot, name's width, images."""
    return in_child(RENDER, [[s, None] if isinstance(s, str) else [s[0], str(s[1])] for s in sheets])


def with_portrait(character: Character, portrait: Path, **kw: Any) -> tuple[str, Path]:
    return html_of(character, portrait=portrait, **kw), portrait


def prose(field: str, words: int = 2000) -> str:
    """Numbered words in sentences and paragraphs, so a lost one can be named."""
    numbered = [f"{field}{i}" + ("." if i % 12 == 11 else "") for i in range(words)]
    return "\n\n".join(" ".join(numbered[i : i + 120]) for i in range(0, words, 120))


def test_a_long_answer_continues_on_the_next_page():
    # Given a character with 2,000 words of background
    last = "She never once looked back at the harbor."
    character = Character(name="Ada Quill", pronouns="she/her", background=prose("word") + "\n\n" + last)
    Story(title="The Salt Road", characters=[character])
    # When the sheet is drawn
    [pages] = draw(html_of(character, ["background"]))
    # Then it takes several pages, each after the first with the name and its number at the foot
    assert len(pages) >= 4
    assert pages[0]["foot"].split() == ["The", "Salt", "Road", "January", "1,", "2027"]
    for number, page in enumerate(pages[1:], start=2):
        assert page["foot"].split() == ["Ada", "Quill", "Page", str(number), "of", str(len(pages))]
    # And every word is there, to the last sentence
    words = " ".join(p["text"] for p in pages).split()
    assert not set(character.background.split()) - set(words)
    assert last in " ".join(pages[-1]["text"].split())


def test_no_part_of_the_layout_loses_text_when_it_is_long():
    # Given 2,000 words in each kind of place on the sheet: the line under the name, the facts
    # column, and the longer answers, with the facts far longer than everything beside them
    sheets = [
        Character(name="Ada", mission_statement=prose("want", 300)),
        Character(name="Ada", traits={f"label{i}": f"value{i} and{i}" for i in range(200)}, quirks="habit"),
        Character(name="Ada", thinking=prose("think", 600), personality=prose("who")),
        Character(name="Ada", facets=[{"id": str(i), "name": f"name{i}", "area": "other", "known": "everyone", "days": prose(f"d{i}x", 300)} for i in range(6)]),
    ]  # fmt: skip
    for html, pages in zip(htmls := [html_of(c) for c in sheets], draw(*htmls), strict=True):
        assert len(pages) > 1
        drawn = "".join("".join(p["text"] for p in pages).split()).lower()
        assert not [w for w in text_of(html).split() if w.lower() not in drawn]


def test_the_pdf_has_the_chosen_paper_size():
    letter, a4 = draw(*(html_of(full_character(), page_size=size) for size in ("letter", "a4")))
    assert {tuple(p["size"]) for p in letter} == {(816, 1056)}  # 8.5 × 11 in
    assert {tuple(p["size"]) for p in a4} == {(794, 1122)}  # 8.27 × 11.69 in, the screenplay PDF's A4


def test_without_a_portrait_the_heading_takes_the_full_width(tmp_path):
    # Given the same character with a portrait, without one, and with a file that is no image
    (tmp_path / "ada.png").write_bytes(PNG)
    (tmp_path / "broken.png").write_bytes(b"not an image")
    with_one, without, broken = draw(
        with_portrait(full_character(), tmp_path / "ada.png"),
        html_of(full_character()),
        with_portrait(full_character(), tmp_path / "broken.png"),
    )
    # Then the heading gives way to the portrait only when there is one to draw
    assert with_one[0]["images"] == 1
    assert with_one[0]["name_width"] <= 816 - 128 - 176
    assert without[0]["images"] == broken[0]["images"] == 0
    assert without[0]["name_width"] == 816 - 128
    assert broken[0]["name_width"] == pytest.approx(816 - 128, abs=1)


#: Counts the lines WeasyPrint shapes. Time would depend on the machine; this does not.
COUNT = """
import json, sys
from pathlib import Path
from weasyprint.text import line_break
from app.services.character_sheet import document
calls, shape = 0, line_break.split_first_line
def counted(*args, **kwargs):
    global calls
    calls += 1
    return shape(*args, **kwargs)
for module in list(sys.modules.values()):
    if getattr(module, "split_first_line", None) is shape:
        module.split_first_line = counted
out = []
for html, portrait in json.load(sys.stdin):
    calls = 0
    document(html, portrait and Path(portrait)).render()
    out.append(calls)
json.dump(out, sys.stdout)
"""


def test_a_long_line_under_the_name_is_not_measured_letter_by_letter(tmp_path):
    # Given 300 words under the name, with and without a portrait
    (tmp_path / "ada.png").write_bytes(PNG)
    character = Character(name="Ada", mission_statement=prose("want", 300))
    sheets = [[html_of(character), None], list(map(str, with_portrait(character, tmp_path / "ada.png")))]
    # Then the work follows the number of words, not of letters (there are about 2,000)
    for shaped in in_child(COUNT, sheets):
        assert 0 < shaped < 300


def test_a_very_long_line_under_the_name_prints_whole_beside_a_portrait_or_not(tmp_path):
    (tmp_path / "ada.png").write_bytes(PNG)
    character = Character(name="Ada", mission_statement=prose("want"))
    for size in ("letter", "a4"):
        for pages in draw(
            html_of(character, page_size=size), with_portrait(character, tmp_path / "ada.png", page_size=size)
        ):
            words = " ".join(p["text"] for p in pages).split()
            assert not set(character.mission_statement.split()) - set(words)


#: Prints a sheet to PDF and says which files it opened and which addresses it asked for.
WATCH = """
import json, sys
from pathlib import Path
from app.services.character_sheet import render_pdf
html, portrait = json.load(sys.stdin)
seen = []
def watch(event, args):
    if event in ("open", "urllib.Request", "socket.connect", "socket.getaddrinfo"):
        seen.append(f"{event} {args[0]} {args[1] if event.startswith('socket') else ''}")
sys.addaudithook(watch)
pdf = render_pdf(html, Path(portrait))
json.dump({"pdf": pdf[:5].decode(), "seen": seen}, sys.stdout)
"""


@pytest.mark.parametrize(
    "reference",
    [
        '<image href="{url}" width="9" height="9"/>',
        '<style>@font-face {{ font-family: x; src: url("{url}") }}</style>',
    ],
)
def test_a_portrait_cannot_make_the_server_fetch_anything_else(tmp_path, reference):
    # Given an SVG portrait that points at a file beside it and at an address
    secret = tmp_path / "secret.svg"
    secret.write_text('<svg xmlns="http://www.w3.org/2000/svg" id="a" width="9" height="9"/>')
    for url in (secret.as_uri(), "http://127.0.0.1:9/secret.svg"):
        portrait = tmp_path / "ada portrait.svg"
        shapes = '<rect width="5" height="5"/>' + reference.format(url=url)
        portrait.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9">{shapes}</svg>')
        # When the sheet is printed
        printed = in_child(WATCH, list(map(str, with_portrait(Character(name="Ada"), portrait))))
        # Then it still prints, the portrait was read, and what it points at was not
        assert printed["pdf"] == "%PDF-"
        assert any("ada portrait.svg" in event for event in printed["seen"])
        assert not [e for e in printed["seen"] if "secret" in e or e.startswith("socket")]


def test_only_the_portrait_and_the_fonts_can_be_fetched(tmp_path):
    (tmp_path / "ada.png").write_bytes(PNG)
    (tmp_path / "other.png").write_bytes(PNG)
    html, portrait = with_portrait(Character(name="Ada"), tmp_path / "ada.png")
    wrong = html.replace("ada.png", "other.png")
    climbing = html.replace("ada.png", "x/../ada.png")
    drawn = [pages[0]["images"] for pages in draw((html, portrait), (wrong, portrait), (climbing, portrait), html)]
    assert drawn == [1, 0, 0, 0]


#: Prints one sheet, and reads the PDF back: how long it took, the words in it, each picture's
#: width and its first and last dots, and the 9 by 9 squares drawn. Each font in a PDF numbers its letters its own way, so a line is read
#: with every font's table.
READ = r"""
import io, json, re, struct, sys, time, zlib
from pathlib import Path
from PIL import Image
from app.services.character_sheet import render_pdf
html, portrait = json.load(sys.stdin)
start = time.monotonic()
pdf = render_pdf(html, Path(portrait))
took = time.monotonic() - start
streams = []
for data in re.findall(rb"stream\n(.*?)\nendstream", pdf, re.S):
    try:
        streams.append(zlib.decompress(data).decode("latin-1"))
    except zlib.error:
        streams.append(data.decode("latin-1"))
tables = [dict(re.findall(r"<(\w{4})> <(\w+)>", s)) for s in streams if "beginbfchar" in s]
words = []
for line in re.findall(r"\[(.*?)\] ?TJ", " ".join(streams), re.S):
    letters = re.findall("....", "".join(re.findall(r"<(\w+)>", line)))
    words += [bytes.fromhex("".join(t.get(x, "003f") for x in letters)).decode("utf-16-be") for t in tables]
squares = " ".join(streams).count(" 9 9 re")
pictures = [int(w) for w in re.findall(rb"/Subtype /Image\s*/Width (\d+)", pdf)]
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
ends = []
for w, h, rest, data in re.findall(
    rb"/Width (\d+)/Height (\d+)/ColorSpace /DeviceRGB(.*?)>>\nstream\n(.*?)\nendstream", pdf, re.S
):
    if b"/DCTDecode" not in rest:  # a PNG without its header
        header = struct.pack(">IIBBBBB", int(w), int(h), 8, 2, 0, 0, 0)
        data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", data) + chunk(b"IEND", b"")
    drawn = Image.open(io.BytesIO(data)).convert("RGB")
    dots = [drawn.getpixel(at) for at in ((2, 2), (drawn.width - 3, drawn.height - 3))]
    ends += ["red" if r > 200 and b < 60 else "blue" if b > 200 and r < 60 else str((r, g, b)) for r, g, b in dots]
json.dump({"took": took, "words": words, "pictures": pictures, "ends": ends, "squares": squares}, sys.stdout)
"""


def read_back(portrait: Path, before: str = "") -> dict[str, Any]:
    """The sheet with this portrait, printed and read. `before` is code to run first."""
    sheet = with_portrait(Character(name="Ada Quill"), portrait)
    return in_child(before + READ, list(map(str, sheet)), timeout=20)


def red_over_blue(mode: str = "RGB") -> Image.Image:
    picture = Image.new(mode, (40, 50), "red")
    picture.paste("blue", (0, 25, 40, 50))
    return picture


SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">{}</svg>'
SQUARE = '<rect width="9" height="9"/>'


def image(data: bytes, kind: str) -> str:
    return f'<image id="a" width="9" height="9" href="data:{kind};base64,{base64.b64encode(data).decode()}"/>'


def doubled_by_use(levels: int) -> str:
    """A small file that draws 2 ** levels squares: each group uses the one before it twice."""
    twice = '<use href="#n{0}"/><use href="#n{0}"/>'
    groups = "".join(f'<g id="n{i + 1}">{twice.format(i)}</g>' for i in range(levels))
    return SVG.format(f'<defs><g id="n0">{SQUARE}</g>{groups}</defs><use href="#n{levels}"/>')


def doubled_by_data(levels: int) -> str:
    """The same through SVGs held one inside another, each of which says it is a PNG."""
    svg = SVG.format(SQUARE)
    for _ in range(levels):
        svg = SVG.format(f'<defs>{image(svg.encode(), "image/png")}</defs><use href="#a"/><use href="#a"/>')
    return svg


@pytest.mark.parametrize(
    ("name", "svg"),
    [
        pytest.param("ada.svg", SVG.format(SQUARE), id="plain"),
        pytest.param("ada.png", SVG.format(SQUARE), id="stored as PNG"),
        pytest.param("ada.svg", SVG.format(image(PNG, "image/png")), id="holds a picture"),
        pytest.param("ada.svg", doubled_by_use(20), id="doubled by use"),
        pytest.param("ada.png", doubled_by_data(20), id="doubled by data"),
    ],
)
def test_an_svg_portrait_is_left_off_and_the_sheet_still_prints(tmp_path, name, svg):
    (tmp_path / name).write_text(svg)
    sheet = read_back(tmp_path / name)
    assert (sheet["pictures"], sheet["squares"]) == ([], 0)
    assert sheet["took"] < 5
    assert "Ada Quill" in sheet["words"]


@pytest.mark.parametrize(
    ("name", "kind"),
    [("a.png", "PNG"), ("a.jpg", "JPEG"), ("a.webp", "WEBP"), ("a.gif", "GIF"), ("a.avif", "AVIF"), ("a.svg", "PNG")],
)
def test_a_portrait_prints_by_what_the_file_holds_not_its_name(tmp_path, name, kind):
    Image.new("RGB", (40, 50), "navy").save(tmp_path / name, kind)
    assert read_back(tmp_path / name)["pictures"] == [40]


@pytest.mark.parametrize("kind", ["TIFF", "EPS"])
def test_any_other_kind_of_picture_is_left_off_and_starts_no_program(tmp_path, monkeypatch, kind):
    # Given a Ghostscript that leaves a mark when it runs. Pillow starts it to draw an EPS, and
    # importing WeasyPrint turns that off, so turn it on again to test the sheet's own check.
    (tmp_path / "gs").write_text(f'#!/bin/sh\ntouch "{tmp_path}/started"\n')
    (tmp_path / "gs").chmod(0o755)
    monkeypatch.setenv("PATH", str(tmp_path), prepend=os.pathsep)
    Image.new("RGB", (40, 50), "navy").save(tmp_path / "ada.png", kind)
    allow = "import weasyprint\nfrom PIL import EpsImagePlugin\nEpsImagePlugin.gs_binary = None\n"
    sheet = read_back(tmp_path / "ada.png", before=allow)
    assert not (tmp_path / "started").exists()
    assert sheet["pictures"] == []
    assert "Ada Quill" in sheet["words"]


@pytest.mark.parametrize(
    ("kind", "mode"),
    [("PNG", "RGB"), ("JPEG", "RGB"), ("WEBP", "RGB"), ("WEBP", "RGBA"), ("GIF", "RGB"), ("AVIF", "RGB")],
)
def test_a_portrait_is_drawn_as_the_kind_it_was_checked_as(tmp_path, kind, mode):
    # Given a picture that is also a Photo CD (768 wide), which is known by a word at byte 2,048
    red_over_blue(mode).save(tmp_path / "ada.png", kind)
    picture = (tmp_path / "ada.png").read_bytes()
    (tmp_path / "ada.png").write_bytes(picture.ljust(2048, b"\0") + b"PCD_" + bytes(600_000))
    sheet = read_back(tmp_path / "ada.png")
    assert (sheet["pictures"][0], sheet["ends"]) == (40, ["red", "blue"])


@pytest.mark.parametrize("kind", ["JPEG", "WEBP", "AVIF"])
def test_a_photo_taken_on_its_side_prints_upright(tmp_path, kind):
    turned = Image.Exif()
    turned[0x0112] = 6  # the camera's note: turn it a quarter to see it upright
    red_over_blue().save(tmp_path / "ada.png", kind, exif=turned)
    sheet = read_back(tmp_path / "ada.png")
    assert (sheet["pictures"], sheet["ends"]) == ([50], ["blue", "red"])


@pytest.mark.parametrize("kind", ["JPEG", "WEBP", "AVIF"])
def test_only_the_cameras_own_note_turns_a_photo(tmp_path, kind):
    # Given a photo whose editing notes (XMP) say to turn it, and no note from the camera
    notes = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><r tiff:Orientation="6"/></x:xmpmeta>'
    red_over_blue().save(tmp_path / "ada.png", kind, xmp=notes)
    sheet = read_back(tmp_path / "ada.png")
    assert (sheet["pictures"], sheet["ends"]) == ([40], ["red", "blue"])
