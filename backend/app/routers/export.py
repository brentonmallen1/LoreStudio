"""
Manuscript & Export endpoints.

GET  /stories/{id}/manuscript  — structured sections for in-app reading
GET  /stories/{id}/script-layout — a screenplay's printed pages, line by line, for the preview
POST /stories/{id}/export       — pandoc / weasyprint file download; a screenplay's own formats
                                  (screenplay PDF, Fountain, Final Draft) from services/script_export
GET  /characters/{id}/sheet     — a character's printed sheet, as a PDF
"""

import asyncio
import dataclasses
import os
import tempfile
from datetime import date
from pathlib import Path
from urllib.parse import quote

import weasyprint
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth.dependencies import get_current_user
from ..database import get_db
from ..models.character import Character
from ..models.story import Story
from ..models.user import User
from ..schemas.character_sheet import PaperSize, SheetPart
from ..services import character_sheet
from ..services.export_pandoc import fill_running_head, pandoc_args
from ..services.manuscript_builder import build_manuscript_html, get_manuscript_sections, place_images, strip_figures
from ..services.script_export import SCRIPT_FORMATS, ScriptOptions, build_script, export_script
from ..services.script_pdf import layout
from ..services.story_format import is_script
from ..services.text_utils import html_to_paragraphs
from ..services.writing_days import writing_day

router = APIRouter()

ASSETS_DIR = Path(__file__).parent.parent / "assets"

# format key → (pandoc format, mime type, file extension)
EXPORT_FORMATS: dict[str, tuple[str, str, str]] = {
    "docx": ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    "docx_manuscript": ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    "epub": ("epub", "application/epub+zip", "epub"),
    "markdown": ("markdown", "text/markdown; charset=utf-8", "md"),
    "html": ("html", "text/html; charset=utf-8", "html"),
    "odt": ("odt", "application/vnd.oasis.opendocument.text", "odt"),
    "pdf": ("pdf", "application/pdf", "pdf"),
    "txt": ("txt", "text/plain; charset=utf-8", "txt"),
}

# PDF layout key → CSS override injected into the document <style> tag
PDF_LAYOUTS: dict[str, str] = {
    "default": "",
    "novel": """
        body { font-family: "Georgia", serif; font-size: 12pt; line-height: 1.6;
               margin: 2.5cm 3cm; max-width: none; }
        p { text-indent: 1.5em; margin: 0; }
        h1, h2, h3 { font-family: "Georgia", serif; font-weight: normal; }
    """,
    "manuscript": """
        body { font-family: "Courier New", Courier, monospace; font-size: 12pt;
               line-height: 2; margin: 2.54cm; max-width: none; }
        p { margin: 0; text-indent: 0; }
        h1, h2, h3 { font-family: "Courier New", Courier, monospace; }
    """,
    "compact": """
        body { font-family: "Helvetica Neue", Arial, sans-serif; font-size: 10pt;
               line-height: 1.4; margin: 1.5cm 2cm; max-width: none; }
        p { margin: 0.3em 0; }
    """,
    "dark": """
        body { font-family: "Georgia", serif; font-size: 12pt; line-height: 1.6;
               background: #1a1a1a; color: #e0d8c8; margin: 2cm 3cm; max-width: none; }
        h1, h2, h3 { color: #c8a96e; }
    """,
}


class ExportOptions(BaseModel):
    format: str
    include_headers: bool = True
    include_scene_titles: bool = False
    title_page: bool = True
    scene_break: str = "* * *"
    status_filter: list[str] | None = None
    pdf_layout: str = "default"
    #: A screenplay's export (doc 25): numbered scenes, bold headings, page size, automatic (CONT'D).
    scene_numbers: bool = False
    bold_headings: bool = False
    page_size: str = "letter"
    auto_contd: bool = True


def _build_plain_text(
    story: Story,
    sections,
    *,
    include_headers: bool,
    include_scene_titles: bool,
    title_page: bool,
    scene_break: str,
) -> str:
    """Build a plain-text manuscript from sections for submission systems."""
    lines: list[str] = []

    if title_page:
        lines.append((story.title or "Untitled").upper())
        if story.author_name:
            lines.append(f"by {story.author_name}")
        lines.append("")
        lines.append("")

    prev_was_leaf = False
    for section in sections:
        if section.is_leaf:
            if prev_was_leaf and scene_break:
                lines.append("")
                lines.append(scene_break)
                lines.append("")
            elif prev_was_leaf:
                lines.append("")

            if include_scene_titles:
                lines.append(section.heading.upper())
                lines.append("")

            if section.content:
                # Convert TipTap HTML paragraphs to double-newline separated text
                paras = html_to_paragraphs(section.content)
                for p in paras:
                    lines.append(p)
                lines.append("")

            prev_was_leaf = True
        else:
            if include_headers:
                lines.append("")
                lines.append(section.heading.upper())
                lines.append("")
            prev_was_leaf = False

    return "\n".join(lines).strip()


def _inject_pdf_layout(html: str, layout_key: str) -> str:
    """Inject per-layout CSS into the HTML <head> before weasyprint renders."""
    css = PDF_LAYOUTS.get(layout_key, "")
    if not css:
        return html
    style_block = f"<style>{css}</style>"
    # Insert before </head> if present, else prepend
    if "</head>" in html:
        return html.replace("</head>", f"{style_block}\n</head>", 1)
    return style_block + "\n" + html


def _script_export(story: Story, sections, options: ExportOptions, safe_title: str) -> Response:
    """A screenplay in its own layout: the paginated PDF, Fountain or Final Draft (doc 25, P3)."""
    if not is_script(story):
        raise HTTPException(status_code=400, detail="Only a screenplay exports in script formats")
    mime_type, ext = SCRIPT_FORMATS[options.format]
    script = ScriptOptions(
        title_page=options.title_page,
        scene_numbers=options.scene_numbers,
        bold_headings=options.bold_headings,
        page_size=options.page_size,
        auto_contd=options.auto_contd,
    )
    try:
        content = export_script(story, sections, options.format, script)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Export failed: {e}") from e
    return Response(
        content=content,
        media_type=mime_type,
        headers={"Content-Disposition": f'attachment; filename="{safe_title}.{ext}"'},
    )


def _safe_name(name: str | None, fallback: str) -> str:
    """A title or a name as part of a file's name."""
    return "".join(c if c.isalnum() or c in "- _" else "_" for c in name or "").strip("_") or fallback


def _get_story(story_id: str, db: Session, user: User) -> Story:
    story = db.query(Story).filter(Story.id == story_id, Story.user_id == user.id).first()
    if not story:
        raise HTTPException(status_code=404, detail="Story not found")
    return story


@router.get("/stories/{story_id}/manuscript")
def get_manuscript(
    story_id: str,
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return the full ordered section list for in-app manuscript rendering.

    status_filter: comma-separated statuses to include, e.g. "revised,final".
                   Omit to include all scenes.
    """
    story = _get_story(story_id, db, current_user)

    sf = [s.strip() for s in status_filter.split(",")] if status_filter else None
    sections = get_manuscript_sections(story, db, status_filter=sf)

    total_words = sum(s.word_count for s in sections if s.is_leaf)

    return {
        "title": story.title,
        "total_words": total_words,
        "sections": [
            {
                "id": s.id,
                "heading": s.heading,
                "level": s.level,
                "is_leaf": s.is_leaf,
                "content": s.content,
                "word_count": s.word_count,
                "status": s.status,
            }
            for s in sections
        ],
    }


@router.get("/stories/{story_id}/script-layout")
def get_script_layout(
    story_id: str,
    status_filter: str | None = None,
    title_page: bool = True,
    scene_numbers: bool = False,
    bold_headings: bool = False,
    page_size: str = "letter",
    auto_contd: bool = True,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """A screenplay's pages exactly as the PDF prints them (doc 25, P3): what you see is what
    exports, because both come from `script_pdf.layout`."""
    story = _get_story(story_id, db, current_user)
    if not is_script(story):
        raise HTTPException(status_code=400, detail="Only a screenplay has script pages")
    sf = [s.strip() for s in status_filter.split(",")] if status_filter else None
    doc = build_script(story, get_manuscript_sections(story, db, status_filter=sf), auto_contd=auto_contd)
    options = ScriptOptions(
        title_page=title_page, scene_numbers=scene_numbers, bold_headings=bold_headings, page_size=page_size
    )
    return dataclasses.asdict(layout(doc, options))


@router.post("/stories/{story_id}/export")
async def export_story(
    story_id: str,
    options: ExportOptions,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Convert the manuscript to the requested format via pandoc and return as a download."""
    if options.format not in EXPORT_FORMATS and options.format not in SCRIPT_FORMATS:
        raise HTTPException(status_code=400, detail=f"Unsupported format: {options.format}")

    story = _get_story(story_id, db, current_user)
    sections = get_manuscript_sections(story, db, status_filter=options.status_filter)

    if not any(s.is_leaf for s in sections):
        raise HTTPException(status_code=422, detail="No scenes to export (check status filter)")

    safe_title = _safe_name(story.title, "manuscript")

    if options.format in SCRIPT_FORMATS:
        return _script_export(story, sections, options, safe_title)

    _, mime_type, ext = EXPORT_FORMATS[options.format]
    filename = f"{safe_title}.{ext}"

    # Plain text: no pandoc or weasyprint needed
    if options.format == "txt":
        text_content = _build_plain_text(
            story,
            sections,
            include_headers=options.include_headers,
            include_scene_titles=options.include_scene_titles,
            title_page=options.title_page,
            scene_break=options.scene_break,
        )
        return Response(
            content=text_content.encode("utf-8"),
            media_type=mime_type,
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    manuscript = options.format == "docx_manuscript"
    html_content = build_manuscript_html(
        story,
        sections,
        include_headers=options.include_headers,
        include_scene_titles=options.include_scene_titles,
        # PDF and a manuscript draw their own title page; pandoc's title block does it elsewhere.
        title_page=options.title_page and (options.format == "pdf" or manuscript),
        scene_break=options.scene_break,
        manuscript=manuscript,
    )

    # PDF: use weasyprint directly
    if options.format == "pdf":
        html_for_pdf = _inject_pdf_layout(place_images(html_content, story, db, as_uri=True), options.pdf_layout)
        try:
            # Drawn beside the server, which keeps answering (autosaves too) meanwhile.
            pdf_bytes = await asyncio.to_thread(lambda: weasyprint.HTML(string=html_for_pdf).write_pdf())
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"PDF export failed: {e}")
        return Response(
            content=pdf_bytes,
            media_type=mime_type,
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # All other formats: pandoc
    pandoc_fmt = EXPORT_FORMATS[options.format][0]

    input_fd, input_path = tempfile.mkstemp(suffix=".html")
    output_fd, output_path = tempfile.mkstemp(suffix=f".{ext}")
    try:
        # Markdown keeps text only: a path on this server means nothing to whoever opens it.
        with os.fdopen(input_fd, "w", encoding="utf-8") as f:
            f.write(
                place_images(html_content, story, db, as_uri=False)
                if pandoc_fmt != "markdown"
                else strip_figures(html_content)
            )
        os.close(output_fd)

        cmd = [
            "pandoc",
            "--from",
            "html",
            "--to",
            pandoc_fmt,
            "--output",
            output_path,
            "--standalone",
            input_path,
        ]

        if pandoc_fmt == "html":
            cmd.append("--embed-resources")  # images inside the file, not paths on this server

        if manuscript:
            ref_doc = ASSETS_DIR / "manuscript_standard.docx"
            if ref_doc.exists():
                cmd += ["--reference-doc", str(ref_doc)]

        cmd += pandoc_args(story, options.format, pandoc_fmt, title_page=options.title_page)

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await proc.communicate()

        if proc.returncode != 0:
            raise HTTPException(
                status_code=500,
                detail=f"Export failed: {stderr.decode()[:500]}",
            )

        with open(output_path, "rb") as f:
            content = f.read()
        if manuscript:
            content = fill_running_head(content, story)

        return Response(
            content=content,
            media_type=mime_type,
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    finally:
        if os.path.exists(input_path):
            os.unlink(input_path)
        if os.path.exists(output_path):
            os.unlink(output_path)


@router.get("/characters/{character_id}/sheet")
def get_character_sheet(
    character_id: str,
    parts: list[SheetPart] = Query(default=[]),
    page_size: PaperSize = "letter",
    today: date = Depends(writing_day),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    """The character's printed sheet, with the parts asked for."""
    character = (
        db.query(Character)
        .join(Story, Story.id == Character.story_id)
        .filter(Character.id == character_id, Story.user_id == current_user.id)
        .first()
    )
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    portrait = character_sheet.portrait_path(db, character)
    page = character_sheet.render_html(
        character_sheet.build_sheet(character, parts),
        page_size=page_size,
        today=today,
        portrait=portrait.as_uri() if portrait else "",
    )
    filename = f"{_safe_name(character.name, 'Character')} - character sheet.pdf"
    return Response(
        content=character_sheet.render_pdf(page),
        media_type="application/pdf",
        headers={
            # A header is latin-1, so a name such as Nguyễn only fits in the encoded form.
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}",
            "Cache-Control": "no-store",
        },
    )
