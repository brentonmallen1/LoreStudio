def test_scene_excerpts_are_words_not_markup(client, db_session, test_user):
    """doc 13 P7: the palette showed "…noon.</p><p>Eleanor noted…"."""
    from app.models.story import Story
    from app.models.structure import StructureNode

    story = Story(user_id=test_user.id, title="Excerpts")
    db_session.add(story)
    db_session.flush()
    db_session.add(
        StructureNode(
            story_id=story.id, title="The Light", level=0, level_type="scene", position=0,
            content="<p>The barometer had been falling since noon.</p><p>Eleanor noted it in the log.</p>",
        )
    )  # fmt: skip
    db_session.commit()

    scenes = [r for r in client.get("/api/search", params={"q": "Eleanor"}).json() if r["type"] == "scene"]

    assert scenes and "<" not in scenes[0]["excerpt"]
    assert "Eleanor noted it" in scenes[0]["excerpt"]


def _story(db_session, test_user, title="Search"):
    from app.models.story import Story

    story = Story(user_id=test_user.id, title=title)
    db_session.add(story)
    db_session.flush()
    return story


def _found(client, q: str, kind: str) -> list[dict]:
    return [r for r in client.get("/api/search", params={"q": q}).json() if r["type"] == kind]


def test_places_are_found(client, db_session, test_user):
    from app.models.location import Location

    story = _story(db_session, test_user)
    db_session.add(Location(story_id=story.id, name="Harrow Island", description="Gulls and granite."))
    db_session.commit()

    places = _found(client, "granite", "place")

    assert [p["title"] for p in places] == ["Harrow Island"]
    assert places[0]["story_id"] == story.id
    assert "granite" in places[0]["excerpt"]


def test_notes_are_found_with_the_scene_they_belong_to(client, db_session, test_user):
    from app.models.note import Note
    from app.models.structure import StructureNode

    story = _story(db_session, test_user)
    scene = StructureNode(story_id=story.id, title="The Light", level=0, level_type="scene", position=0, content="")
    db_session.add(scene)
    db_session.flush()
    db_session.add(Note(story_id=story.id, content="Check the tide tables for March.", node_id=scene.id))
    db_session.add(Note(story_id=story.id, content="Tide imagery across the book?", kind="question"))
    db_session.commit()

    notes = _found(client, "tide", "note")

    assert len(notes) == 2
    tied = next(n for n in notes if n["node_id"])
    assert tied["node_id"] == scene.id and "tide tables" in tied["excerpt"]


def test_research_is_found(client, db_session, test_user):
    from app.models.compendium import CompendiumEntry

    story = _story(db_session, test_user)
    db_session.add(
        CompendiumEntry(story_id=story.id, title="Fresnel lenses", entry_type="note", content="Rings of glass prisms.")
    )
    db_session.commit()

    assert [r["title"] for r in _found(client, "prisms", "research")] == ["Fresnel lenses"]


def test_search_reaches_only_your_own_stories(client, db_session, test_user):
    import uuid

    from app.models.location import Location
    from app.models.note import Note
    from app.models.story import Story
    from app.models.user import User

    other = User(id=str(uuid.uuid4()), username="other", password_hash="x", display_name="Other", settings={})
    db_session.add(other)
    theirs = Story(user_id=other.id, title="Theirs")
    db_session.add(theirs)
    db_session.flush()
    db_session.add(Location(story_id=theirs.id, name="Secret Cove"))
    db_session.add(Note(story_id=theirs.id, content="Secret plans"))
    _story(db_session, test_user)
    db_session.commit()

    assert client.get("/api/search", params={"q": "Secret"}).json() == []
