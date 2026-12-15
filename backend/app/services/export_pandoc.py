"""What pandoc is told for each export format, and the finishing a manuscript DOCX gets after.

- A title page comes from pandoc's own title block (title and author metadata) in DOCX, ODT,
  EPUB, HTML and Markdown, so the title is printed once and the author lands in the file's
  properties. A manuscript DOCX draws its own title page instead (`manuscript_builder`).
- An EPUB gets a contents page and its language.
- A manuscript DOCX's running header (scripts/manuscript-docx.py) is filled in with the
  author's surname and the title once pandoc has written it.
"""

from __future__ import annotations

import io
import zipfile
from html import escape

from ..models.story import Story


def about_words(words: int) -> str:
    """The word count a manuscript's title page gives: rounded, as editors expect it (to the
    nearest ten under a hundred, hundred under ten thousand, thousand above)."""
    step = 10 if words < 100 else 100 if words < 10_000 else 1_000
    rounded = max(step, round(words / step) * step) if words else 0
    return f"about {rounded:,} words"


def pandoc_args(story: Story, export_format: str, pandoc_format: str, *, title_page: bool) -> list[str]:
    """The metadata and options for one export, beyond input, output and format."""
    title = story.title or "Untitled"
    args: list[str] = []
    if export_format == "docx_manuscript" or (not title_page and pandoc_format != "epub"):
        args.append("--metadata=title:")  # no title block: none asked for, or the manuscript draws its own
        if pandoc_format == "html":
            args.append(f"--metadata=pagetitle:{title}")
    else:
        args.append(f"--metadata=title:{title}")
        if story.author_name:
            args.append(f"--metadata=author:{story.author_name}")
    if pandoc_format == "epub":
        args += ["--metadata=lang:en", "--toc", "--toc-depth=2"]
    return args


def fill_running_head(docx: bytes, story: Story) -> bytes:
    """The manuscript header's SURNAME / TITLE, written in for this story."""
    surname = (story.author_name or "").split()[-1] if (story.author_name or "").strip() else ""
    title = (story.title or "Untitled").upper()
    src = zipfile.ZipFile(io.BytesIO(docx))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename.startswith("word/header") and item.filename.endswith(".xml"):
                text = data.decode()
                text = text.replace("{{SURNAME}} / ", f"{escape(surname)} / " if surname else "")
                text = text.replace("{{TITLE}}", escape(title))
                data = text.encode()
            dst.writestr(item, data)
    return out.getvalue()
