"""Writing goals (services/writing_days.py): today's words, the last thirty days, and the pace a
target and a deadline ask for. Reading only; the days are written by the scene save."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth.dependencies import get_current_user
from ..database import get_db
from ..models.story import Story
from ..models.user import User
from ..schemas.writing import WritingOut
from ..services.writing_days import history, pace, story_words, today_everywhere, writing_day

router = APIRouter()


@router.get("/stories/{story_id}/writing", response_model=WritingOut)
def story_writing(
    story_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    today: date = Depends(writing_day),
):
    story = db.query(Story).filter(Story.id == story_id, Story.user_id == user.id).first()
    if not story:
        raise HTTPException(status_code=404, detail="Story not found")
    days = history(db, story.id, user.id, today)
    current = story_words(db, story.id)
    return {
        "today": today.isoformat(),
        "today_words": days[-1]["words"],
        "today_everywhere": today_everywhere(db, user.id, today),
        "days": days,
        "current": current,
        "word_target": story.word_target,
        "deadline": story.deadline,
        **pace(story.word_target, story.deadline, current, today),
    }
