"""
Manuscript builder — assembles the StructureNode tree into a readable HTML document
suitable for pandoc conversion or direct in-browser rendering.

Content is stored as TipTap HTML so we use --from html for pandoc input.
"""

import re
from dataclasses import dataclass
from html import escape

from sqlalchemy.orm import Session

from ..models.story import Story
from ..models.structure import StructureNode
from .export_pandoc import about_words
from .prose_html import Edit, apply_edits, paragraphs
from .prose_syntax import reader_cuts

#: A margin note's mark in the prose (doc 15): <span data-note-id="…" class="note-anchor">.
#: Only the opening tag is rewritten, so a mark holding other spans keeps its nesting.
_NOTE_OPEN = re.compile(r"<span\b[^>]*\bdata-note-id=[^>]*>")


def _clean_mentions(html: str) -> str:
    """The prose as the reader gets it: the editor's syntax read by the shared grammar
    (`prose_syntax`, the rules the editor uses) and cut from the HTML, markup kept.

    [[Setting Name]] -> Setting Name
    "dialogue"<Name>, a curly or single-quoted line, a space before <Name> -> the line alone
    @CharacterName   -> CharacterName
    <span data-note-id=... class=note-anchor> -> <span>
    """
    edits = [Edit(p, start, end, keep) for p in paragraphs(html) for start, end, keep in reader_cuts(p.text)]
    html, _ = apply_edits(html, edits)
    # Margin notes mark their passage with a span; the reader gets the passage alone.
    html = _NOTE_OPEN.sub("<span>", html)
    return html


#: The editor's inline image (InlineImageExtension.ts): an empty <figure> naming its asset.
_FIGURE = re.compile(r"<figure\b([^>]*)>.*?</figure>", re.S)
_ATTR = re.compile(r"""\s(data-asset-id|data-alt|data-width)\s*=\s*["']([^"']*)["']""")


def place_images(html: str, story: Story, db: Session, *, as_uri: bool) -> str:
    """Each inline image made a real <img> on its file, for pandoc (a path) or WeasyPrint (a
    file:// URI). Only this story's own images, on files inside the uploads folder; any other
    figure is left out of the book, as it was before images were placed at all."""
    from ..models.media import StoryAsset  # local: the builder is also used without media
    from .media_files import file_of

    def one(m: re.Match) -> str:
        attrs = dict(_ATTR.findall(m.group(1)))
        asset = db.get(StoryAsset, attrs.get("data-asset-id", ""))
        if asset is None or asset.story_id != story.id or not asset.mime_type.startswith("image/"):
            return ""
        path = file_of(asset.stored_path)
        if path is None or not path.is_file():
            return ""
        src = path.as_uri() if as_uri else str(path)
        alt = escape(attrs.get("data-alt") or asset.alt_text or "")
        width = attrs.get("data-width", "100%")
        style = f' style="max-width:{escape(width)}"' if re.fullmatch(r"\d{1,3}%|\d{1,4}px", width) else ""
        return f'<figure><img src="{escape(src)}" alt="{alt}"{style}/></figure>'

    return _FIGURE.sub(one, html)


def strip_figures(html: str) -> str:
    """The prose without its inline images, for a format that carries text only."""
    return _FIGURE.sub("", html)


@dataclass
class ManuscriptSection:
    id: str
    heading: str
    level: int  # heading depth: 1=root act, 2=chapter, 3=scene…
    is_leaf: bool
    content: str | None  # TipTap HTML, or None for container nodes
    word_count: int
    status: str


def _walk_tree(
    nodes: list[StructureNode],
    children_map: dict[str, list[StructureNode]],
    heading_level: int,
    sections: list[ManuscriptSection],
    status_filter: list[str] | None,
) -> None:
    for node in sorted(nodes, key=lambda n: n.position):
        kids = children_map.get(node.id, [])
        is_leaf = len(kids) == 0

        if is_leaf:
            if status_filter and node.status not in status_filter:
                continue
            sections.append(
                ManuscriptSection(
                    id=node.id,
                    heading=node.title or "Untitled",
                    level=heading_level,
                    is_leaf=True,
                    content=_clean_mentions(node.content or ""),
                    word_count=node.word_count or 0,
                    status=node.status or "draft",
                )
            )
        else:
            sections.append(
                ManuscriptSection(
                    id=node.id,
                    heading=node.title or "Untitled",
                    level=heading_level,
                    is_leaf=False,
                    content=None,
                    word_count=0,
                    status="",
                )
            )
            _walk_tree(kids, children_map, heading_level + 1, sections, status_filter)


def get_manuscript_sections(
    story: Story,
    db: Session,
    status_filter: list[str] | None = None,
) -> list[ManuscriptSection]:
    """Return ordered sections (headings + leaf scenes) for the full manuscript."""
    all_nodes = db.query(StructureNode).filter(StructureNode.story_id == story.id).all()

    children_map: dict[str, list[StructureNode]] = {}
    roots: list[StructureNode] = []
    for n in all_nodes:
        if n.parent_id:
            children_map.setdefault(n.parent_id, []).append(n)
        else:
            roots.append(n)

    sections: list[ManuscriptSection] = []
    _walk_tree(
        sorted(roots, key=lambda n: n.position),
        children_map,
        heading_level=1,
        sections=sections,
        status_filter=status_filter,
    )
    return sections


def build_manuscript_html(
    story: Story,
    sections: list[ManuscriptSection],
    *,
    include_headers: bool = True,
    include_scene_titles: bool = False,
    title_page: bool = True,
    scene_break: str = "* * *",
    manuscript: bool = False,
) -> str:
    """
    Build a complete HTML document from manuscript sections.

    Pandoc converts this with --from html to docx/epub/odt/markdown/html.
    Scene breaks are rendered as centered paragraphs so pandoc preserves them
    as text (rather than converting <hr> to a rule, which loses the character).
    """
    parts: list[str] = []

    title_text = escape(story.title or "Untitled")

    parts.append(
        f'<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>{title_text}</title></head>\n<body>\n'
    )

    # A manuscript (DOCX) draws its own title page in the reference document's styles: the
    # word count at the top right, the title halfway down, the byline. Anywhere else pandoc's
    # title block or the PDF's own title stands in; see services/export_pandoc.py.
    if title_page and manuscript:
        words = sum(s.word_count for s in sections if s.is_leaf)
        parts.append(f'<div custom-style="Word Count"><p>{about_words(words)}</p></div>\n')
        parts.append(f'<div custom-style="Title"><p>{title_text}</p></div>\n')
        if story.author_name:
            parts.append(f'<div custom-style="Author"><p>by {escape(story.author_name)}</p></div>\n')
    elif title_page:
        parts.append(f'<h1 class="title">{title_text}</h1>\n')
        if story.author_name:
            parts.append(f'<p class="author" style="text-align:center">by {escape(story.author_name)}</p>\n')

    prev_was_leaf = False

    for section in sections:
        if section.is_leaf:
            # Scene break between consecutive scenes
            if prev_was_leaf:
                break_text = escape(scene_break)
                if manuscript:
                    parts.append(f'<div custom-style="Scene Break"><p>{break_text}</p></div>\n')
                else:
                    parts.append(f'<p style="text-align:center" class="scene-break">{break_text}</p>\n')

            if include_scene_titles:
                h = min(section.level + 1, 6)
                parts.append(f"<h{h}>{escape(section.heading)}</h{h}>\n")

            if section.content:
                parts.append(section.content)
                parts.append("\n")

            prev_was_leaf = True
        else:
            if include_headers:
                h = min(section.level, 6)
                parts.append(f"\n<h{h}>{escape(section.heading)}</h{h}>\n")
            prev_was_leaf = False

    parts.append("\n</body>\n</html>")
    return "".join(parts)
