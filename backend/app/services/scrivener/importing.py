"""The import wizard's Scrivener path: open the project, show where its binder goes, make it.

The Draft folder becomes the wizard's paragraphs: a heading for each folder and document, at
the level the binder puts it, then the document's text. Review structure reads those headings
as it reads any draft's, so the author checks and edits the structure the same way. The rest
of the binder is held beside it until finalize:

- a text document in a Characters folder becomes a character, one in a Places folder a place;
- one in the Research folder becomes a Compendium entry, tagged with the folders it sat in;
- any other text document outside the Draft waits in Discoveries › Imported;
- images, PDFs, the Trash, template sheets, comments and earlier versions stay in the original file,
  and the import's record says so.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field

from bs4 import BeautifulSoup
from sqlalchemy.orm import Session

from ...models.character import Character
from ...models.compendium import CompendiumEntry
from ...models.import_record import ImportedItem, ImportRecord
from ...models.location import Location
from ...models.note import Note
from ...models.story import Story
from ...schemas.import_novelcrafter import LeftOut
from ...schemas.import_schemas import ImportPreviewTree, ParsedParagraph
from ...schemas.import_scrivener import ScrivenerPreview
from .. import import_records
from ..color_slots import next_slot
from ..import_script import _by_preview, _scene_of
from .reader import Item, Project, read_project, walk

#: Notes the import writes say where they came from (Note.source).
SOURCE = "scrivener"
#: Acts, chapters and scenes: the structure a Draft of folders in folders maps onto. Used when
#: the author left the template at its default.
TEMPLATE = "three-act"
#: Folder names (any case) that say what their documents are, as Scrivener's templates name them.
CHARACTER_FOLDERS = {"characters", "character", "character sketches", "cast", "people"}
PLACE_FOLDERS = {"places", "place", "locations", "location", "settings", "setting"}
TEMPLATE_FOLDERS = {"template sheets", "templates"}
FOLDERS = {"Folder", "DraftFolder", "ResearchFolder", "TrashFolder"}
_TAG = re.compile(r"^<(\w+)")


@dataclass
class Binder:
    """Where each item outside the Draft goes."""

    character: list[Item] = field(default_factory=list)
    place: list[Item] = field(default_factory=list)
    research: list[Item] = field(default_factory=list)
    later: list[Item] = field(default_factory=list)
    media: list[Item] = field(default_factory=list)
    trashed: int = 0
    templates: int = 0


@dataclass
class ScrivenerImport:
    project: Project
    binder: Binder
    preview: ScrivenerPreview
    #: Synopses and notes of the Draft's items, by the paragraph index of each item's heading.
    synopses: dict[int, str]
    notes: dict[int, str]


def _container(item: Item) -> bool:
    return item.type in FOLDERS or bool(item.children)


def _depth(item: Item) -> int:
    """How many levels of folders (or documents holding documents) an item is, itself included."""
    if not _container(item):
        return 0
    return 1 + max((_depth(c) for c in item.children), default=0)


def _documents(items: list[Item]) -> int:
    return sum(1 for i in walk(items) if i.type not in FOLDERS)


class _Draft:
    """The Draft folder as the wizard's paragraphs: a heading per item, then its text."""

    def __init__(self, binder: Binder):
        self.binder = binder
        self.paragraphs: list[ParsedParagraph] = []
        self.synopses: dict[int, str] = {}
        self.notes: dict[int, str] = {}

    def add(self, tag: str, block: str, text: str) -> int:
        index = len(self.paragraphs)
        self.paragraphs.append(
            ParsedParagraph(index=index, html=block, text_preview=text[:120], tag=tag, word_count=len(text.split()))
        )
        return index

    def item(self, item: Item, level: int) -> None:
        heading = self.add(f"h{level + 1}", f"<h{level + 1}>{html.escape(item.title)}</h{level + 1}>", item.title)
        if item.synopsis:
            self.synopses[heading] = item.synopsis
        if item.notes:
            self.notes[heading] = item.notes
        for block in item.blocks:
            m = _TAG.match(block)
            self.add(m.group(1) if m else "p", block, BeautifulSoup(block, "html.parser").get_text(" ", strip=True))

    def walk(self, items: list[Item], depth: int, levels: int) -> None:
        """Scenes are level 2. With folders in folders the outer ones are acts and the rest
        chapters; with one level of folders they are chapters. A document loose at the top of a
        Draft that has folders is a chapter of its own, whose text becomes its one scene."""
        for item in items:
            if item.type not in FOLDERS and not item.is_text:
                self.binder.media.append(item)
                continue
            container = _container(item) or (depth == 0 and levels > 0)
            if not container:
                level = 2
            elif levels >= 2:
                level = 0 if depth == 0 else 1
            else:
                level = 1
            self.item(item, level)
            self.walk(item.children, depth + 1, levels)


def _sort(items: list[Item], kind: str, binder: Binder) -> None:
    for item in items:
        name = item.title.strip().lower()
        if item.type == "DraftFolder":
            continue
        if item.type == "TrashFolder":
            binder.trashed += _documents(item.children)
            continue
        if item.type == "Folder" and name in TEMPLATE_FOLDERS:
            binder.templates += _documents(item.children)
            continue
        here = kind
        if item.type == "ResearchFolder":
            here = "research"
        elif item.type == "Folder" and name in CHARACTER_FOLDERS:
            here = "character"
        elif item.type == "Folder" and name in PLACE_FOLDERS:
            here = "place"
        if item.is_text or item.blocks:
            getattr(binder, here).append(item)
        elif item.type not in FOLDERS:
            binder.media.append(item)
        _sort(item.children, here, binder)


def _plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else many or one + 's'}"


def left_out(project: Project, binder: Binder) -> list[LeftOut]:
    """What the project holds that does not come over, each with why."""
    out: list[LeftOut] = []
    if binder.media:
        out.append(
            LeftOut(
                what=_plural(len(binder.media), "image, PDF or other file", "images, PDFs and other files"),
                why="Only text comes over from the binder. They are in the original file.",
                count=len(binder.media),
                examples=[i.title for i in binder.media[:5]],
            )
        )
    if binder.trashed:
        out.append(
            LeftOut(
                what=_plural(binder.trashed, "document in the Trash", "documents in the Trash"),
                why="Scrivener's Trash is left out.",
                count=binder.trashed,
            )
        )
    if binder.templates:
        out.append(
            LeftOut(
                what=_plural(binder.templates, "template sheet"),
                why="Scrivener's patterns for new documents, not part of the story.",
                count=binder.templates,
            )
        )
    if project.comments:
        out.append(
            LeftOut(
                what=f"Comments in {_plural(project.comments, 'document')}",
                why="The words they were on come over; the comments are in the original file.",
                count=project.comments,
            )
        )
    if project.snapshots:
        out.append(
            LeftOut(
                what=f"Earlier versions of {_plural(project.snapshots, 'document')}",
                why="Each document comes over as it is now; the versions Scrivener kept are in the original file.",
                count=project.snapshots,
            )
        )
    return out


def open_project(data: bytes) -> tuple[list[ParsedParagraph], str | None, ScrivenerImport]:
    """The Draft's paragraphs, the project's title, and everything else held for finalize.
    Raises ValueError (NotAProject) for a file it cannot read."""
    project = read_project(data)
    binder = Binder()
    draft = _Draft(binder)
    items = [c for top in project.binder if top.type == "DraftFolder" for c in top.children]
    draft.walk(items, 0, max((_depth(i) for i in items), default=0))
    _sort(project.binder, "later", binder)
    preview = ScrivenerPreview(
        characters=[i.title for i in binder.character],
        places=[i.title for i in binder.place],
        research=[i.title for i in binder.research],
        waiting=[i.title for i in binder.later],
        left_out=left_out(project, binder),
    )
    imp = ScrivenerImport(project, binder, preview, draft.synopses, draft.notes)
    return draft.paragraphs, project.title or None, imp


def _join(*parts: str) -> str:
    return "\n\n".join(p.strip() for p in parts if p and p.strip())


def _body(item: Item) -> str:
    """A document's words, with its synopsis first and its notes after, so nothing is dropped."""
    return _join(item.synopsis, item.text, f"Notes:\n{item.notes}" if item.notes else "")


def _holder(index: int, scene_of: dict[int, str]) -> str | None:
    """The node a paragraph is in, or the one before it when a merge took its heading away."""
    return next((scene_of[i] for i in range(index, -1, -1) if i in scene_of), None)


def _on_scenes(story: Story, imp: ScrivenerImport, preview: ImportPreviewTree, db: Session) -> None:
    """Each synopsis and note on the node its document became."""
    nodes = _by_preview(story.id, preview, db)
    scene_of = _scene_of(preview.nodes)
    for index, text in imp.synopses.items():
        if (pid := _holder(index, scene_of)) is not None:
            node = nodes[pid]
            node.synopsis = _join(node.synopsis or "", text)
    for index, text in imp.notes.items():
        if (pid := _holder(index, scene_of)) is not None:
            db.add(Note(story_id=story.id, node_id=nodes[pid].id, content=text, source=SOURCE))


def finish(
    story: Story,
    imp: ScrivenerImport,
    preview: ImportPreviewTree,
    *,
    filename: str,
    data: bytes,
    user_id: str,
    db: Session,
) -> ImportRecord:
    """The synopses, notes, Lorebook, Compendium and leftovers made in ``story``, and the record."""
    record = import_records.start(story, source="scrivener", filename=filename, data=data, user_id=user_id, db=db)
    import_records.manuscript(record, story, db)
    _on_scenes(story, imp, preview, db)
    manifest = list(record.manifest)

    def became(item: Item, kind: str, row) -> None:
        db.add(row)
        db.flush()
        manifest.append({"origin": item.path, "name": item.title, "became_type": kind, "became_id": row.id})

    sid = story.id
    for item in imp.binder.character:
        slot = next_slot(s for (s,) in db.query(Character.color_slot).filter(Character.story_id == sid))
        became(item, "character", Character(story_id=sid, name=item.title, background=_body(item), color_slot=slot))
    for item in imp.binder.place:
        became(item, "location", Location(story_id=sid, name=item.title, description=_body(item)))
    for item in imp.binder.research:
        tags = item.path.split("/")[1:-1]
        entry = CompendiumEntry(
            story_id=sid, entry_type="note", title=item.title, content=_body(item), tags=tags, category="research"
        )
        became(item, "compendium", entry)
    for position, item in enumerate(imp.binder.later):
        row = ImportedItem(
            story_id=sid,
            record_id=record.id,
            origin=item.path,
            origin_type="text",
            name=item.title,
            content=_body(item),
            raw={"uuid": item.uuid, "type": item.type, "synopsis": item.synopsis},
            position=position,
        )
        became(item, "imported_item", row)
    record.manifest = manifest
    record.left_out = [x.model_dump() for x in imp.preview.left_out]
    record.nothing_set = []
    record.not_in_file = []
    db.commit()
    return record
