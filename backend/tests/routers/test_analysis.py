"""
Integration tests for AI analysis endpoints.

POST /api/stories/{id}/analyze/economy             — story economy analysis
POST /api/stories/{id}/analyze/essential-questions — essential questions
POST /api/stories/{id}/analyze/show-dont-tell      — show don't tell
"""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.activity_log import ActivityLog
from app.models.character import Character
from app.models.story import Story
from app.models.structure import StructureNode
from app.schemas.ai_responses import StructuredResult
from tests.fixtures.ai_fixtures import (
    SAMPLE_ECONOMY_ANALYSIS,
    SAMPLE_ESSENTIAL_QUESTIONS,
    SAMPLE_SHOW_DONT_TELL,
)


def _story(user_id: str, **kwargs) -> Story:
    return Story(
        id=str(uuid.uuid4()),
        user_id=user_id,
        title=kwargs.get("title", "Test Story"),
        intent=kwargs.get("intent", "A story about resilience"),
        genre=kwargs.get("genre", "literary fiction"),
        target_audience=kwargs.get("target_audience", "general"),
        narrative_intent=kwargs.get("narrative_intent", "Explore loss and renewal"),
    )


def _scene(story_id: str, content: str = "Scene content here.", title: str = "Scene 1") -> StructureNode:
    return StructureNode(
        id=str(uuid.uuid4()),
        story_id=story_id,
        title=title,
        level=1,
        level_type="scene",
        position=0,
        status="draft",
        word_count=len(content.split()),
        content=content,
        content_summary="A brief summary.",
    )


def _character(story_id: str, name: str = "Maya") -> Character:
    return Character(
        id=str(uuid.uuid4()),
        story_id=story_id,
        name=name,
        role="protagonist",
        motivation="Find her missing brother.",
    )


class TestEconomyAnalysis:
    def test_returns_analysis_on_success(self, client: TestClient, db_session: Session, test_user, mock_ai_gateway):
        mock_ai_gateway(structured_data=SAMPLE_ECONOMY_ANALYSIS)
        story = _story(test_user.id)
        scene = _scene(story.id)
        db_session.add_all([story, scene])
        db_session.commit()

        response = client.post(f"/api/stories/{story.id}/analyze/economy")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "thread_balance" in data["data"]

    def test_returns_failure_result_when_ai_fails(
        self, client: TestClient, db_session: Session, test_user, mock_ai_gateway
    ):
        mock_ai_gateway(should_fail=True)
        story = _story(test_user.id)
        db_session.add(story)
        db_session.commit()

        response = client.post(f"/api/stories/{story.id}/analyze/economy")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is False

    def test_returns_404_for_unknown_story(self, client: TestClient, mock_ai_gateway):
        mock_ai_gateway(structured_data=SAMPLE_ECONOMY_ANALYSIS)
        response = client.post("/api/stories/does-not-exist/analyze/economy")
        assert response.status_code == 404

    def test_gateway_called_with_correct_feature(
        self, client: TestClient, db_session: Session, test_user, mock_ai_gateway
    ):
        gw = mock_ai_gateway(structured_data=SAMPLE_ECONOMY_ANALYSIS)
        story = _story(test_user.id)
        db_session.add(story)
        db_session.commit()

        client.post(f"/api/stories/{story.id}/analyze/economy")

        assert len(gw.structured_calls) == 1
        assert gw.structured_calls[0]["context"].feature == "economy-analysis"
        assert gw.structured_calls[0]["context"].story_id == story.id


class TestEssentialQuestionsAnalysis:
    def test_returns_analysis(self, client: TestClient, db_session: Session, test_user, mock_ai_gateway):
        mock_ai_gateway(structured_data=SAMPLE_ESSENTIAL_QUESTIONS)
        story = _story(test_user.id)
        char = _character(story.id)
        scene = _scene(story.id)
        db_session.add_all([story, char, scene])
        db_session.commit()

        response = client.post(f"/api/stories/{story.id}/analyze/essential-questions")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "protagonist" in data["data"]

    def test_returns_422_when_no_characters(self, client: TestClient, db_session: Session, test_user, mock_ai_gateway):
        """The endpoint requires at least one character to analyze."""
        mock_ai_gateway(structured_data=SAMPLE_ESSENTIAL_QUESTIONS)
        story = _story(test_user.id)
        db_session.add(story)
        db_session.commit()

        response = client.post(f"/api/stories/{story.id}/analyze/essential-questions")
        assert response.status_code == 422


class TestShowDontTellAnalysis:
    def test_returns_instances_with_text_body(
        self, client: TestClient, db_session: Session, test_user, mock_ai_gateway
    ):
        mock_ai_gateway(structured_data=SAMPLE_SHOW_DONT_TELL)
        story = _story(test_user.id)
        db_session.add(story)
        db_session.commit()

        response = client.post(
            f"/api/stories/{story.id}/analyze/show-dont-tell",
            json={"text": "She was very angry. He felt sad and defeated."},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "instances" in data["data"]

    def test_returns_instances_with_node_id(self, client: TestClient, db_session: Session, test_user, mock_ai_gateway):
        mock_ai_gateway(structured_data=SAMPLE_SHOW_DONT_TELL)
        story = _story(test_user.id)
        scene = _scene(story.id, content="She was very angry. He felt sad.")
        db_session.add_all([story, scene])
        db_session.commit()

        response = client.post(
            f"/api/stories/{story.id}/analyze/show-dont-tell",
            json={"node_id": scene.id},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True

    def test_returns_422_when_no_text_or_node(
        self, client: TestClient, db_session: Session, test_user, mock_ai_gateway
    ):
        mock_ai_gateway()
        story = _story(test_user.id)
        db_session.add(story)
        db_session.commit()

        response = client.post(f"/api/stories/{story.id}/analyze/show-dont-tell")
        assert response.status_code == 422

    def test_returns_failure_gracefully_with_text(
        self, client: TestClient, db_session: Session, test_user, mock_ai_gateway
    ):
        mock_ai_gateway(should_fail=True)
        story = _story(test_user.id)
        db_session.add(story)
        db_session.commit()

        response = client.post(
            f"/api/stories/{story.id}/analyze/show-dont-tell",
            json={"text": "She felt very sad."},
        )
        assert response.status_code == 200
        assert response.json()["success"] is False


#: Each analysis that logs what it found, an answer that fits, and its line in the Chronicle.
LOGGED_RUNS = [
    # No colon, and it must stay so: Findings shows this line as the finding, and its id is a hash
    # of the text. Any other wording would reopen an Economy finding the author dismissed.
    ("economy", {}, "Economy analysis completed"),
    ("pacing", {"slow_spots": ["The ferry"]}, "Pacing analysis: 1 slow spot(s) identified"),
    ("continuity", {"issues": [{}]}, "Continuity check: 1 issue(s) found"),
    ("themes", {"themes": [{}, {}]}, "Theme tracker: 2 theme(s) identified"),
    ("plot-holes", {"holes": []}, "Plot hole detection: 0 hole(s) found"),
    ("first-pass", {"gaps": [{}]}, "First-pass editor: 1 intent gap(s) found"),
    ("cliches", {"total_count": 3}, "Cliche check: 3 cliché(s) found"),
    ("character-dimensionality", {"characters": [{}]}, "Character depth: 1 character assessed"),
]

#: A call that never got an answer, one whose answer was not JSON, and one that missed its shape.
FAILURES = {
    "no answer": StructuredResult(success=False, raw_text="Error reaching LLM: timed out"),
    "not JSON": StructuredResult(success=False, raw_text="{", model="mock-model"),
    "wrong shape": StructuredResult(
        success=False, raw_data={"gaps": ["Her arc stalls"]}, raw_text="{}", model="mock-model"
    ),
}


class TestTheLineARunLeaves:
    def _run(self, client: TestClient, db: Session, user, route: str) -> str:
        story = _story(user.id)
        db.add_all([story, _character(story.id), _scene(story.id, "Maya lit the lamp. " * 40)])
        db.commit()
        response = client.post(f"/api/stories/{story.id}/analyze/{route}")
        assert response.status_code == 200, response.text
        return db.query(ActivityLog).filter_by(story_id=story.id, event_type="analysis_run").one().description

    @pytest.mark.parametrize(("route", "data", "line"), LOGGED_RUNS)
    def test_says_what_was_found(self, client, db_session, test_user, mock_ai_gateway, route, data, line):
        mock_ai_gateway(structured_data=data)
        assert self._run(client, db_session, test_user, route) == line

    @pytest.mark.parametrize("failure", FAILURES)
    @pytest.mark.parametrize(("route", "line"), [(route, line) for route, _data, line in LOGGED_RUNS])
    def test_a_run_that_failed_does_not_read_as_a_clean_one(
        self, client, db_session, test_user, mock_ai_gateway, monkeypatch, route, line, failure
    ):
        # Given a run that gave no result that fits
        gateway = mock_ai_gateway()

        async def fails(*_args, **_kwargs):
            return FAILURES[failure]

        monkeypatch.setattr(gateway, "generate_structured", fails)
        # Then its line names the analysis and says so, with no count and nothing of the Assistant
        name = line.split(":")[0].removesuffix(" completed")
        assert self._run(client, db_session, test_user, route) == f"{name}: no complete result"
