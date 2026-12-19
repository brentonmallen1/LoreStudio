"""
Scene Planner — AI-assisted scene planning before writing, as a conversation in the Assistant.

Generates structured suggestions for the scene's plan fields:
synopsis, purpose, entry_state, exit_state, key_events. The author applies them to the scene
sheet from the session (an ordinary node update, so undo is recorded there).

Each plan and follow-up goes in the Chronicle as one conversation (context "scene-plan"), so
the session is kept and resumed like any other.

Distinct from What's Next? (brainstorming during/after writing).
"""

import json

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth.dependencies import get_current_user
from ..database import get_db
from ..models.story import Story
from ..models.structure import StructureNode
from ..models.user import User
from ..schemas.ai_responses import ScenePlanResponse, StructuredResult
from ..schemas.llm_params import LLMParamsOverride
from ..services.chronicle_log import add_message, get_or_create_session
from ..services.codex.context import assemble_scene
from ..services.llm.gateway import AICallContext, ai_gateway
from ..services.llm.prompts.scene_planner import build_scene_planner_system_prompt

router = APIRouter()


class ScenePlanResult(StructuredResult):
    """The plan, and the Chronicle conversation it was kept in (sent back to continue it)."""

    chronicle_session_id: str


def _get_story(story_id: str, db: Session, user: User) -> Story:
    story = db.query(Story).filter(Story.id == story_id, Story.user_id == user.id).first()
    if not story:
        raise HTTPException(status_code=404, detail="Story not found")
    return story


def _answer_text(result: StructuredResult) -> str:
    """What the Chronicle keeps for the plan: its JSON, which the session draws as cards again."""
    if result.success and result.data is not None:
        return json.dumps(result.data)
    return result.raw_text


@router.post("/stories/{story_id}/scene-plan", response_model=ScenePlanResult)
async def scene_plan(
    story_id: str,
    node_id: str = Body(...),
    messages: list[dict] = Body(...),
    initial_notes: str | None = Body(None),
    llm_params: LLMParamsOverride | None = Body(None),
    chronicle_session_id: str | None = Body(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Generate structured scene planning suggestions grounded in the story and scene context.

    initial_notes: Optional free-text from the author about what they already know.
    messages: Full conversation history (user + assistant turns for follow-ups).
    chronicle_session_id: The conversation this continues; absent on the first plan.
    Returns a StructuredResult with ScenePlanResponse data, or raw_text fallback.
    """
    story = _get_story(story_id, db, current_user)
    node = db.get(StructureNode, node_id)
    if not node or node.story_id != story_id:
        raise HTTPException(status_code=404, detail="Scene not found")

    ctx = assemble_scene(story, node, db).packet
    feature_prompt = build_scene_planner_system_prompt(ctx, initial_notes)

    call_ctx = AICallContext(
        feature="scene-plan",
        user_id=current_user.id,
        story_id=story_id,
        node_id=node_id,
        tags=["manuscript", "planning", "structure", "user-initiated"],
    )

    chronicle = get_or_create_session(
        db,
        current_user,
        story_id=story_id,
        context_type="scene-plan",
        context_id=node_id,
        context_label=node.title,
        session_id=chronicle_session_id,
    )
    last_user = next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), "")
    add_message(db, chronicle, "user", last_user)

    result = await ai_gateway.generate_structured(
        response_model=ScenePlanResponse,
        messages=messages,
        feature_prompt=feature_prompt,
        context=call_ctx,
        db=db,
        user=current_user,
        llm_params=llm_params,
    )
    add_message(db, chronicle, "assistant", _answer_text(result))
    return ScenePlanResult(**result.model_dump(), chronicle_session_id=chronicle.id)
