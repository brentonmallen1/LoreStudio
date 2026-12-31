"""Embedding for search: a model trained with task prefixes gets them, a passage and a question
each their own, and every other model gets the words as they are."""

import pytest

from app.models.character import Character
from app.models.codex import CodexChunk
from app.models.story import Story
from app.models.structure import StructureNode
from app.services.codex import context, embeddings
from app.services.codex.index import build_chunks, embed_pending
from app.services.codex.search import search_by_meaning
from app.services.codex.sync import sync_story


@pytest.fixture
def sent(monkeypatch) -> list[str]:
    """Every text that reaches the model server."""
    texts: list[str] = []

    class Provider:
        async def embed(self, batch, *, model, base_url=None):
            texts.extend(batch)
            return [[1.0, 0.0] for _ in batch]

    monkeypatch.setattr(embeddings, "active_provider", Provider)
    return texts


def _story(db, user) -> tuple[Story, Character]:
    story = Story(title="Lighthouse", user_id=user.id)
    db.add(story)
    db.flush()
    elena = Character(story_id=story.id, name="Elena", role="protagonist")
    prose = "<p>" + "Elena climbed the stair to the lamp. " * 20 + "</p>"
    db.add_all(
        [
            elena,
            StructureNode(story_id=story.id, title="Arrival", level=0, level_type="scene", position=0, content=prose),
        ]
    )
    db.commit()
    sync_story(story.id, db)
    build_chunks(story.id, db)
    return story, elena


@pytest.mark.parametrize(
    "model",
    ["nomic-embed-text", "nomic-embed-text:latest", "nomic-ai/Nomic-Embed-Text-v1.5", "nomic-embed-text-v2-moe"],
)
async def test_a_nomic_model_gets_the_prefix_for_its_task(sent, model):
    await embeddings.embed_texts(["The lamp"], task="search_document", model=model)
    await embeddings.embed_texts(["Who lit it?"], task="search_query", model=model)
    assert sent == ["search_document: The lamp", "search_query: Who lit it?"]


@pytest.mark.parametrize("model", ["mxbai-embed-large", "text-embedding-3-small", "nomic-embed-code"])
async def test_any_other_model_gets_the_words_as_they_are(sent, model):
    await embeddings.embed_texts(["The lamp"], task="search_document", model=model)
    assert sent == ["The lamp"]


async def test_the_index_embeds_passages_and_every_search_embeds_a_question(sent, db_session, test_user):
    # Given an indexed story
    story, elena = _story(db_session, test_user)
    await embed_pending(story.id, db_session, model=embeddings.DEFAULT_EMBED_MODEL)
    assert sent and all(t.startswith("search_document: ") for t in sent)
    # And the stored passage is still the author's words
    assert not any("search_document" in c.text for c in db_session.query(CodexChunk))
    sent.clear()

    # When the writer searches, asks the assistant, and asks a character
    question = "Who lit the lamp?"
    await search_by_meaning(story.id, db_session, test_user, question)
    await context.retrieve_for(
        db_session, story.id, question, feature="scene-chat", seed_ref_ids=[], user=test_user, whole_story=True
    )
    scope = context.build_scope(elena, db_session, None, "all")
    await context._remembered_passages(elena, scope, question, db_session, test_user)

    # Then each is embedded as a question
    assert sent == [f"search_query: {question}"] * 3
