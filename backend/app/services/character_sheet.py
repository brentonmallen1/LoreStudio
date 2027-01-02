"""
A character sheet to print: what is on the character's form, laid out on a page.

Two halves. `build_sheet` chooses the words, part by part, as data. `render_html` sets them in
the profile layout: role, name and the line under it beside the portrait, a column of key facts,
then the longer answers. WeasyPrint breaks the pages.

Some of the form is private, and the rules are kept here, so every caller gets them:
  - Hidden relationships, and entries not everyone knows about, print only under What they hide.
  - Content notes, interview prompts and suggested relationships never print.
"""

from __future__ import annotations

import html
import re
from collections.abc import Collection
from dataclasses import dataclass, field
from datetime import date
from io import BytesIO
from pathlib import Path
from typing import TYPE_CHECKING, Any

from PIL import Image, ImageOps
from sqlalchemy.orm import Session

from ..models.character import Character, CharacterRelationship
from ..models.media import AssetAttachment, StoryAsset
from ..schemas.character_sheet import SHEET_PARTS, PaperSize, SheetPart
from .media_files import file_of
from .script_pdf import FONTS_DIR, PAGE_SIZES

if TYPE_CHECKING:
    import weasyprint


# ── What is on the sheet ──────────────────────────────────────────────────────


@dataclass(frozen=True)
class Voice:
    """How a heading speaks of the character: "Who she is", "Who they are"."""

    they: str
    them: str
    their: str
    plural: bool = False

    def verb(self, plural: str, singular: str) -> str:
        return plural if self.plural else singular


_SHE = Voice("she", "her", "her")
_HE = Voice("he", "him", "his")
_THEY = Voice("they", "them", "their", plural=True)
_SHE_WORDS, _HE_WORDS = {"she", "her", "hers", "herself"}, {"he", "him", "his", "himself"}


def voice_of(pronouns: str | None) -> Voice:
    """She or he only when that is the whole answer: "she/they" is neither, so it gets "they"."""
    words = [w for w in re.split(r"[/\s,]+", (pronouns or "").lower()) if w]
    if words and words[0] == "she" and set(words) <= _SHE_WORDS:
        return _SHE
    if words and words[0] == "he" and set(words) <= _HE_WORDS:
        return _HE
    return _THEY


@dataclass
class Block:
    """A heading and what is under it. Level 1 opens a part, 2 is a field, 3 is one entry in a
    list. A line's label is "" when the heading already says what it is."""

    heading: str
    lines: list[tuple[str, str]] = field(default_factory=list)
    level: int = 2
    #: Set quietly beside the heading: an entry's area, a relationship's type.
    note: str = ""
    bullets: bool = False


@dataclass
class Sheet:
    name: str
    role: str = ""
    want: str = ""
    facts: list[tuple[str, str]] = field(default_factory=list)
    blocks: list[Block] = field(default_factory=list)
    story_title: str = ""


def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _upper_first(text: str) -> str:
    return text[:1].upper() + text[1:]


def _words(stored: Any) -> str:
    """A stored choice as words: "love_interest" is "Love interest"."""
    return _upper_first(_text(stored).replace("_", " "))


def _lines(*pairs: tuple[str, Any]) -> list[tuple[str, str]]:
    return [(label, _text(value)) for label, value in pairs if _text(value)]


def _fields(*pairs: tuple[str, Any]) -> list[Block]:
    """One block per answer, leaving out the empty ones."""
    return [Block(heading, [("", _text(value))]) for heading, value in pairs if _text(value)]


def _part(heading: str, blocks: list[Block]) -> list[Block]:
    """A part under its own heading, or nothing when it is empty."""
    return [Block(heading, level=1), *blocks] if blocks else []


def _group(heading: str, entries: list[Block]) -> list[Block]:
    return [Block(heading), *entries] if entries else []


#: The Body and mind areas as the form names them; "other" says nothing, so it is left out.
_AREAS = {
    "moving": "Moving",
    "senses": "Senses",
    "communicating": "Communicating",
    "health": "Long-term health and pain",
    "neurodivergence": "Neurodivergence",
    "mental_health": "Mental health",
}


def _open(entry: dict, unset: str) -> bool:
    return (entry.get("known") or unset) == "everyone"


def _who_knows(entry: dict, v: Voice, people: dict[str, str]) -> str:
    if (entry.get("known") or "only_them") == "only_them":
        return f"Only {v.them}"
    named = ", ".join(people[i] for i in entry.get("known_to") or [] if i in people)
    return "; ".join(t for t in (named, _text(entry.get("known_note"))) if t) or "Some people"


def _entry(title: str, lines: list[tuple[str, str]], note: str = "") -> list[Block]:
    return [Block(_upper_first(title) or note, lines, level=3, note=note if title else "")] if title or lines else []


def _facets(c: Character, v: Voice, people: dict[str, str], *, known: bool) -> list[Block]:
    out = []
    for e in c.facets or []:
        if _open(e, "everyone") is not known:
            continue
        lines = _lines(
            ("Since", e.get("since")),
            (f"How it shapes {v.their} days", e.get("days")),
            (f"What it does to {v.them}", e.get("impact")),
            ("How it shows", e.get("page")),
            (f"What {v.they}’d want understood", e.get("understood")),
        )
        title = _text(e.get("name"))
        if not known and (title or lines):
            lines.append(("Who knows", _who_knows(e, v, people)))
        out += _entry(title, lines, _AREAS.get(e.get("area", ""), ""))
    return out


def _formative(c: Character, v: Voice, people: dict[str, str], *, known: bool) -> list[Block]:
    out = []
    for e in c.formative or []:
        if _open(e, "only_them") is not known:
            continue
        lines = _lines(
            ("When", e.get("when")),
            ("What happened", e.get("what")),
            (f"What it did to {v.them}", e.get("impact")),
            ("How it shows", e.get("page")),
        )
        title = _text(e.get("title"))
        if not known and (title or lines):
            lines.append(("Who knows", _who_knows(e, v, people)))
        out += _entry(title, lines)
    return out


def _relationships(c: Character, *, hidden: bool) -> list[CharacterRelationship]:
    return [r for r in c.relationships_out if not r.is_suggested and (r.visibility == "hidden") is hidden]


#: A purpose's words on the form (relationshipPurposes.ts). One the author typed prints as typed.
_PURPOSES = {
    "conflict-driver": "Drives conflict",
    "ally": "Ally",
    "foil": "Foil",
    "growth-catalyst": "Pushes them to change",
    "emotional-anchor": "Emotional anchor",
    "twist-setup": "Sets up a twist",
    "comic-relief": "Comic relief",
    "exposition-vehicle": "Carries information",
    "obstacle": "Obstacle",
    "mirror": "Mirror",
    "wisdom-source": "Source of advice",
    "past-connection": "Tie to the past",
    "structure-provider": "Marks the turns",
}


def _relationship_notes(r: CharacterRelationship) -> list[tuple[str, str]]:
    purposes = (_PURPOSES.get(p, p) for p in r.narrative_purpose or [])
    return _lines(("What it is for", ", ".join(purposes)), ("Notes", r.notes))


def _relationship(r: CharacterRelationship, *, notes: bool = False) -> Block:
    lines = _lines(("", r.description)) + (_relationship_notes(r) if notes else [])
    return Block(r.related_character.name, lines, level=3, note=_words(r.relationship_type))


#: The attributes as the form labels them, and the choices whose words are not the stored ones
#: (how they think is said without a rank: stored "slow" reads "Unhurriedly").
_ATTRIBUTES: dict[str, tuple[str, dict[str, str]]] = {
    "intelligence": (
        "Thinks",
        {
            "brilliant": "Abstractly",
            "sharp": "Quickly",
            "average": "Practically",
            "simple": "Concretely",
            "slow": "Unhurriedly",
        },
    ),
    "education": ("Education", {}),
    "moral_alignment": ("Moral alignment", {}),
    "disposition": ("Disposition", {}),
    "temperament": ("Temperament", {}),
    "social_manner": ("Social manner", {}),
    "sensitivity": ("Sensitivity", {"thick_skinned": "Thick-skinned"}),
}


def _attributes(c: Character) -> list[tuple[str, str]]:
    stored = {k: _text(value) for k, value in (c.attributes or {}).items()}
    return _lines(
        *(
            (label, said.get(stored[key]) or _words(stored[key]))
            for key, (label, said) in _ATTRIBUTES.items()
            if stored.get(key) and stored[key] != "unknown"
        )
    )


def _key_facts(c: Character) -> list[tuple[str, str]]:
    facts = _lines(
        ("Age", _upper_first(_text(c.age))),
        ("Pronouns", c.pronouns),
        ("Languages", _upper_first(_text(c.languages))),
        ("Thinks", _upper_first(_text(c.thinking))),
    )
    # An author who wrote the age as a trait before there was a field for it has it twice.
    said = {(label.lower(), value.lower()) for label, value in facts}
    traits = _lines(*(c.traits or {}).items())
    return facts + [(label, value) for label, value in traits if (label.lower(), value.lower()) not in said]


def _looks(c: Character, v: Voice, people: dict[str, str]) -> list[Block]:
    return [
        *_fields(
            (f"Who {v.they} {v.verb('are', 'is')}", c.personality),
            ("Looks", c.appearance),
            (f"How {v.they} {v.verb('talk', 'talks')}", c.speech_patterns),
            ("Habits", c.quirks),
        ),
        *_group("Body and mind", _facets(c, v, people, known=True)),
    ]


def _background(c: Character, v: Voice, people: dict[str, str]) -> list[Block]:
    return [
        *_fields(
            ("Background", c.background),
            ("Heritage", c.heritage),
            ("Faith", c.faith),
            ("Family", c.family),
            ("Money and class", c.circumstances),
        ),
        *_group(f"What formed {v.them}", _formative(c, v, people, known=True)),
    ]


def _arc(c: Character, v: Voice) -> list[Block]:
    milestones = _lines(*(("", m.get("text")) for m in c.arc_milestones or []))
    return _part(
        f"{_upper_first(v.their)} arc",
        [
            *_fields(
                (f"What stands in {v.their} way", c.conflict),
                (f"What {v.they} {v.verb('stand', 'stands')} to lose", c.stakes),
                (f"What {v.they} {v.verb('need', 'needs')}", c.need),
                ("Flaws", c.flaws),
                (f"What {v.they} {v.verb('learn', 'learns')}", c.epiphany),
                ("Arc notes", c.arc_notes),
            ),
            *([Block("Milestones", milestones, bullets=True)] if milestones else []),
        ],
    )


def _hides(c: Character, v: Voice, people: dict[str, str], *, notes: bool) -> list[Block]:
    return _part(
        f"What {v.they} {v.verb('hide', 'hides')}",
        [
            *_fields(
                (f"What {v.they} {v.verb('believe', 'believes')} that isn’t so", c.lie),
                (f"What gets under {v.their} skin", c.sore_spots),
                (f"How personally {v.they} {v.verb('take', 'takes')} things", c.takes_personally),
                ("How hurt shows", c.shows_hurt),
                (f"How {v.they} {v.verb('cope', 'copes')}", c.copes),
                (f"How long {v.they} {v.verb('hold', 'holds')} on", c.holds_on),
            ),
            *_group("Body and mind", _facets(c, v, people, known=False)),
            *_group(f"What formed {v.them}", _formative(c, v, people, known=False)),
            *_group("Hidden relationships", [_relationship(r, notes=notes) for r in _relationships(c, hidden=True)]),
        ],
    )


def _planning(c: Character, v: Voice) -> list[Block]:
    craft = _lines(
        ("Character type", _words(c.character_type)),
        ("Jungian archetype", _words(c.jungian_archetype)),
        ("Narrative archetype", _words(c.narrative_archetype)),
    )
    attributes = _attributes(c)
    discovered = _lines(*(("", n.get("text")) for n in c.discovery_notes or []))
    about = [
        Block(r.related_character.name, lines, level=3)
        for r in _relationships(c, hidden=False)
        if (lines := _relationship_notes(r))
    ]
    return _part(
        "Planning notes",
        [
            *_fields((f"What {v.they} {v.verb('are', 'is')} for", c.narrative_intent)),
            *([Block("Craft lenses", craft)] if craft else []),
            *([Block("Attributes", attributes)] if attributes else []),
            *([Block("Discovery notes", discovered, bullets=True)] if discovered else []),
            *_group("Relationship notes", about),
        ],
    )


def build_sheet(c: Character, parts: Collection[SheetPart]) -> Sheet:
    """The chosen parts' words, in the dialog's order. Name and role are always there.

    A hidden relationship's purposes and notes belong to two parts, Planning notes and What they
    hide, so they print only when both are on.
    """
    v = voice_of(c.pronouns)
    people = {p.id: p.name for p in c.story.characters} if c.story else {}
    own_words = _lines(("", c.arc_in_own_words))
    identity = _lines(
        ("Gender", _upper_first(_text(c.gender))),
        ("Presents as", _upper_first(_text(c.presentation))),
        ("Sex", _upper_first(_text(c.sex))),
        ("Orientation", _upper_first(_text(c.orientation))),
    )
    known = [_relationship(r) for r in _relationships(c, hidden=False)]
    blocks: dict[SheetPart, list[Block]] = {
        "looks": _looks(c, v, people),
        "background": _background(c, v, people),
        "wants": _fields((f"What {v.they} {v.verb('want', 'wants')}", c.motivation)),
        "relationships": _part("Relationships", known),
        "arc": _arc(c, v),
        "hides": _hides(c, v, people, notes="planning" in parts),
        "identity": [Block("Identity", identity, level=1)] if identity else [],
        "own_words": [Block(f"In {v.their} own words", own_words, level=1)] if own_words else [],
        "planning": _planning(c, v),
    }
    return Sheet(
        name=c.name,
        role=_words(c.role),
        want=_text(c.mission_statement) if "wants" in parts else "",
        facts=_key_facts(c) if "key_facts" in parts else [],
        blocks=[b for part in SHEET_PARTS if part in parts for b in blocks.get(part, [])],
        story_title=_text(c.story.title) if c.story else "",
    )


def portrait_path(db: Session, c: Character) -> Path | None:
    """The file of the image set as their portrait, when it is there to draw."""
    asset = (
        db.query(StoryAsset)
        .join(AssetAttachment, AssetAttachment.asset_id == StoryAsset.id)
        .filter(
            AssetAttachment.object_type == "character",
            AssetAttachment.object_id == c.id,
            AssetAttachment.role == "portrait",
            StoryAsset.story_id == c.story_id,
            StoryAsset.mime_type.startswith("image/"),
        )
        .order_by(AssetAttachment.created_at)
        .first()
    )
    path = file_of(asset.stored_path) if asset else None
    return path if path and path.is_file() else None


# ── The page ──────────────────────────────────────────────────────────────────

#: The frontend's own files. They are variable fonts, so one file holds every weight used here.
_FONTS = (
    ("DM Sans", "normal", "300 600", "dm-sans-normal-300-600"),
    ("Merriweather", "normal", "300 400", "merriweather-normal-300"),
    ("Merriweather", "italic", "300 400", "merriweather-italic-300"),
)
_FACES = "\n".join(
    f'@font-face {{ font-family: "{family}"; font-style: {style}; font-weight: {weight}; src: url("{name}-{sub}.woff2"); }}'
    for family, style, weight, name in _FONTS
    for sub in ("latin", "latin-ext")
)

# Tables and not grid or flex where a page may end inside one: WeasyPrint breaks a table cell
# between lines. An image it cannot read draws nothing, so the portrait's cell then closes up.
# An automatic table measures every letter of its text (`anywhere`), which takes minutes for a
# long answer. So the answers' table is fixed, and in the heading, which has to stay automatic for
# the portrait's cell to close up, the long text (`.want`) has a set width and is never measured.
_STYLE = """
@page { margin: 64px 64px 96px; font: 400 12px/1.4 "DM Sans", sans-serif; color: #6a675f; }
@page { @bottom-left { content: string(name); vertical-align: top; padding-top: 28px; } }
@page { @bottom-right { content: "Page " counter(page) " of " counter(pages); vertical-align: top; padding-top: 28px; white-space: nowrap; } }
@page :first { @bottom-left { content: string(story); } @bottom-right { content: string(today); } }
html, body { margin: 0; padding: 0; }
body { font: 400 15px/1.55 "DM Sans", sans-serif; color: #1a1916; overflow-wrap: anywhere;
       string-set: name attr(data-name), story attr(data-story), today attr(data-today); }
h1, h2, h3, h4, p, ul, dl, dd { margin: 0; padding: 0; }
.row { display: table; width: 100%; border-spacing: 0; }
.cell { display: table-cell; vertical-align: top; }
.head { margin-bottom: 36px; }
.body { table-layout: fixed; }
.head .cell { vertical-align: bottom; }
.head .photo { width: 1px; }
.photo img { display: block; width: 176px; height: 220px; margin-left: 48px; object-fit: cover; border-radius: 4px; }
.role { font-size: 14px; line-height: 1.4; color: #6a675f; }
h1 { font: 400 46px/1.15 "Merriweather", serif; letter-spacing: -0.01em; }
.want { margin-top: 16px; font: italic 400 17px/1.6 "Merriweather", serif; }
.facts { width: 150px; padding-right: 40px; }
dt { font-size: 12.5px; line-height: 1.3; color: #6a675f; break-after: avoid; }
dd { margin-bottom: 14px; font-size: 14px; line-height: 1.4; font-weight: 600; }
h2 { margin: 34px 0 12px; font: 400 21px/1.3 "Merriweather", serif; break-after: avoid; }
h3 { margin: 18px 0 2px; font-size: 13px; line-height: 1.4; font-weight: 600; break-after: avoid; }
h4 { margin: 12px 0 2px; font-size: 15px; line-height: 1.4; font-weight: 600; break-after: avoid; }
h2 + h3, h3 + h4 { margin-top: 0; }
h4 span { font-weight: 400; color: #6a675f; }
.main > :first-child { margin-top: 0; }
p { white-space: pre-line; orphans: 2; widows: 2; }
p + p { margin-top: 8px; }
p.line + p.line { margin-top: 2px; }
p .label { color: #6a675f; }
ul { padding-left: 18px; }
li + li { margin-top: 4px; }
"""


def _e(text: str) -> str:
    return html.escape(text, quote=False)


def _prose(text: str) -> list[str]:
    return [f"<p>{_e(p.strip())}</p>" for p in re.split(r"\n\s*\n", text) if p.strip()]


def _html_block(block: Block) -> str:
    tag = f"h{block.level + 1}"
    note = f" <span>{_e(block.note)}</span>" if block.note else ""
    out = [f"<{tag}>{_e(block.heading)}{note}</{tag}>"] if block.heading else []
    if block.bullets:
        out.append("<ul>" + "".join(f"<li>{_e(text)}</li>" for _, text in block.lines) + "</ul>")
        return "".join(out)
    for label, text in block.lines:
        if label:
            out.append(f'<p class="line"><span class="label">{_e(label)}:</span> {_e(text)}</p>')
        else:
            out += _prose(text)
    return "".join(out)


def render_html(sheet: Sheet, *, page_size: PaperSize, today: date, portrait: Path | None = None) -> str:
    """The sheet as a page for WeasyPrint."""
    width, height = PAGE_SIZES[page_size]
    # Short enough lines to read, and room for the portrait and the space beside it.
    beside = width * 96 - 2 * 64 - (176 + 48 if portrait else 0)
    want_width = min(480, int(beside))
    head = [
        f'<div class="role">{_e(sheet.role)}</div>' if sheet.role else "",
        f"<h1>{_e(sheet.name)}</h1>",
        f'<div class="want" style="width: {want_width}px">{"".join(_prose(sheet.want))}</div>' if sheet.want else "",
    ]
    photo = ""
    if portrait:
        photo = f'<div class="cell photo"><img src="{html.escape(portrait.as_uri())}"></div>'
    facts = "".join(f"<dt>{_e(label)}</dt><dd>{''.join(_prose(value))}</dd>" for label, value in sheet.facts)
    main = "".join(_html_block(b) for b in sheet.blocks)
    body = f'<div class="row head"><div class="cell">{"".join(head)}</div>{photo}</div>'
    if facts or main:
        column = f'<div class="cell facts"><dl>{facts}</dl></div>' if facts else ""
        body += f'<div class="row body">{column}<div class="cell main">{main}</div></div>'
    running = {"name": sheet.name, "story": sheet.story_title, "today": f"{today:%B} {today.day}, {today.year}"}
    data = " ".join(f'data-{key}="{html.escape(value)}"' for key, value in running.items())
    return (
        f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>{_e(sheet.name)}: character sheet</title>'
        f"<style>{_FACES}\n@page {{ size: {width:g}in {height:g}in; }}{_STYLE}</style></head>"
        f"<body {data}>{body}</body></html>"
    )


#: The portraits that print, as Pillow names them. CharacterSheetDialog.tsx lists the same ones.
PORTRAIT_FORMATS = ("PNG", "JPEG", "WEBP", "GIF", "AVIF")


def picture_in(data: bytes) -> bytes:
    """The picture in a portrait's file, for WeasyPrint. Raises when it is not one that prints.

    An SVG can take minutes to draw, and drawing an EPS runs a program.
    """
    picture = Image.open(BytesIO(data), formats=PORTRAIT_FORMATS)
    if picture.format not in ("WEBP", "AVIF"):
        return data
    # WeasyPrint opens the file again and allows every format. Pillow tries some of them before
    # WebP, so a file can be a WebP here and something else there. A PNG is always tried first.
    if "exif" in picture.info:  # as WeasyPrint decides it for the other kinds
        picture = ImageOps.exif_transpose(picture)
    png = BytesIO()
    picture.save(png, "PNG")
    return png.getvalue()


def document(page: str, portrait: Path | None = None) -> weasyprint.HTML:
    """The page, able to read its fonts and the portrait and nothing else.

    A portrait that `picture_in` refuses is left off, and the rest still prints.
    """
    import weasyprint  # needs Pango; imported where it is used, as script_pdf does
    from weasyprint.urls import URLFetcher, URLFetcherResponse

    fonts = {path.as_uri(): path for path in FONTS_DIR.glob("*.woff2")}

    class OnlyItsOwnFiles(URLFetcher):
        def fetch(self, url: str, headers: dict | None = None) -> URLFetcherResponse:
            if portrait and url == portrait.as_uri():
                data = picture_in(portrait.read_bytes())
                url = "portrait:"  # given a file's address, WeasyPrint reads that file again, not this data
            elif url in fonts:
                data = fonts[url].read_bytes()
            else:
                raise ValueError("Not one of the sheet's own files")
            # Never the type the name suggests: WeasyPrint reads a file called an SVG as one first.
            return URLFetcherResponse(url, data, {"Content-Type": "application/octet-stream"})

    return weasyprint.HTML(string=page, base_url=f"{FONTS_DIR.as_uri()}/", url_fetcher=OnlyItsOwnFiles())


def render_pdf(page: str, portrait: Path | None) -> bytes:
    # A portrait straight from a camera is thousands of pixels wide; 300 to the inch is print.
    return document(page, portrait).write_pdf(dpi=300)
