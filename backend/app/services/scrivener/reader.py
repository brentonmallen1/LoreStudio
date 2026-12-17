"""Reading a Scrivener 3 project from a zip of its ``.scriv`` folder.

The project is ``<Name>.scrivx`` (the binder, as XML) beside ``Files/Data/<UUID>/``, which holds
each document's ``content.rtf``, ``synopsis.txt`` and ``notes.rtf``. The zip may hold the
``.scriv`` folder itself or only what is inside it. It is read in memory and never extracted:
every name is checked, the entries counted and their sizes capped before a byte is read, and a
binder UUID is only ever a key into the zip's own list of names.
"""

from __future__ import annotations

import io
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from bs4 import BeautifulSoup, Tag

#: Guards for a file someone else made: a zip bomb or a path that climbs out is refused.
MAX_ENTRIES = 20000
MAX_TOTAL_BYTES = 300 * 1024 * 1024
MAX_TEXT_BYTES = 5 * 1024 * 1024
MAX_BINDER_BYTES = 20 * 1024 * 1024
#: pandoc runs once a document; this many at a time.
WORKERS = 8

_UUID = re.compile(r"^[0-9A-Za-z-]{1,64}$")
#: Cocoa's RTF ends a paragraph with a backslash and a newline, which pandoc reads as a line
#: break; ``\par`` is the same thing in words pandoc reads as a paragraph. An escaped backslash
#: (``\\``) before the newline is text, not this.
_COCOA_PAR = re.compile(rb"(?<!\\)((?:\\\\)*)\\\r?\n")
_HEADINGS = ("h1", "h2", "h3", "h4", "h5", "h6")


class NotAProject(ValueError):
    """The file is not a Scrivener project, or not one it is safe to read."""


@dataclass
class Item:
    """One binder item: a folder, a text document, or an image, PDF or web page."""

    uuid: str
    type: str  # DraftFolder | ResearchFolder | TrashFolder | Folder | Text | Image | PDF | ...
    title: str
    path: str  # where it sits in the binder: "Draft/Chapter One/Arrival"
    children: list[Item] = field(default_factory=list)
    #: The document's text as the editor's HTML, one block a paragraph.
    blocks: list[str] = field(default_factory=list)
    synopsis: str = ""
    notes: str = ""

    @property
    def is_text(self) -> bool:
        return self.type == "Text"

    @property
    def text(self) -> str:
        return blocks_text(self.blocks)


@dataclass
class Project:
    title: str
    binder: list[Item]
    #: Inline comments and snapshots: in the project, with no place here.
    comments: int = 0
    snapshots: int = 0


def _safe(name: str) -> bool:
    parts = name.replace("\\", "/").split("/")
    return not name.startswith(("/", "\\")) and ".." not in parts and ":" not in parts[0]


def _binder_name(names: list[str]) -> str | None:
    """The ``.scrivx``: at the top of the zip, or one folder down (the ``.scriv`` folder)."""
    found = [
        n
        for n in names
        if n.lower().endswith(".scrivx")
        and n.count("/") <= 1
        and not n.startswith("__MACOSX/")
        and not n.rsplit("/", 1)[-1].startswith("._")
    ]
    return min(found, key=lambda n: (n.count("/"), n)) if found else None


def looks_like_project(data: bytes) -> bool:
    """A zip with a Scrivener binder in it: worth reading as a project."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            return _binder_name(zf.namelist()) is not None
    except zipfile.BadZipFile:
        return False


def _decode(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def html_blocks(html: str) -> list[str]:
    """pandoc's HTML as the editor's paragraphs. A heading inside a document is a paragraph (the
    binder gives the structure), a rule is dropped (the binder breaks the scenes), and a link
    to one of Scrivener's own comments keeps its words."""
    soup = BeautifulSoup(html, "html.parser")
    for a in soup.find_all("a", href=re.compile(r"^scriv", re.IGNORECASE)):
        a.unwrap()
    out: list[str] = []
    for el in soup.children:
        if not isinstance(el, Tag) or el.name == "hr" or not el.get_text(strip=True):
            continue
        if el.name in _HEADINGS:
            el.name = "p"
        out.append(str(el))
    return out


def blocks_text(blocks: list[str]) -> str:
    """The blocks as plain text, a blank line between paragraphs."""
    return "\n\n".join(BeautifulSoup(b, "html.parser").get_text(" ", strip=True) for b in blocks).strip()


def rtf_to_html(data: bytes) -> str:
    """One RTF document through pandoc, on stdin: no file is written."""
    rtf = _COCOA_PAR.sub(rb"\1\\par\n", data)
    result = subprocess.run(["pandoc", "--from", "rtf", "--to", "html"], input=rtf, capture_output=True, timeout=60)
    if result.returncode != 0:
        raise RuntimeError(f"pandoc could not read a document: {result.stderr.decode(errors='replace')[:200]}")
    return result.stdout.decode("utf-8", errors="replace")


class _Archive:
    """The zip, checked: every name inside its own folder, sizes capped before reading."""

    def __init__(self, zf: zipfile.ZipFile):
        infos = zf.infolist()
        if len(infos) > MAX_ENTRIES:
            raise NotAProject("The archive holds too many files")
        if sum(i.file_size for i in infos) > MAX_TOTAL_BYTES:
            raise NotAProject("The archive is too large once unpacked")
        bad = [i.filename for i in infos if not _safe(i.filename)]
        if bad:
            raise NotAProject(f"The archive has a file outside its own folder: {bad[0]}")
        self.zf = zf
        self.by_name = {i.filename: i for i in infos if not i.is_dir()}

    def read(self, name: str, limit: int) -> bytes | None:
        info = self.by_name.get(name)
        if info is None:
            return None
        if info.file_size > limit:
            raise NotAProject(f"{name} is too large")
        return self.zf.read(info)


def _items(parent, path: str) -> list[Item]:
    out: list[Item] = []
    for el in parent.findall("BinderItem"):
        title = (el.findtext("Title") or "").strip() or "Untitled"
        here = f"{path}/{title}" if path else title
        item = Item(uuid=el.get("UUID") or el.get("ID") or "", type=el.get("Type") or "Text", title=title, path=here)
        kids = el.find("Children")
        if kids is not None:
            item.children = _items(kids, here)
        out.append(item)
    return out


def walk(items: list[Item]):
    for item in items:
        yield item
        yield from walk(item.children)


def read_project(data: bytes) -> Project:
    """The whole project, every document converted, or NotAProject saying why not."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as e:
        raise NotAProject("This is not a zip file") from e
    with zf:
        archive = _Archive(zf)
        binder_name = _binder_name(list(archive.by_name))
        if binder_name is None:
            raise NotAProject("The archive has no Scrivener project (.scrivx) in it")
        root = binder_name[: binder_name.rfind("/") + 1]
        names = [n for n in archive.by_name if n.startswith(root)]
        data_dir = f"{root}Files/Data/"
        if not any(n.startswith(data_dir) for n in names) and any(n.startswith(f"{root}Files/Docs/") for n in names):
            raise NotAProject("This is a Scrivener 2 project: open it in Scrivener 3 to update it, then zip it again")
        try:
            xml = ET.fromstring(archive.read(binder_name, MAX_BINDER_BYTES) or b"")
        except ET.ParseError as e:
            raise NotAProject("The project's binder could not be read") from e
        binder = xml.find("Binder")
        items = _items(binder, "") if binder is not None else []
        trash = {i.uuid for top in items if top.type == "TrashFolder" for i in walk([top])}
        jobs: list[tuple[Item, str, bytes]] = []
        for item in walk(items):
            if item.uuid in trash or not _UUID.match(item.uuid):
                continue
            folder = f"{data_dir}{item.uuid}/"
            for part in ("content.rtf", "notes.rtf"):
                raw = archive.read(folder + part, MAX_TEXT_BYTES)
                if raw:
                    jobs.append((item, part, raw))
            synopsis = archive.read(folder + "synopsis.txt", MAX_TEXT_BYTES)
            item.synopsis = _decode(synopsis).strip() if synopsis else ""
        comments = sum(1 for n in names if n.startswith(data_dir) and n.endswith("/content.comments"))
        shots = f"{root}Snapshots/"
        snapshots = len({n[len(shots) :].split("/")[0] for n in names if n.startswith(shots)})
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        converted = list(pool.map(lambda job: html_blocks(rtf_to_html(job[2])), jobs))
    for (item, part, _), blocks in zip(jobs, converted, strict=True):
        if part == "content.rtf":
            item.blocks = blocks
        else:
            item.notes = blocks_text(blocks)
    title = binder_name.rsplit("/", 1)[-1][: -len(".scrivx")]
    return Project(title=title, binder=items, comments=comments, snapshots=snapshots)
