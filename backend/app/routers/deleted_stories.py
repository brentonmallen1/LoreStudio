"""Deleted stories, kept 30 days (services/deleted_stories.py): listed, and brought back."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth.dependencies import get_current_user
from ..database import get_db
from ..models.user import User
from ..services import deleted_stories

router = APIRouter()


@router.get("/deleted-stories")
def list_deleted(current_user: User = Depends(get_current_user)) -> list[dict]:
    return deleted_stories.listed(current_user)


@router.post("/deleted-stories/{story_id}/restore")
def restore_deleted(story_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    try:
        story = deleted_stories.restore(db, story_id, current_user)
    except deleted_stories.NotKept:
        raise HTTPException(status_code=404, detail="No deleted copy of that story")
    except deleted_stories.StillThere:
        raise HTTPException(status_code=409, detail="That story is not deleted")
    db.commit()
    return {"story_id": story.id, "title": story.title}
