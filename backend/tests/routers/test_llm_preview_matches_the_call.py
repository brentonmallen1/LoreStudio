"""
What the author inspects is what gets sent (doc 07 §5, doc 01 §2.1).

The transparency view exists so an author can see what leaves their machine. It is worth
nothing if it shows a different prompt from the one the feature builds — and worse than
nothing, because it reassures. Both of these previews used to do exactly that: the
interview one built its prompt from the character alone, and the panel one left out the
bound on what a character knows and the length the author asked for.
"""

from app.models.character import Character
from app.models.interview import CharacterInterview
from app.models.panel_interview import PanelInterview
from app.models.story import Story
from app.models.structure import StructureNode
from app.services.codex.context import assemble_panel_member

#: A line that only appears when the knowledge scope was assembled into the prompt.
SCOPE_MARKER = "What you have been present for"


def _cast(db, user):
    story = Story(title="Lighthouse", user_id=user.id)
    db.add(story)
    db.flush()
    elena = Character(story_id=story.id, name="Elena", role="protagonist", personality="Stubborn.")
    mara = Character(story_id=story.id, name="Mara", role="ally")
    db.add_all([elena, mara])
    db.add(
        StructureNode(
            story_id=story.id,
            title="Arrival",
            level=0,
            level_type="scene",
            position=0,
            content="<p>Elena climbed the stair.</p>",
        )
    )
    db.commit()
    return story, elena, mara


def test_the_interview_preview_carries_the_bound_on_what_they_know(client, db_session, test_user):
    story, elena, _ = _cast(db_session, test_user)
    interview = CharacterInterview(character_id=elena.id, knowledge_scope="present")
    db_session.add(interview)
    db_session.commit()

    body = client.post(
        "/api/llm/prompt-preview",
        json={"context_type": "interview", "interview_id": interview.id},
    ).json()
    assert SCOPE_MARKER in body["system_prompt"]
    assert "Arrival" in body["system_prompt"]
    assert any(s["source"] == "interview.scope" for s in body["sources"])


def test_the_panel_preview_is_the_prompt_a_member_is_actually_sent(client, db_session, test_user):
    story, elena, mara = _cast(db_session, test_user)
    panel = PanelInterview(story_id=story.id, character_ids=[elena.id, mara.id])
    db_session.add(panel)
    db_session.commit()

    body = client.post("/api/llm/prompt-preview", json={"context_type": "panel", "panel_id": panel.id})
    preview = body.json()["system_prompt"]
    # The same call the panel router makes for its first speaker.
    sent = assemble_panel_member(elena, [mara], db_session).prompt
    assert preview == sent
    assert SCOPE_MARKER in preview
    assert "Mara" in preview


def test_a_mention_shows_in_the_preview_the_way_the_call_sends_it(client, db_session, test_user):
    from app.schemas.mentions import MentionedRef
    from app.services.codex.mentions import SECTION_HEADING

    story, elena, mara = _cast(db_session, test_user)
    panel = PanelInterview(story_id=story.id, character_ids=[elena.id])
    db_session.add(panel)
    db_session.commit()

    refs = [{"kind": "character", "id": mara.id}]
    preview = client.post(
        "/api/llm/prompt-preview", json={"context_type": "panel", "panel_id": panel.id, "mentioned_refs": refs}
    ).json()
    sent = assemble_panel_member(elena, [], db_session, mentioned_refs=[MentionedRef(**r) for r in refs])
    assert preview["system_prompt"] == sent.prompt
    assert SECTION_HEADING in preview["system_prompt"]
    assert any(s["source"] == "mentioned" and s["included"] for s in preview["sources"])

    # A scene chat at story level (no scene) previews too, and carries the mention.
    scene_preview = client.post(
        "/api/llm/prompt-preview",
        json={"context_type": "scene-chat", "story_id": story.id, "node_id": "__story__", "mentioned_refs": refs},
    )
    assert scene_preview.status_code == 200
    assert "### Mara (character)" in scene_preview.json()["system_prompt"]


def test_the_scene_plan_preview_carries_what_the_author_already_knows(client, db_session, test_user):
    from app.services.codex.context import assemble_scene
    from app.services.llm.prompts.scene_planner import build_scene_planner_system_prompt

    # Given a scene and the notes the author sent with the first plan
    story, _, _ = _cast(db_session, test_user)
    node = db_session.query(StructureNode).filter_by(story_id=story.id).one()

    # When the plan's call is inspected with those notes
    body = client.post(
        "/api/llm/prompt-preview",
        json={"context_type": "scene-plan", "story_id": story.id, "node_id": node.id, "initial_notes": "A storm"},
    ).json()

    # Then the preview is the prompt the planner sent, notes and all
    sent = build_scene_planner_system_prompt(assemble_scene(story, node, db_session).packet, "A storm")
    assert body["system_prompt"] == sent
    assert "What the author already knows about this scene" in body["system_prompt"]


def test_the_preview_shows_the_contract_and_the_authors_own_instructions(client, db_session, test_user):
    from app.services.llm.gateway import ai_gateway

    # Given instructions the author saved for the scene assistant
    story, _, _ = _cast(db_session, test_user)
    test_user.settings = {"ai": {"feature_prompts": {"scene-chat": "Answer in Spanish."}}}
    db_session.commit()

    # When its prompt is previewed
    body = client.post(
        "/api/llm/prompt-preview",
        json={"context_type": "scene-chat", "story_id": story.id, "node_id": "__story__"},
    ).json()

    # Then it is what the gateway composes for that feature
    assert "Answer in Spanish." in body["composed_prompt"]
    assert body["composed_prompt"] == ai_gateway.compose_prompt(
        body["system_prompt"], test_user, feature_id="scene-chat"
    )


def test_a_characters_preview_leaves_out_the_core_prompt_as_the_call_does(client, db_session, test_user):
    from app.services.llm.prompts.core import CLASS_RULES

    # Given a core prompt of the author's own, an interview and a group interview
    story, elena, mara = _cast(db_session, test_user)
    test_user.settings = {"ai": {"core_prompt": "CORE PROMPT OF MY OWN"}}
    interview = CharacterInterview(character_id=elena.id, knowledge_scope="present")
    panel = PanelInterview(story_id=story.id, character_ids=[elena.id, mara.id])
    db_session.add_all([interview, panel])
    db_session.commit()

    def composed(**body) -> str:
        return client.post("/api/llm/prompt-preview", json=body).json()["composed_prompt"]

    # When each is previewed, then the character's contract is there and the core prompt is not
    for prompt in (
        composed(context_type="interview", interview_id=interview.id),
        composed(context_type="panel", panel_id=panel.id),
    ):
        assert CLASS_RULES["persona"] in prompt
        assert "CORE PROMPT OF MY OWN" not in prompt
    # And the scene assistant's still opens with it
    scene = composed(context_type="scene-chat", story_id=story.id, node_id="__story__")
    assert scene.startswith("CORE PROMPT OF MY OWN")


def _report(*findings: str) -> dict:
    """An analysis as "Ask about this" sends it: the stored result, envelope and all."""
    return {
        "feature": "plot-holes",
        "heading": "Plot Holes",
        "data": {"success": True, "data": {"holes": [{"description": f} for f in findings]}, "model": "m"},
    }


def _asked(client, story, gateway, **body) -> dict:
    """One question to the story-level chat, and what the gateway was given to send."""
    messages = [{"role": "user", "content": "Why was this flagged?"}]
    response = client.post(f"/api/stories/{story.id}/chat", json={"node_id": "__story__", "messages": messages, **body})
    assert response.status_code == 200
    return {**gateway.stream_calls[-1], "conversation": response.headers["X-Chronicle-Session"]}


def _previewed(client, story, **body) -> dict:
    response = client.post(
        "/api/llm/prompt-preview",
        json={
            "context_type": "scene-chat",
            "story_id": story.id,
            "node_id": "__story__",
            "user_message": "Why was this flagged?",
            **body,
        },
    )
    assert response.status_code == 200
    return response.json()


def test_a_report_shows_in_the_preview_the_way_the_call_sends_it(client, db_session, test_user, mock_ai_gateway):
    from app.services.llm.gateway import ai_gateway
    from app.services.llm.prompts.core import CLASS_RULES, CONTRACT_MARKER

    # Given a question about an analysis
    story, _, _ = _cast(db_session, test_user)
    report = _report("No one hears the bell")
    # When its prompt is previewed, and then it is asked
    preview = _previewed(client, story, report=report)
    sent = _asked(client, story, mock_ai_gateway(), report=report)["feature_prompt"]
    # Then both hold the findings, after the story and before the rule about prose
    assert preview["system_prompt"] == sent
    assert sent.index("Elena") < sent.index("Description: No one hears the bell") < sent.index("You do not write prose")
    assert {"source": "report", "label": "The report: Plot Holes (all of it)", "included": True} in preview["sources"]
    # And the contract the gateway adds is there as before
    composed = ai_gateway.compose_prompt(sent, test_user, feature_id="scene-chat")
    assert preview["composed_prompt"] == composed
    assert CONTRACT_MARKER in composed
    assert CLASS_RULES["reflect"] in composed


def test_a_cut_report_says_how_much_was_sent_in_both_places(client, db_session, test_user, mock_ai_gateway):
    # Given a report over the limit
    story, _, _ = _cast(db_session, test_user)
    report = _report(*(f"Hole {n} in the tide tables" for n in range(1000)))
    # When it is previewed and asked about
    preview = _previewed(client, story, report=report)
    sent = _asked(client, story, mock_ai_gateway(), report=report)["feature_prompt"]
    # Then the model is told, and the view's source line says the same numbers
    assert preview["system_prompt"] == sent
    assert "The report is cut" in sent
    assert "Hole 999 in" not in sent
    (label,) = [s["label"] for s in preview["sources"] if s["source"] == "report"]
    assert label.startswith("The report: Plot Holes (the first 7,9")
    first, total = label.removesuffix(" characters)").split("(the first ")[1].split(" of ")
    assert f"the first {first} of its {total} characters" in sent


def test_a_chat_with_no_report_sends_what_it_did(client, db_session, test_user, mock_ai_gateway):
    from app.schemas.analysis_report import AnalysisReport
    from app.services.llm.prompts.analysis_report import render_report

    # Given the same chat with and without a report
    story, _, _ = _cast(db_session, test_user)
    preview = _previewed(client, story)
    gateway = mock_ai_gateway()
    plain = _asked(client, story, gateway)["feature_prompt"]
    report = _report("No one hears the bell")
    about = _asked(client, story, gateway, report=report)["feature_prompt"]
    # Then the report's section is the only difference
    section = render_report(AnalysisReport(**report)).prompt
    assert about.count(section) == 1
    assert about.replace(f"{section}\n\n", "") == plain
    assert preview["system_prompt"] == plain
    assert all(s["source"] != "report" for s in preview["sources"])


def test_a_call_about_a_report_is_logged_with_its_conversation(client, db_session, test_user, mock_ai_gateway):
    """So "what was sent" finds this conversation's call, not the last one the story assistant made."""
    story, _, _ = _cast(db_session, test_user)
    asked = _asked(client, story, mock_ai_gateway(), report=_report("No one hears the bell"))
    assert asked["context"].session_id == asked["conversation"]


def test_the_index_is_searched_with_the_question_alone(client, db_session, test_user, mock_ai_gateway, monkeypatch):
    # Given an index that records what it is asked
    searched: list[str] = []

    async def retrieve(_db, _story_id, question, **_):
        searched.append(question)
        return []

    monkeypatch.setattr("app.routers.chat.retrieve_for", retrieve)
    story, _, _ = _cast(db_session, test_user)
    # When a question about a report is asked, then the report is not part of the search
    _asked(client, story, mock_ai_gateway(), report=_report("No one hears the bell"))
    assert searched == ["Why was this flagged?"]
