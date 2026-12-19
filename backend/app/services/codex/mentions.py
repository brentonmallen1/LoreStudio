"""
Resolving and rendering @-mentions (doc 11 P6).

The assembler decides what a feature is told on its own (`context.py`). This adds what
the author pointed at: each ref becomes a short dict the packet carries under
`mentioned`, and one section every prompt builder appends. Unknown ids, ids from another
story and duplicates are dropped rather than refused: a stale chip should not fail a send.
"""

import re

from sqlalchemy.orm import Session

from ...models.character import Character
from ...models.location import Location
from ...models.plot_thread import PlotThread
from ...models.structure import StructureNode
from ...models.twist import Twist
from ...schemas.mentions import MentionedRef
from ..worldbuilding_context import _location_to_dict
from .presence import known_as, name_patterns

MENTION_PROSE_LIMIT = 600

SECTION_HEADING = "## Also in mind (the author @mentioned these)"

_LABELS = {
    "role": "Role",
    "personality": "Personality",
    "motivation": "Motivation",
    "arc_notes": "Arc",
    "narrative_intent": "Author's plan",
    "type": "Type",
    "description": "Description",
    "atmosphere": "Atmosphere",
    "significance": "Significance",
    "history": "History",
    "synopsis": "Synopsis",
    "purpose": "Why it's here",
    "status": "Status",
    "mice_type": "MICE kind",
    "the_truth": "The truth",
    "the_misdirection": "What the reader is led to believe",
    "revealed_in": "Revealed in",
    "clues": "Clues",
    "prose_preview": "Opens",
}


def _character(c: Character) -> dict:
    item: dict = {"kind": "character", "id": c.id, "name": c.name, "role": c.role}
    for key in ("personality", "motivation", "arc_notes"):
        if getattr(c, key):
            item[key] = getattr(c, key)
    if c.narrative_intent and not c.narrative_intent_hidden:
        item["narrative_intent"] = c.narrative_intent
    return item


def _location(loc: Location) -> dict:
    item = _location_to_dict(loc)
    item.pop("celestial", None)
    return {"kind": "location", "id": loc.id, **item}


def _scene(node: StructureNode) -> dict:
    item: dict = {"kind": "scene", "id": node.id, "name": node.title, "level_type": node.level_type}
    for key in ("synopsis", "purpose"):
        if getattr(node, key):
            item[key] = getattr(node, key)
    if node.content:
        item["prose_preview"] = node.content[:MENTION_PROSE_LIMIT] + (
            "…" if len(node.content) > MENTION_PROSE_LIMIT else ""
        )
    return item


def _thread(t: PlotThread) -> dict:
    item: dict = {"kind": "thread", "id": t.id, "name": t.name, "status": t.status}
    for key in ("description", "mice_type"):
        if getattr(t, key, None):
            item[key] = getattr(t, key)
    return item


def _twist(tw: Twist, db: Session) -> dict:
    """A twist as the author planned it (doc 18 C8): the truth, the cover, its clues."""
    item: dict = {"kind": "twist", "id": tw.id, "name": tw.name, "status": tw.status, "type": tw.twist_type}
    for key in ("the_truth", "the_misdirection"):
        if getattr(tw, key):
            item[key] = getattr(tw, key)
    if tw.revealed_at_node_id and (node := db.get(StructureNode, tw.revealed_at_node_id)):
        item["revealed_in"] = node.title
    clues = [
        f"{c.text} ({'toward the truth' if c.points_to == 'truth' else 'away from it'})" for c in tw.clues if c.text
    ]
    if clues:
        item["clues"] = "; ".join(clues)
    return item


def _resolve_one(story_id: str, ref: MentionedRef, db: Session) -> dict | None:
    if ref.kind == "character":
        c = db.get(Character, ref.id)
        return _character(c) if c and c.story_id == story_id else None
    if ref.kind == "location":
        loc = db.get(Location, ref.id)
        return _location(loc) if loc and loc.story_id == story_id else None
    if ref.kind == "scene":
        node = db.get(StructureNode, ref.id)
        return _scene(node) if node and node.story_id == story_id else None
    if ref.kind == "twist":
        tw = db.get(Twist, ref.id)
        return _twist(tw, db) if tw and tw.story_id == story_id else None
    t = db.get(PlotThread, ref.id)
    return _thread(t) if t and t.story_id == story_id else None


def resolve_mentions(story_id: str, refs: list[MentionedRef] | None, db: Session) -> list[dict]:
    """The refs that exist in this story, in the order the author mentioned them, once each."""
    items: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for ref in refs or []:
        if (ref.kind, ref.id) in seen:
            continue
        seen.add((ref.kind, ref.id))
        item = _resolve_one(story_id, ref, db)
        if item is not None:
            items.append(item)
    return items


def without(
    items: list[dict], *, names_by_kind: dict[str, set[str]] | None = None, node_id: str | None = None
) -> list[dict]:
    """
    The mentions the automatic selection did not already cover.

    A character the prose @mentions is in the packet under `characters_in_scene`; naming
    them again would tell the model the same thing twice and show the author a mention
    that did nothing. The scene being written is never a mention of itself either.
    """
    names_by_kind = names_by_kind or {}
    kept = []
    for item in items:
        if item["kind"] == "scene" and item["id"] == node_id:
            continue
        if item["name"].lower() in {n.lower() for n in names_by_kind.get(item["kind"], set())}:
            continue
        kept.append(item)
    return kept


def render_mentions(items: list[dict] | None) -> str:
    """The prompt section, or "" when nothing was mentioned. Starts on a new line."""
    if not items:
        return ""
    lines = ["", SECTION_HEADING]
    for item in items:
        lines.append(f"\n### {item['name']} ({item['kind']})")
        for key, label in _LABELS.items():
            value = item.get(key)
            if value:
                lines.append(f"{label}: {value}")
    return "\n" + "\n".join(lines)


def named_in(story_id: str, text: str, db: Session) -> list[str]:
    """
    Row ids of the characters, places and threads a question names without an @.

    "What does Thomas know about the Ardent?" names Thomas as surely as a chip would, so
    the walk starts from him too. Characters match by the presence rule (a name, other name
    or short form only they go by); a place or thread by its whole name, in any case.
    """
    if not text.strip():
        return []
    cast = db.query(Character).filter(Character.story_id == story_id).all()
    patterns = name_patterns({c.id: known_as(c) for c in cast})
    found = [c.id for c in cast if any(p.search(text) for p in patterns[c.id])]
    for model in (Location, PlotThread):
        for row in db.query(model).filter(model.story_id == story_id):
            name = " ".join((row.name or "").split())
            if name and re.search(rf"(?<!\w){re.escape(name)}(?!\w)", text, re.IGNORECASE):
                found.append(row.id)
    return found
