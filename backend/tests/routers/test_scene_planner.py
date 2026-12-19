"""The scene planner is a conversation: each plan is kept in the Chronicle and continued there."""

import json

from app.models.chat_message import ChatMessage
from app.models.chat_session import ChatSession
from app.models.story import Story
from app.models.structure import StructureNode

PLAN = {"synopsis": "The keeper finds the lamp dark.", "entry_state": "Calm", "key_events": ["Lamp fails"]}


def _scene(db, user):
    story = Story(title="Lighthouse", user_id=user.id)
    db.add(story)
    db.flush()
    node = StructureNode(story_id=story.id, title="The Lamp Room", level=0, level_type="scene", position=0)
    db.add(node)
    db.commit()
    return story, node


def _plan(client, story, node_id, text, session_id=None):
    return client.post(
        f"/api/stories/{story.id}/scene-plan",
        json={"node_id": node_id, "messages": [{"role": "user", "content": text}], "chronicle_session_id": session_id},
    )


def test_a_plan_is_kept_as_a_scene_plan_conversation(client, db_session, test_user, mock_ai_gateway):
    # Given a scene and a model that answers with a plan
    story, node = _scene(db_session, test_user)
    mock_ai_gateway(structured_data=PLAN)

    # When the author asks for a plan
    response = _plan(client, story, node.id, "Help me plan this scene.")

    # Then the plan comes back with the conversation it was kept in, on this scene
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["data"] == PLAN
    session = db_session.query(ChatSession).filter(ChatSession.id == body["chronicle_session_id"]).one()
    assert (session.context_type, session.context_id, session.context_label) == ("scene-plan", node.id, "The Lamp Room")
    messages = db_session.query(ChatMessage).filter(ChatMessage.session_id == session.id).all()
    assert [(m.role, m.content) for m in messages] == [
        ("user", "Help me plan this scene."),
        ("assistant", json.dumps(PLAN)),
    ]


def test_a_follow_up_continues_the_same_conversation(client, db_session, test_user, mock_ai_gateway):
    # Given a plan already asked for
    story, node = _scene(db_session, test_user)
    mock_ai_gateway(structured_data=PLAN)
    first = _plan(client, story, node.id, "Help me plan this scene.").json()["chronicle_session_id"]

    # When the author asks a follow-up in it
    second = _plan(client, story, node.id, "Give me an alternative.", session_id=first).json()

    # Then it is the same conversation, four messages long
    assert second["chronicle_session_id"] == first
    assert db_session.query(ChatSession).count() == 1
    assert db_session.query(ChatMessage).filter(ChatMessage.session_id == first).count() == 4


def test_a_failed_plan_keeps_the_raw_answer(client, db_session, test_user, mock_ai_gateway):
    # Given a model whose answer is not a plan
    story, node = _scene(db_session, test_user)
    mock_ai_gateway(should_fail=True, error_message="not json")

    # When the author asks for a plan
    body = _plan(client, story, node.id, "Help me plan this scene.").json()

    # Then the Chronicle keeps what the model said
    last = db_session.query(ChatMessage).filter(ChatMessage.session_id == body["chronicle_session_id"]).all()[-1]
    assert (last.role, last.content) == ("assistant", "not json")


def test_a_scene_from_another_story_is_not_found(client, db_session, test_user, mock_ai_gateway):
    # Given two stories
    story, _ = _scene(db_session, test_user)
    _, other = _scene(db_session, test_user)
    mock_ai_gateway(structured_data=PLAN)

    # When a plan is asked for a scene of the other story
    response = _plan(client, story, other.id, "Help me plan this scene.")

    # Then nothing is planned or kept
    assert response.status_code == 404
    assert db_session.query(ChatSession).count() == 0


def test_the_plan_prompt_can_be_inspected(client, db_session, test_user):
    # Given a scene
    story, node = _scene(db_session, test_user)

    # When the author opens what the planner is sent
    response = client.post(
        "/api/llm/prompt-preview", json={"context_type": "scene-plan", "story_id": story.id, "node_id": node.id}
    )

    # Then it is the planner's prompt for this scene
    assert response.status_code == 200, response.text
    assert 'Scene to plan: "The Lamp Room"' in response.json()["system_prompt"]


def test_the_plan_prompt_needs_a_scene_of_the_story(client, db_session, test_user):
    # Given two stories
    story, _ = _scene(db_session, test_user)
    _, other = _scene(db_session, test_user)

    # When a preview names no scene, or another story's scene
    missing = client.post("/api/llm/prompt-preview", json={"context_type": "scene-plan", "story_id": story.id})
    foreign = client.post(
        "/api/llm/prompt-preview", json={"context_type": "scene-plan", "story_id": story.id, "node_id": other.id}
    )

    # Then neither is shown
    assert (missing.status_code, foreign.status_code) == (400, 404)
