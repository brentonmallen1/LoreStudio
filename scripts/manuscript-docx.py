#!/usr/bin/env python3
"""Build backend/app/assets/manuscript_standard.docx: the reference document pandoc styles a
"Manuscript (DOCX)" export with.

Standard manuscript format, as agents and editors ask for it: 12 pt Times New Roman,
double-spaced, 1-inch margins on US Letter, a half-inch first-line indent and no space between
paragraphs, each chapter on a new page, a centered "#" between scenes, and a running header
at the top right of every page but the first: SURNAME / TITLE / page. The header here holds
`{{SURNAME}}` and `{{TITLE}}`; the export fills them in for each story (routers/export.py).

Starts from pandoc's own reference.docx and replaces whole parts of it, so a newer pandoc's
defaults are kept where this script says nothing. Every replacement must match once or the
script stops, rather than build a document missing a piece.

    python3 scripts/manuscript-docx.py      # needs pandoc on PATH
"""

from __future__ import annotations

import re
import subprocess
import sys
import zipfile
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "backend" / "app" / "assets" / "manuscript_standard.docx"

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
FONT = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman" />'
#: Twentieths of a point: 1440 an inch, 720 half an inch; line 480 is double spacing.
DOUBLE = '<w:spacing w:before="0" w:after="0" w:line="480" w:lineRule="auto" />'

DOC_DEFAULTS = f"""<w:docDefaults>
    <w:rPrDefault><w:rPr>{FONT}<w:sz w:val="24" /><w:szCs w:val="24" /><w:lang w:val="en-US" /></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr>{DOUBLE}</w:pPr></w:pPrDefault>
  </w:docDefaults>"""


def para_style(style_id: str, name: str, ppr: str = "", rpr: str = "", based: str = "Normal", extra: str = "") -> str:
    return (
        f'<w:style w:type="paragraph" w:customStyle="1" w:styleId="{style_id}">'
        f'<w:name w:val="{name}" /><w:basedOn w:val="{based}" />{extra}<w:qFormat />'
        f"<w:pPr>{ppr}</w:pPr><w:rPr>{FONT}<w:color w:val=\"000000\" />{rpr}</w:rPr></w:style>"
    )


def heading(level: int, page_break: bool) -> str:
    return (
        f'<w:style w:type="paragraph" w:styleId="Heading{level}"><w:name w:val="heading {level}" />'
        '<w:basedOn w:val="Normal" /><w:next w:val="FirstParagraph" /><w:uiPriority w:val="9" /><w:qFormat />'
        f"<w:pPr><w:keepNext />{'<w:pageBreakBefore />' if page_break else ''}"
        f'<w:spacing w:before="0" w:after="480" w:line="480" w:lineRule="auto" /><w:jc w:val="center" />'
        f'<w:outlineLvl w:val="{level - 1}" /></w:pPr>'
        f'<w:rPr>{FONT}<w:b w:val="0" /><w:color w:val="000000" /><w:sz w:val="24" /><w:szCs w:val="24" /></w:rPr></w:style>'
    )


STYLES = {
    "Normal": '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal" /><w:qFormat />'
    f"<w:pPr>{DOUBLE}</w:pPr><w:rPr>{FONT}<w:sz w:val=\"24\" /><w:szCs w:val=\"24\" /></w:rPr></w:style>",
    "BodyText": '<w:style w:type="paragraph" w:styleId="BodyText"><w:name w:val="Body Text" /><w:basedOn w:val="Normal" />'
    f'<w:qFormat /><w:pPr>{DOUBLE}<w:ind w:firstLine="720" /></w:pPr></w:style>',
    "FirstParagraph": '<w:style w:type="paragraph" w:customStyle="1" w:styleId="FirstParagraph">'
    '<w:name w:val="First Paragraph" /><w:basedOn w:val="BodyText" /><w:next w:val="BodyText" /><w:qFormat />'
    '<w:pPr><w:ind w:firstLine="720" /></w:pPr></w:style>',
    "Title": '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title" /><w:basedOn w:val="Normal" />'
    '<w:next w:val="Author" /><w:qFormat /><w:pPr><w:spacing w:before="4320" w:after="0" w:line="480" w:lineRule="auto" />'
    f'<w:jc w:val="center" /></w:pPr><w:rPr>{FONT}<w:caps /><w:color w:val="000000" /><w:sz w:val="24" /><w:szCs w:val="24" /></w:rPr></w:style>',
    "Author": para_style("Author", "Author", '<w:jc w:val="center" />', "", extra='<w:next w:val="BodyText" />'),
    "Heading1": heading(1, True),
    "Heading2": heading(2, True),
    "Heading3": heading(3, False),
}

NEW_STYLES = [
    para_style("SceneBreak", "Scene Break", '<w:jc w:val="center" />'),
    para_style("WordCount", "Word Count", '<w:jc w:val="right" />'),
]

HEADER = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="{W}" xmlns:r="{R}">
  <w:p>
    <w:pPr><w:jc w:val="right" /><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto" /></w:pPr>
    <w:r><w:rPr>{FONT}<w:sz w:val="24" /></w:rPr><w:t xml:space="preserve">{{{{SURNAME}}}} / {{{{TITLE}}}} / </w:t></w:r>
    <w:r><w:rPr>{FONT}<w:sz w:val="24" /></w:rPr><w:fldChar w:fldCharType="begin" /></w:r>
    <w:r><w:rPr>{FONT}<w:sz w:val="24" /></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:rPr>{FONT}<w:sz w:val="24" /></w:rPr><w:fldChar w:fldCharType="separate" /></w:r>
    <w:r><w:rPr>{FONT}<w:sz w:val="24" /></w:rPr><w:t>1</w:t></w:r>
    <w:r><w:rPr>{FONT}<w:sz w:val="24" /></w:rPr><w:fldChar w:fldCharType="end" /></w:r>
  </w:p>
</w:hdr>
"""

#: US Letter, 1-inch margins, the header half an inch down; the first page (the title page)
#: has its own header, left empty.
SECT_PR = (
    '<w:sectPr><w:headerReference w:type="default" r:id="rIdLsHeader" />'
    '<w:footnotePr><w:numRestart w:val="eachSect" /></w:footnotePr>'
    '<w:pgSz w:w="12240" w:h="15840" />'
    '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0" />'
    "<w:titlePg /></w:sectPr>"
)


def once(pattern: str, text: str, new: str, what: str) -> str:
    out, n = re.subn(pattern, lambda _m: new, text, flags=re.S)
    if n != 1:
        sys.exit(f"manuscript-docx: expected one {what}, found {n}")
    return out


def main() -> None:
    base = subprocess.run(
        ["pandoc", "--print-default-data-file", "reference.docx"], check=True, capture_output=True
    ).stdout
    with zipfile.ZipFile(__import__("io").BytesIO(base)) as zf:
        parts = {name: zf.read(name) for name in zf.namelist()}

    styles = parts["word/styles.xml"].decode()
    styles = once(r"<w:docDefaults>.*?</w:docDefaults>", styles, DOC_DEFAULTS, "docDefaults")
    for style_id, block in STYLES.items():
        styles = once(rf'<w:style [^>]*w:styleId="{style_id}"[^>]*>.*?</w:style>', styles, block, f"{style_id} style")
    styles = once(r"</w:styles>\s*$", styles, "".join(NEW_STYLES) + "</w:styles>", "end of styles")
    parts["word/styles.xml"] = styles.encode()

    document = parts["word/document.xml"].decode()
    document = once(r"<w:sectPr>.*?</w:sectPr>", document, SECT_PR, "section properties")
    parts["word/document.xml"] = document.encode()

    rels = parts["word/_rels/document.xml.rels"].decode()
    rels = once(
        r"</Relationships>\s*$",
        rels,
        '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header"'
        ' Id="rIdLsHeader" Target="header1.xml" /></Relationships>',
        "end of relationships",
    )
    parts["word/_rels/document.xml.rels"] = rels.encode()

    types = parts["[Content_Types].xml"].decode()
    types = once(
        r"</Types>\s*$",
        types,
        '<Override PartName="/word/header1.xml"'
        ' ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml" /></Types>',
        "end of content types",
    )
    parts["[Content_Types].xml"] = types.encode()
    parts["word/header1.xml"] = HEADER.encode()

    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in parts.items():
            zf.writestr(name, data)
    print(f"wrote {OUT.relative_to(Path.cwd()) if OUT.is_relative_to(Path.cwd()) else OUT}")


if __name__ == "__main__":
    main()
