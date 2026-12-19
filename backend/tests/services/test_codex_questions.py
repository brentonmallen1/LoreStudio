"""
Exact questions from the graph (Connections › Ask the graph): no model, the same answer
every time, and only what the edges say.
"""

from datetime import UTC, datetime

import pytest

from app.models.character import Character
from app.models.codex import CodexEdge, CodexNode
from app.models.location import Location, ScenePresence, SceneSetting
from app.models.plot_thread import PlotThread, PlotThreadAppearance
from app.models.story import Story
from app.models.structure import StructureNode
from app.services import sample_titles, seed
from app.services.codex.questions import UnknownQuestion, ask
from app.services.codex.sync import sync_story


def _story(db, user):
    story = Story(title="Questions", user_id=user.id)
    db.add(story)
    db.flush()
    return story


def _scenes(db, story, *titles, **kw):
    chapter = StructureNode(story_id=story.id, title="Chapter 1", level=0, level_type="chapter", position=0)
    db.add(chapter)
    db.flush()
    nodes = [
        StructureNode(story_id=story.id, parent_id=chapter.id, title=t, level=1, level_type="scene", position=i, **kw)
        for i, t in enumerate(titles)
    ]
    db.add_all(nodes)
    db.flush()
    return nodes


def _people(db, story, *names):
    cast = [Character(story_id=story.id, name=n) for n in names]
    db.add_all(cast)
    db.flush()
    return cast


def _labels(answer):
    return [r.label for r in answer.rows]


def test_a_name_in_the_prose_is_named_but_never_puts_two_people_together(db_session, test_user):
    # Given Elena is the point of view of both scenes and Mara is only named in the second
    story = _story(db_session, test_user)
    elena, mara = _people(db_session, story, "Elena", "Mara")
    one, two = _scenes(db_session, story, "Arrival", "Letters", pov_character_id=elena.id)
    two.content = "<p>Elena read what Mara had written.</p>"
    db_session.commit()
    sync_story(story.id, db_session)

    # When the writer asks where Mara is, and where the two are together
    where = ask(story.id, db_session, "scenes-with", [mara.id])
    together = ask(story.id, db_session, "together", [elena.id, mara.id])

    # Then Mara is named in Letters, and they are never together
    assert [(r.label, r.detail, r.context) for r in where.rows] == [("Letters", "named only", "Chapter 1")]
    assert where.summary == "Named in 1 scene, but never there."
    assert together.rows == [] and together.summary == "They are never in a scene together."


def test_the_authors_answer_beats_the_derivation_and_absent_drops_the_scene(db_session, test_user):
    # Given both are in both scenes, and the author says Mara was absent from the second
    story = _story(db_session, test_user)
    elena, mara = _people(db_session, story, "Elena", "Mara")
    one, two = _scenes(db_session, story, "Arrival", "Letters", pov_character_id=elena.id)
    db_session.add_all(
        [
            ScenePresence(node_id=one.id, character_id=mara.id, role="participant"),
            ScenePresence(node_id=two.id, character_id=mara.id, role="absent"),
        ]
    )
    db_session.commit()
    sync_story(story.id, db_session)

    # When the writer asks where they are together
    answer = ask(story.id, db_session, "together", [elena.id, mara.id])

    # Then only the first scene counts, and it says whose point of view it is
    assert [(r.label, r.detail) for r in answer.rows] == [("Arrival", "Elena's point of view")]
    assert ask(story.id, db_session, "shares-scenes", [elena.id]).rows[0].detail == "1 scene together"
    assert [(r.label, r.detail) for r in ask(story.id, db_session, "scenes-with", [mara.id]).rows] == [
        ("Arrival", "takes part")
    ]


def test_an_unconfirmed_proposal_does_not_put_anyone_in_a_scene(db_session, test_user):
    # Given the model proposed Mara was in Arrival, and nobody has answered it
    story = _story(db_session, test_user)
    (mara,) = _people(db_session, story, "Mara")
    (one,) = _scenes(db_session, story, "Arrival")
    db_session.commit()
    sync_story(story.id, db_session)
    nodes = {n.ref_id: n for n in db_session.query(CodexNode).filter_by(story_id=story.id)}
    db_session.add(
        CodexEdge(
            story_id=story.id,
            src_id=nodes[mara.id].id,
            dst_id=nodes[one.id].id,
            kind="present_in",
            source="llm",
            props={"role": "participant"},
        )
    )
    db_session.commit()

    # Then she is in no scene until it is confirmed
    assert ask(story.id, db_session, "scenes-with", [mara.id]).rows == []
    edge = db_session.query(CodexEdge).filter_by(source="llm").one()
    edge.confirmed_at = datetime.now(UTC)
    db_session.commit()
    assert _labels(ask(story.id, db_session, "scenes-with", [mara.id])) == ["Arrival"]


def test_a_thread_goes_quiet_for_its_longest_run_between_two_scenes(db_session, test_user):
    # Given a thread that advances in scenes 1, 2 and 5 of six
    story = _story(db_session, test_user)
    scenes = _scenes(db_session, story, *(f"S{i}" for i in range(1, 7)))
    thread = PlotThread(story_id=story.id, name="The keeper")
    db_session.add(thread)
    db_session.flush()
    db_session.add_all(PlotThreadAppearance(thread_id=thread.id, node_id=scenes[i].id) for i in (0, 1, 4))
    db_session.commit()
    sync_story(story.id, db_session)

    # When the writer asks where it goes quiet
    answer = ask(story.id, db_session, "thread-quiet", [thread.id])

    # Then the quiet run is S3 and S4, between S2 and S5, not the tail after S5
    assert _labels(answer) == ["S3", "S4"]
    assert answer.summary.startswith("Quiet for 2 scenes, between “S2” and “S5”")


def test_a_thread_in_one_scene_has_no_gap(db_session, test_user):
    story = _story(db_session, test_user)
    (scene,) = _scenes(db_session, story, "S1")
    thread = PlotThread(story_id=story.id, name="The keeper")
    db_session.add(thread)
    db_session.flush()
    db_session.add(PlotThreadAppearance(thread_id=thread.id, node_id=scene.id))
    db_session.commit()
    sync_story(story.id, db_session)

    answer = ask(story.id, db_session, "thread-quiet", [thread.id])
    assert answer.rows == [] and "one scene" in answer.summary


def test_a_place_lists_the_scenes_set_there_in_reading_order(db_session, test_user):
    story = _story(db_session, test_user)
    first, second, third = _scenes(db_session, story, "A", "B", "C")
    place = Location(story_id=story.id, name="The Lighthouse")
    db_session.add(place)
    db_session.flush()
    db_session.add_all(
        [
            SceneSetting(node_id=third.id, location_id=place.id, role="flashback"),
            SceneSetting(node_id=first.id, location_id=place.id, role="primary"),
        ]
    )
    db_session.commit()
    sync_story(story.id, db_session)

    answer = ask(story.id, db_session, "set-in", [place.id])
    assert [(r.label, r.detail) for r in answer.rows] == [("A", "set here"), ("C", "in a flashback")]


def test_an_unbuilt_graph_and_a_bad_question_say_so(db_session, test_user):
    story = _story(db_session, test_user)
    (mara,) = _people(db_session, story, "Mara")
    db_session.commit()
    assert ask(story.id, db_session, "scenes-with", [mara.id]).synced is False
    with pytest.raises(UnknownQuestion):
        ask(story.id, db_session, "who-dunnit", [mara.id])
    with pytest.raises(UnknownQuestion):
        ask(story.id, db_session, "together", [mara.id])
    sync_story(story.id, db_session)
    assert "not in Connections" in ask(story.id, db_session, "scenes-with", ["missing"]).summary


def test_the_lighthouse_answers_every_question(db_session, monkeypatch):
    # Given the sample novel, built into Connections
    monkeypatch.setattr(seed, "engine", db_session.get_bind())
    seed.seed_structure_templates()
    seed.seed_beat_sheets()
    seed.seed_admin()
    seed.seed_demo_story()
    story = db_session.query(Story).filter(Story.title == sample_titles.NOVEL).one()
    sync_story(story.id, db_session)
    ref = {(n.kind, n.label): n.ref_id for n in db_session.query(CodexNode).filter_by(story_id=story.id)}
    eleanor, calder = ref["character", "Eleanor Vance"], ref["character", "The Visitor (Calder)"]

    def q(question, *refs):
        return ask(story.id, db_session, question, list(refs))

    # Then each question has something to show
    assert _labels(q("together", eleanor, calder)) == [
        "The Logbook",
        "The Gap",
        "Night Passage",
        "What Thomas Knew",
        "The Decision",
        "The Departure",
    ]
    assert [(r.label, r.detail) for r in q("shares-scenes", eleanor).rows] == [
        ("The Visitor (Calder)", "6 scenes together"),
        ("Margaret Holt", "1 scene together"),
    ]
    assert q("scenes-with", ref["character", "Thomas Vance"]).summary == "Named in 5 scenes, but never there."
    assert _labels(q("set-in", ref["location", "The Lighthouse"])) == ["The Light", "The Logbook", "The Gap"]
    assert _labels(q("set-in", ref["location", "Keeper's Cottage"])) == [
        "Knock at the Door",
        "Night Passage",
        "What Thomas Knew",
        "Margaret's Visit",
    ]
    assert _labels(q("thread-quiet", ref["thread", "The Missing Logs"])) == ["The Torn Edge", "Night Passage"]
