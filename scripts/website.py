#!/usr/bin/env python3
"""Builds the project's website (website/) into website/dist, which GitHub Pages serves.

The palettes, fonts and logo are copied from the app, so the site cannot drift from it. Each
page in website/pages starts with `name: value` lines (title, description), then a blank line,
then what goes inside website/layout.html. `<!--shot name | alt-->` becomes a picture of the
app in both its looks. A broken link, a missing file or anything loaded from another site
fails the build. Only the standard library is used, so the publishing job installs nothing.

    python3 scripts/website.py
"""

from __future__ import annotations

import re
import shutil
import sys
from html import escape
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "website"
DIST = SITE / "dist"
APP = ROOT / "frontend/src"
ADDRESS = "https://brentonmallen1.github.io/LoreStudio/"
THEMES = ("zen", "nord", "catppuccin", "gruvbox", "solarized", "dracula", "e-ink")
#: The fonts the site uses: family, style, weights, file.
FONTS = (
    ("DM Sans", "normal", "300 600", "dm-sans-normal-300-600-latin.woff2"),
    ("Merriweather", "normal", "300 400", "merriweather-normal-300-latin.woff2"),
    ("Merriweather", "italic", "300 400", "merriweather-italic-300-latin.woff2"),
    ("Courier Prime", "normal", "400", "courier-prime-normal-400-latin.woff2"),
    ("Courier Prime", "normal", "700", "courier-prime-normal-700-latin.woff2"),
)


def size(picture: Path) -> tuple[int, int]:
    """A lossy WebP's width and height, from its header, so a page holds the picture's place."""
    head = picture.read_bytes()[:30]
    if head[12:16] != b"VP8 ":
        raise ValueError(f"{picture.name} is not a lossy WebP")
    return int.from_bytes(head[26:28], "little") & 0x3FFF, int.from_bytes(head[28:30], "little") & 0x3FFF


def shot(match: re.Match[str]) -> str:
    """Both looks of one picture; the stylesheet shows the one that fits the page."""
    name, alt = match[1], escape(match[2], quote=True)
    out = ""
    for look in ("light", "dark"):
        width, height = size(SITE / f"img/{name}-{look}.webp")
        out += (
            f'<img class="in-{look}" src="img/{name}-{look}.webp" width="{width // 2}" height="{height // 2}"'
            f' alt="{alt}" loading="lazy">'
        )
    return out


def page(source: Path, layout: str, logo: str) -> str:
    """One finished page."""
    head, body = source.read_text().split("\n\n", 1)
    values = dict(line.split(": ", 1) for line in head.splitlines())
    name = source.name
    values |= {"address": ADDRESS + ("" if name == "index.html" else name), "site": ADDRESS, "logo": logo}
    html = layout.replace("{{body}}", re.sub(r"<!--shot (\S+) \| (.+?)-->", shot, body))
    html = re.sub(r"\{\{(\w+)\}\}", lambda m: values.get(m[1], ""), html)
    return html.replace(f'<a href="{name}"', f'<a href="{name}" aria-current="page"')


def build() -> None:
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(SITE / "img", DIST / "img")
    (DIST / "fonts").mkdir()
    css = ""
    for family, style, weight, file in FONTS:
        shutil.copy(APP / "fonts" / file, DIST / "fonts" / file)
        css += (
            f'@font-face{{font-family:"{family}";font-style:{style};font-weight:{weight};'
            f'font-display:swap;src:url(fonts/{file}) format("woff2")}}\n'
        )
    css += "".join((APP / f"themes/{theme}.css").read_text() for theme in THEMES)
    (DIST / "style.css").write_text(css + (SITE / "style.css").read_text())
    for script in SITE.glob("*.js"):
        shutil.copy(script, DIST)
    shutil.copy(ROOT / "frontend/public/favicon.svg", DIST)
    logo = (APP / "components/common/lorestudio-mark.svg").read_text()
    logo = re.sub(r"<style>.*?</style>|<title>.*?</title>", "", logo)
    logo = logo.replace('role="img" aria-label="LoreStudio"', 'aria-hidden="true"')
    layout = (SITE / "layout.html").read_text()
    for source in (SITE / "pages").glob("*.html"):
        (DIST / source.name).write_text(page(source, layout, logo))


class Links(HTMLParser):
    """What a page links to, what it loads, and the ids it offers."""

    def __init__(self, html: str) -> None:
        super().__init__()
        self.links: list[str] = []
        self.loads: list[str] = []
        self.ids: list[str] = []
        self.feed(html)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for name, value in attrs:
            if name == "id":
                self.ids.append(value or "")
            elif name == "src":
                self.loads.append(value or "")
            elif name == "href" and tag == "a":
                self.links.append(value or "")
            elif name == "href" and dict(attrs).get("rel") != "canonical":
                self.loads.append(value or "")
        if dict(attrs).get("property") == "og:image":
            self.loads.append((dict(attrs).get("content") or "").removeprefix(ADDRESS))


def problems() -> list[str]:
    """Everything a visitor would find broken."""
    pages = {p.name: Links(p.read_text()) for p in DIST.glob("*.html")}
    out = []
    for name, found in pages.items():
        out += [f"{name}: two elements have the id {i!r}" for i in set(found.ids) if found.ids.count(i) > 1]
        for url in found.loads:
            if re.match(r"(https?:)?//", url):
                out.append(f"{name}: loads {url} from another site")
            elif not (DIST / url).is_file():
                out.append(f"{name}: {url} is missing")
        for url in found.links:
            if re.match(r"https?://", url):
                continue
            target, _, anchor = url.partition("#")
            if (target or name) not in pages:
                out.append(f"{name}: links to {url}, which is not a page")
            elif anchor and anchor not in pages[target or name].ids:
                out.append(f"{name}: links to {url}, and that page has no such section")
    for url in re.findall(r"url\(([^)]+)\)", (DIST / "style.css").read_text()):
        if not url.startswith("data:") and not (DIST / url.strip("\"'")).is_file():
            out.append(f"style.css: {url} is missing")
    return out


def main() -> int:
    build()
    found = problems()
    print("\n".join(found) or f"Website built in {DIST.relative_to(ROOT)}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
