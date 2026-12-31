"""
Search by meaning (Connections, Studio mode): the Codex index searched from a box.

It is the vector search the Assistant's retrieval uses, over the whole index, with no walk
first: the writer is looking, not asking a question about one scene. It needs the
embedding model, so it counts as AI; when the model cannot be reached it says so and
returns nothing rather than failing.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from ...models.codex import CodexChunk, CodexNode
from ...models.structure import StructureNode
from ...models.user import User
from .embeddings import embed_base_url_for, embed_model_for, embed_texts, search

logger = logging.getLogger(__name__)

#: Where a passage came from, said the way the Lorebook says it.
FROM_PHRASES = {
    "scene": "The prose of",
    "character": "The Lorebook entry for",
    "location": "The Lorebook entry for",
    "thread": "The thread",
    "twist": "The twist",
    "trope": "The trope",
    "fact": "What the reader learns:",
    "culture": "The culture",
    "system": "The world system",
    "note": "A note:",
    "research": "Your research:",
    "era": "Your story's history:",
    "event": "Your story's history:",
    "calendar": "The calendar",
}


@dataclass
class Result:
    kind: str
    ref_id: str
    label: str
    text: str
    why: str
    score: float
    #: A note's or a scene's place, so a result links to the scene it belongs to.
    scene_id: str | None = None


@dataclass
class SearchOut:
    results: list[Result] = field(default_factory=list)
    #: Passages with a vector from the chosen model: none means there is nothing to search.
    indexed: int = 0
    #: False when the embedding model could not be reached.
    available: bool = True
    model: str = ""


def _why(node: CodexNode, chapter: str) -> str:
    where = f"{FROM_PHRASES.get(node.kind, 'From')} “{node.label}”"
    return f"{where}, in {chapter}" if chapter else where


async def search_by_meaning(story_id: str, db: Session, user: User | None, query: str, limit: int = 10) -> SearchOut:
    """The passages closest in meaning to `query`, best first, each saying where it is from."""
    model = embed_model_for(user)
    out = SearchOut(model=model)
    out.indexed = (
        db.query(CodexChunk)
        .filter(CodexChunk.story_id == story_id, CodexChunk.embed_model == model, CodexChunk.embedding.is_not(None))
        .count()
    )
    if not query.strip() or not out.indexed:
        return out
    try:
        vectors = await embed_texts([query], task="search_query", model=model, base_url=embed_base_url_for(user))
    except Exception as exc:
        logger.info("Search by meaning skipped (%s)", exc)
        out.available = False
        return out
    if not vectors:
        return out
    hits = search(db, story_id, vectors[0], limit=limit, model=model)
    nodes = {n.id: n for n in db.query(CodexNode).filter(CodexNode.id.in_([h.node_id for h in hits]))}
    scene_refs = [n.ref_id for n in nodes.values() if n.kind == "scene"]
    chapters = {
        s.id: parent.title
        for s, parent in (
            (s, db.get(StructureNode, s.parent_id))
            for s in db.query(StructureNode).filter(StructureNode.id.in_(scene_refs))
            if s.parent_id
        )
        if parent is not None
    }
    for hit in hits:
        node = nodes.get(hit.node_id)
        if node is None:
            continue
        scene_id = node.ref_id if node.kind == "scene" else (node.props or {}).get("scene_id")
        out.results.append(
            Result(
                kind=node.kind,
                ref_id=node.ref_id,
                label=node.label,
                text=hit.text,
                why=_why(node, chapters.get(node.ref_id, "")),
                score=round(hit.score, 4),
                scene_id=scene_id,
            )
        )
    return out
