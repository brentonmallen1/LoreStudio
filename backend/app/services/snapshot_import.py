"""A .lorestudio.zip brought in from outside: whatever it says, it lands only in the story
and account it is imported into (`claim_imported_state`)."""

from __future__ import annotations

from . import media_files


def claim_imported_state(state: dict, story_id: str, user_id: str) -> dict:
    """An imported .lorestudio.zip, made to belong to the story and account it goes into.

    The file can say anything: a row naming another story would be written into that story,
    and an image's stored path could name a file outside the uploads folder or in another
    book's. Every `story_id` and `user_id` in it becomes the target's, and an image whose path
    is not inside the target story's own folder keeps its row but loses its file.
    """

    def claim(value):
        if isinstance(value, list):
            return [claim(v) for v in value]
        if not isinstance(value, dict):
            return value
        out = {k: claim(v) for k, v in value.items()}
        if "story_id" in out:
            out["story_id"] = story_id
        if "user_id" in out:
            out["user_id"] = user_id
        return out

    claimed = claim(state)
    claimed.setdefault("story", {})["id"] = story_id
    for asset in claimed.get("media_assets", []):
        path = media_files.file_of(asset.get("stored_path"))
        own = media_files.file_of(story_id)
        if path is None or own is None or not path.is_relative_to(own):
            asset["stored_path"] = ""
    return claimed
