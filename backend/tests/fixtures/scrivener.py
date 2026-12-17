"""A small Scrivener 3 project, made in the test as literal XML and RTF: the shape of a real one.

``make_project()`` zips it the way Finder does (the ``.scriv`` folder at the top), or with only
what is inside the folder (``wrapped=False``). ``extra`` adds files at the zip's top, such as a
hostile ``../../evil``.
"""

from __future__ import annotations

import io
import shutil
import zipfile

UUIDS = {
    "draft": "D0000000-0000-0000-0000-000000000001",
    "ch1": "C1000000-0000-0000-0000-000000000001",
    "arrival": "A1000000-0000-0000-0000-000000000001",
    "lamp": "A2000000-0000-0000-0000-000000000001",
    "ch2": "C2000000-0000-0000-0000-000000000001",
    "storm": "A3000000-0000-0000-0000-000000000001",
    "cover": "B0000000-0000-0000-0000-000000000001",
    "research": "E0000000-0000-0000-0000-000000000001",
    "lighthouses": "E1000000-0000-0000-0000-000000000001",
    "fresnel": "E2000000-0000-0000-0000-000000000001",
    "map": "E3000000-0000-0000-0000-000000000001",
    "characters": "F0000000-0000-0000-0000-000000000001",
    "elias": "F1000000-0000-0000-0000-000000000001",
    "places": "F2000000-0000-0000-0000-000000000001",
    "light": "F3000000-0000-0000-0000-000000000001",
    "notes": "F4000000-0000-0000-0000-000000000001",
    "ideas": "F5000000-0000-0000-0000-000000000001",
    "templates": "F6000000-0000-0000-0000-000000000001",
    "sketch": "F7000000-0000-0000-0000-000000000001",
    "trash": "F8000000-0000-0000-0000-000000000001",
    "old": "F9000000-0000-0000-0000-000000000001",
}


def item(key: str, kind: str, title: str, *children: str, uuid: str | None = None) -> str:
    kids = f"<Children>{''.join(children)}</Children>" if children else ""
    return (
        f'<BinderItem UUID="{uuid or UUIDS[key]}" Type="{kind}" Created="2024-01-01 10:00:00 +0000">'
        f"<Title>{title}</Title><MetaData><IncludeInCompile>Yes</IncludeInCompile></MetaData>{kids}</BinderItem>"
    )


BINDER = f"""<?xml version="1.0" encoding="UTF-8"?>
<ScrivenerProject Template="" Version="2.0" Identifier="X" Creator="SCRMAC-3.3">
<Binder>
{
    item(
        "draft",
        "DraftFolder",
        "Draft",
        item("ch1", "Folder", "Chapter One", item("arrival", "Text", "Arrival"), item("lamp", "Text", "The Lamp")),
        item("ch2", "Folder", "Chapter Two", item("storm", "Text", "Storm")),
        item("cover", "Image", "Cover"),
    )
}
{
    item(
        "research",
        "ResearchFolder",
        "Research",
        item("lighthouses", "Folder", "Lighthouses", item("fresnel", "Text", "Fresnel lenses")),
        item("map", "Image", "Map of the coast"),
    )
}
{item("characters", "Folder", "Characters", item("elias", "Text", "Elias Hale"))}
{item("places", "Folder", "Places", item("light", "Text", "The Light"))}
{item("notes", "Folder", "Notes", item("ideas", "Text", "Ideas"), item("", "Text", "Hostile", uuid="../../evil"))}
{item("templates", "Folder", "Template Sheets", item("sketch", "Text", "Character Sketch"))}
{item("trash", "TrashFolder", "Trash", item("old", "Text", "Old scene"))}
</Binder>
</ScrivenerProject>
"""


def rtf(*paras: str) -> str:
    """Paragraphs as Scrivener writes them: Cocoa RTF, each ending in a backslash and a newline."""
    head = (
        "{\\rtf1\\ansi\\ansicpg1252\\cocoartf2709\n"
        "\\cocoatextscaling0\\cocoaplatform0{\\fonttbl\\f0\\fnil\\fcharset0 Georgia;}\n"
        "{\\colortbl;\\red255\\green255\\blue255;}\n"
        "\\pard\\tx560\\fi720\\pardirnatural\\partightenfactor0\n\n\\f0\\fs24 \\cf0 "
    )
    return head + "\\\n".join(paras) + "}"


CONTENT = {
    "arrival": rtf("The keeper climbed the stairs.", "He lit the lamp \\i slowly\\i0 ."),
    "lamp": rtf("The lamp turned all night."),
    "storm": rtf("The storm came in from the west."),
    "fresnel": rtf("A Fresnel lens bends the light into a beam."),
    "elias": rtf("Role in story: the keeper.", "Forty years on the rock."),
    "light": rtf("A white tower on a black rock."),
    "ideas": rtf("Maybe a shipwreck in act two."),
    "sketch": rtf("Name:", "Role:"),
    "old": rtf("A scene that was cut."),
}
SYNOPSES = {"ch1": "The keeper arrives.", "arrival": "He comes to the light.", "elias": "The keeper."}
NOTES = {"arrival": rtf("Check the tide tables.")}


def files(prefix: str = "") -> dict[str, bytes]:
    out: dict[str, bytes] = {f"{prefix}The Keeper.scrivx": BINDER.encode()}
    data = f"{prefix}Files/Data"
    for key, text in CONTENT.items():
        out[f"{data}/{UUIDS[key]}/content.rtf"] = text.encode()
    for key, text in SYNOPSES.items():
        out[f"{data}/{UUIDS[key]}/synopsis.txt"] = text.encode()
    for key, text in NOTES.items():
        out[f"{data}/{UUIDS[key]}/notes.rtf"] = text.encode()
    out[f"{data}/{UUIDS['lamp']}/content.comments"] = b"<Comments/>"
    out[f"{data}/{UUIDS['cover']}/content.jpg"] = b"\xff\xd8\xff\xe0"
    out[f"{prefix}Snapshots/{UUIDS['storm']}.snapshots/2024.rtf"] = rtf("An older storm.").encode()
    return out


def make_project(*, wrapped: bool = True, extra: dict[str, bytes] | None = None) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in {**files("The Keeper.scriv/" if wrapped else ""), **(extra or {})}.items():
            zf.writestr(name, data)
    return buf.getvalue()


def pandoc_available() -> bool:
    return shutil.which("pandoc") is not None
