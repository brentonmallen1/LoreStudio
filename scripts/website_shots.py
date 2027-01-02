"""The website's pictures of the app, taken from the demo stories in light and dark.

Shares its servers with `scripts/screenshots.py`: a throwaway database, so nothing of yours is
read or written. Each picture is a crop of one page, at twice its size, so it stays readable
in a column. Run with `just website-shots`; it rewrites website/img/ and needs `cwebp`.
"""

import asyncio
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, NamedTuple

from playwright.async_api import Browser, async_playwright
from screenshots import PASSWORD, ROOT, WEB, call, start

OUT = ROOT / "website/img"
# Narrower than the README's pictures: the app fills its window, so its text comes out larger here.
WINDOW = (1180, 900)


class Shot(NamedTuple):
    """One picture: the page, the part of it to keep, and how the app is set up for it."""

    name: str
    path: str
    clip: tuple[int, int, int, int]  # x, y, width, height
    mode: str = "studio"
    window: tuple[int, int] = WINDOW
    click: str | None = None  # the label of a button to press before the picture


def scene_id(story_id: str, title: str, token: str) -> str:
    """A scene's id, by its title."""
    nodes = call(f"/stories/{story_id}/structure", token)
    queue: list[dict[str, Any]] = list(nodes if isinstance(nodes, list) else nodes["nodes"])
    while queue:
        node = queue.pop()
        if node["title"] == title:
            return node["id"]
        queue.extend(node.get("children") or [])
    raise LookupError(title)


def run_jobs(token: str, *paths: str) -> None:
    """Start local jobs and wait for them, so the pages that read them have something to show."""
    for path in paths:
        call(path, token, {})
    for _ in range(60):
        if all(j["status"] in ("done", "error", "cancelled") for j in call("/jobs", token)):
            return
        time.sleep(1)
    raise TimeoutError("the local jobs did not finish")


def shots(token: str) -> list[Shot]:
    """Every picture the site uses."""
    stories = {s["title"]: s["id"] for s in call("/stories", token)}
    novel = stories["Sample: Novel · The Last Lighthouse"]
    script = stories["Sample: Screenplay · The Last Lighthouse"]
    series = call("/series", token)[0]["id"]
    eleanor = next(c["id"] for c in call(f"/stories/{novel}/characters", token) if c["name"] == "Eleanor Vance")
    run_jobs(token, f"/stories/{novel}/findings/local-checks", f"/stories/{novel}/codex/sync")
    s, talk = f"/stories/{novel}", scene_id(novel, "The Departure", token)
    script_scene = scene_id(script, "Knock at the Door", token)
    # The pages that say "no AI involved" show Writer mode, where there is none to see.
    return [
        Shot(
            "dialogue", f"{s}/write/{talk}", (236, 100, 1138, 762), mode="writer", window=(1440, 900), click="Dialogue"
        ),
        Shot("outline", f"{s}/outline", (108, 212, 704, 660), click="Show moments"),
        Shot("freewrite", f"{s}/freewrite", (105, 195, 990, 470)),
        Shot("screenplay", f"/stories/{script}/write/{script_scene}", (270, 140, 640, 670)),
        Shot("character", f"{s}/lorebook/characters/{eleanor}", (530, 66, 844, 575), mode="writer", window=(1440, 900)),
        Shot("reader", f"{s}/promises/reader", (275, 225, 835, 565)),
        Shot("findings", f"{s}/findings", (112, 331, 995, 488), mode="writer"),
        Shot("numbers", f"{s}/numbers", (115, 535, 980, 335)),
        Shot("connections", f"{s}/lorebook/connections", (283, 186, 830, 412)),
        Shot("series", f"/series/{series}/plan", (268, 362, 904, 528), window=(1440, 900)),
        Shot("discoveries", f"{s}/discoveries", (112, 255, 995, 375)),
        Shot("editorial", f"{s}/findings", (112, 450, 995, 425)),
    ]


def prefs(look: str) -> dict[str, str]:
    """The account's choices for every picture: no first-visit help, dialogue colored by speaker."""
    return {
        "ls_color_mode": look,
        "ls_theme": "zen",
        "ls_rail_tour": "seen",
        "ls_tips": "off",
        "ls_speaker_colors": "on",
        "ls_hide_speaker_tags": "on",
    }


async def take(browser: Browser, shot: Shot, look: str, token: str, folder: Path) -> None:
    """Photograph one page in one look, and save its crop as WebP."""
    x, y, width, height = shot.clip
    ctx = await browser.new_context(
        viewport={"width": shot.window[0], "height": shot.window[1]},
        color_scheme=look,
        device_scale_factor=2,
        reduced_motion="reduce",
    )
    local = {"ls_token": token, "ls_panel_shown": "false"}
    await ctx.add_init_script(f"for (const [k, v] of Object.entries({json.dumps(local)})) localStorage.setItem(k, v)")
    page = await ctx.new_page()
    await page.goto(f"http://127.0.0.1:{WEB}{shot.path}")
    # Not "networkidle": the writing page keeps asking the server about jobs, so it never is.
    await page.locator("main").first.wait_for()
    await page.wait_for_timeout(3000)
    if shot.click:
        await page.get_by_role("button", name=shot.click).first.click()
        await page.mouse.move(600, 450)  # off the button, so its tooltip closes
        await page.wait_for_timeout(800)
    png = folder / f"{shot.name}-{look}.png"
    await page.screenshot(path=str(png), clip={"x": x, "y": y, "width": width, "height": height})
    await ctx.close()
    subprocess.run(["cwebp", "-quiet", "-q", "80", str(png), "-o", str(OUT / f"{png.stem}.webp")], check=True)


async def shoot(token: str, only: set[str] | None = None) -> None:
    """Take every picture, or just the ones named."""
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [s for s in shots(token) if not only or s.name in only]
    with tempfile.TemporaryDirectory() as folder:
        async with async_playwright() as p:
            browser = await p.chromium.launch(channel="chrome")
            limit = asyncio.Semaphore(2)

            async def one(shot: Shot, look: str) -> None:
                async with limit:
                    await take(browser, shot, look, token, Path(folder))

            # The mode and the look are on the account, which wins over the browser's copy: one
            # pass for each pair, or the pages would take each other's.
            for mode, look in sorted({(s.mode, look) for s in todo for look in ("light", "dark")}):
                settings = {"ui": {"mode": mode, "welcome": "done", "start_here": "done"}, "prefs": prefs(look)}
                call("/auth/me", token, {"settings": settings}, method="PATCH")
                await asyncio.gather(*(one(s, look) for s in todo if s.mode == mode))
            await browser.close()


async def share() -> None:
    """The picture shown where the site's link is shared: the top of the built home page."""
    subprocess.run([sys.executable, str(ROOT / "scripts/website.py")], check=False)  # it reports this picture missing
    with tempfile.TemporaryDirectory() as folder:
        png = Path(folder) / "share.png"
        async with async_playwright() as p:
            browser = await p.chromium.launch(channel="chrome")
            page = await browser.new_page(
                viewport={"width": 1200, "height": 630}, color_scheme="light", reduced_motion="reduce"
            )
            await page.goto((ROOT / "website/dist/index.html").as_uri())
            await page.evaluate("document.fonts.ready")
            await page.screenshot(path=str(png))
            await browser.close()
        subprocess.run(["cwebp", "-quiet", "-q", "86", str(png), "-o", str(OUT / "share.webp")], check=True)


def main() -> None:
    data = Path(tempfile.mkdtemp(prefix="lorestudio-site-"))
    procs: list[subprocess.Popen] = []
    try:
        start(data, procs)
        token = call("/auth/login", body={"username": "admin", "password": PASSWORD})["access_token"]
        asyncio.run(shoot(token))
        asyncio.run(share())
    finally:
        for proc in procs:
            proc.terminate()
        for proc in procs:
            proc.wait(timeout=20)
        shutil.rmtree(data, ignore_errors=True)


if __name__ == "__main__":
    main()
