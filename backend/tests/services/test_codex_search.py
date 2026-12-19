"""Search by meaning (Connections, Studio): the whole index, best first, each passage saying
where it is from, and quiet when the embedding model is not there."""

from app.models.codex import CodexChunk, CodexNode
from app.models.note import Note
from app.models.story import Story
from app.models.structure import StructureNode
from app.services.codex import search as search_module
from app.services.codex.embeddings import pack
from app.services.codex.search import search_by_meaning
from app.services.codex.sync import sync_story

MODEL = "test-embed"


def _story(db, user):
    story = Story(title="Lighthouse", user_id=user.id)
    db.add(story)
    db.flush()
    chapter = StructureNode(story_id=story.id, title="Chapter 1", level=0, level_type="chapter", position=0)
    db.add(chapter)
    db.flush()
    scene = StructureNode(
        story_id=story.id, parent_id=chapter.id, title="The Gap", level=1, level_type="scene", position=0
    )
    db.add(scene)
    db.flush()
    db.add(Note(story_id=story.id, node_id=scene.id, content="Who removed the log entries?"))
    db.commit()
    sync_story(story.id, db)
    nodes = {n.kind: n for n in db.query(CodexNode).filter(CodexNode.story_id == story.id)}
    for kind, vector in (("scene", [1.0, 0.0]), ("note", [0.6, 0.8])):
        db.add(
            CodexChunk(
                story_id=story.id,
                node_id=nodes[kind].id,
                chunk_index=0,
                text=f"{kind} passage",
                token_count=2,
                embedding=pack(vector),
                embed_model=MODEL,
                dim=2,
            )
        )
    db.commit()
    return story, scene


def _embedding(monkeypatch, result):
    async def fake(texts, **_):
        if isinstance(result, Exception):
            raise result
        return [result for _ in texts]

    monkeypatch.setattr(search_module, "embed_texts", fake)
    monkeypatch.setattr(search_module, "embed_model_for", lambda user: MODEL)


async def test_results_come_best_first_and_say_where_they_are_from(db_session, test_user, monkeypatch):
    # Given a scene passage and a note in that scene
    story, scene = _story(db_session, test_user)
    _embedding(monkeypatch, [1.0, 0.0])

    # When the writer searches
    out = await search_by_meaning(story.id, db_session, test_user, "missing pages")

    # Then the closer passage leads, each says where it is from, and both lead to the scene
    assert out.available and out.indexed == 2
    assert [(r.kind, r.text, r.why) for r in out.results] == [
        ("scene", "scene passage", "The prose of “The Gap”, in Chapter 1"),
        ("note", "note passage", "A note: “Who removed the log entries?”"),
    ]
    assert [r.scene_id for r in out.results] == [scene.id, scene.id]


async def test_an_unreachable_embedding_model_returns_nothing_quietly(db_session, test_user, monkeypatch):
    story, _ = _story(db_session, test_user)
    _embedding(monkeypatch, ConnectionError("refused"))
    out = await search_by_meaning(story.id, db_session, test_user, "missing pages")
    assert out.available is False and out.results == []


async def test_nothing_indexed_with_this_model_is_said_before_any_call(db_session, test_user, monkeypatch):
    story, _ = _story(db_session, test_user)
    _embedding(monkeypatch, ConnectionError("must not be called"))
    monkeypatch.setattr(search_module, "embed_model_for", lambda user: "another-model")
    out = await search_by_meaning(story.id, db_session, test_user, "missing pages")
    assert (out.indexed, out.available, out.results) == (0, True, [])
