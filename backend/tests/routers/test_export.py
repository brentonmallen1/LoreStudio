"""Export contract tests. Pandoc-based formats run only where pandoc is installed."""

import shutil

import pytest


def _story_with_scenes(client):
    sid = client.post("/api/stories", json={"title": "Lamp Light"}).json()["id"]
    client.patch(f"/api/stories/{sid}", json={"author_name": "R. Keeper"})
    ch = client.post(
        f"/api/stories/{sid}/structure", json={"title": "Chapter One", "level": 0, "level_type": "chapter"}
    ).json()
    for i, title in enumerate(["The Lamp", "The Storm"]):
        client.post(
            f"/api/stories/{sid}/structure",
            json={
                "title": title,
                "parent_id": ch["id"],
                "level": 1,
                "level_type": "scene",
                "position": i,
                "content": f"<p>Scene {title} text.</p>",
            },
        )
    return sid


def test_txt_export_has_title_byline_and_every_scene(client):
    sid = _story_with_scenes(client)
    r = client.post(f"/api/stories/{sid}/export", json={"format": "txt", "include_scene_titles": True})
    assert r.status_code == 200, r.text
    body = r.content.decode()
    assert body.startswith("LAMP LIGHT")
    assert "by R. Keeper" in body
    assert "Scene The Lamp text." in body and "Scene The Storm text." in body
    assert r.headers["content-disposition"].endswith('.txt"')


def test_manuscript_sections_endpoint(client):
    sid = _story_with_scenes(client)
    r = client.get(f"/api/stories/{sid}/manuscript")
    assert r.status_code == 200
    titles = (
        [s["heading"] for s in r.json()["sections"]] if isinstance(r.json(), dict) else [s["heading"] for s in r.json()]
    )
    assert "The Lamp" in titles and "The Storm" in titles


def test_unknown_format_rejected(client):
    sid = _story_with_scenes(client)
    assert client.post(f"/api/stories/{sid}/export", json={"format": "wordperfect"}).status_code == 400


#: A 1x1 PNG: enough for pandoc to embed and for a zip to hold.
_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)


@pytest.fixture
def uploads(tmp_path, monkeypatch):
    from app.services import media_files

    monkeypatch.setattr(media_files, "UPLOADS_DIR", tmp_path)
    return tmp_path


def _story_with_a_picture(client, figure_asset: str | None = None) -> str:
    sid = client.post("/api/stories", json={"title": "Lamp Light"}).json()["id"]
    up = client.post(f"/api/stories/{sid}/media/upload", files={"file": ("lamp.png", _PNG, "image/png")})
    assert up.status_code == 201, up.text
    asset = figure_asset or up.json()["id"]
    client.post(
        f"/api/stories/{sid}/structure",
        json={
            "title": "The Lamp",
            "level": 0,
            "level_type": "scene",
            "content": f'<p>Before.</p><figure data-asset-id="{asset}" data-alt="The lamp" data-width="100%"'
            ' class="inline-image-node"></figure><p>After.</p>',
        },
    )
    return sid


def test_a_scenes_picture_is_placed_from_its_own_story(client, db_session, uploads):
    from app.models.story import Story
    from app.services.manuscript_builder import place_images

    sid = _story_with_a_picture(client)
    story = db_session.get(Story, sid)
    html = f'<figure data-asset-id="{story.assets[0].id}" data-alt="The lamp"></figure>'

    placed = place_images(html, story, db_session, as_uri=False)

    assert '<img src="' in placed and 'alt="The lamp"' in placed
    assert str(uploads) in placed


def test_a_picture_from_another_story_is_left_out(client, db_session, uploads):
    from app.models.story import Story
    from app.services.manuscript_builder import place_images

    other = _story_with_a_picture(client)
    theirs = db_session.get(Story, other).assets[0].id
    sid = _story_with_a_picture(client, figure_asset=theirs)
    story = db_session.get(Story, sid)

    placed = place_images(f'<p>A</p><figure data-asset-id="{theirs}"></figure><p>B</p>', story, db_session, as_uri=True)

    assert "<img" not in placed and "<figure" not in placed
    assert "<p>A</p>" in placed and "<p>B</p>" in placed


@pytest.mark.skipif(shutil.which("pandoc") is None, reason="pandoc not installed")
@pytest.mark.parametrize(("fmt", "media"), [("docx", "word/media/"), ("epub", "media/")])
def test_a_scenes_picture_reaches_the_book(client, uploads, fmt, media):
    import io
    import zipfile

    sid = _story_with_a_picture(client)

    r = client.post(f"/api/stories/{sid}/export", json={"format": fmt})

    assert r.status_code == 200, r.text
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert any(media in n for n in names), names


@pytest.mark.skipif(shutil.which("pandoc") is None, reason="pandoc not installed")
@pytest.mark.parametrize("fmt", ["docx", "epub", "markdown", "html", "odt"])
def test_pandoc_formats_round_trip(client, fmt):
    sid = _story_with_scenes(client)
    r = client.post(f"/api/stories/{sid}/export", json={"format": fmt, "include_scene_titles": True})
    assert r.status_code == 200, r.text
    assert len(r.content) > 100
    if fmt in ("markdown", "html"):
        text = r.content.decode()
        assert "The Lamp" in text and "The Storm" in text and "R. Keeper" in text


def _zip_text(content: bytes, name: str) -> str:
    import io
    import zipfile

    return zipfile.ZipFile(io.BytesIO(content)).read(name).decode()


def _words_in(xml: str) -> str:
    import re

    return " ".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", xml))


@pytest.mark.skipif(shutil.which("pandoc") is None, reason="pandoc not installed")
def test_a_docx_has_its_title_once_and_its_author_in_the_properties(client):
    sid = _story_with_scenes(client)

    r = client.post(f"/api/stories/{sid}/export", json={"format": "docx"})

    assert r.status_code == 200, r.text
    text = _words_in(_zip_text(r.content, "word/document.xml"))
    assert text.count("Lamp Light") == 1
    assert "<dc:creator>R. Keeper</dc:creator>" in _zip_text(r.content, "docProps/core.xml")


@pytest.mark.skipif(shutil.which("pandoc") is None, reason="pandoc not installed")
def test_a_manuscript_docx_is_in_standard_manuscript_format(client):
    sid = _story_with_scenes(client)

    r = client.post(f"/api/stories/{sid}/export", json={"format": "docx_manuscript", "scene_break": "#"})

    assert r.status_code == 200, r.text
    header = _zip_text(r.content, "word/header1.xml")
    assert "Keeper / LAMP LIGHT / " in header and " PAGE " in header and "{{" not in header
    document = _zip_text(r.content, "word/document.xml")
    text = _words_in(document)
    assert text.startswith("about 10 words") and text.count("Lamp Light") == 1 and "by R. Keeper" in text
    assert 'w:val="SceneBreak"' in document and 'w:val="WordCount"' in document and "<w:titlePg" in document
    assert 'w:line="480"' in _zip_text(r.content, "word/styles.xml")


@pytest.mark.skipif(shutil.which("pandoc") is None, reason="pandoc not installed")
def test_an_epub_carries_its_author_and_a_contents_page(client):
    import io
    import zipfile

    sid = _story_with_scenes(client)

    r = client.post(f"/api/stories/{sid}/export", json={"format": "epub", "include_scene_titles": True})

    assert r.status_code == 200, r.text
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    opf = _zip_text(r.content, next(n for n in names if n.endswith(".opf")))
    assert "R. Keeper" in opf and "Lamp Light" in opf
    nav = _zip_text(r.content, next(n for n in names if n.endswith("nav.xhtml")))
    assert "Chapter One" in nav
    assert any(n.endswith("nav.xhtml") for n in names)


@pytest.mark.parametrize(
    ("words", "said"), [(7, "about 10 words"), (3528, "about 3,500 words"), (87_421, "about 87,000 words")]
)
def test_a_manuscript_rounds_its_word_count_as_editors_expect(words, said):
    from app.services.export_pandoc import about_words

    assert about_words(words) == said
