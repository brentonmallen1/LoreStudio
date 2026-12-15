"""A scene's history: its versions by sitting, one read in full, and one put back.

GET  /structure/{node_id}/history                     the versions, newest first
GET  /structure/{node_id}/history/{version_id}        one version's prose
POST /structure/{node_id}/history/{version_id}/restore  put it back, one undoable step
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth.dependencies import get_current_user
from ..database import get_db
from ..models.user import User
from ..services import change_log, scene_history
from .structure import _verify_node_access

router = APIRouter()


@router.get("/structure/{node_id}/history")
def list_history(node_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    node = _verify_node_access(node_id, db, current_user)
    return [
        {"id": v.id, "at": v.at.isoformat(), "words": v.words, "current": v.current, "label": v.label}
        for v in scene_history.versions(db, node)
    ]


@router.get("/structure/{node_id}/history/{version_id}")
def read_version(
    node_id: str, version_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    node = _verify_node_access(node_id, db, current_user)
    content = scene_history.content_of(db, node, version_id)
    if content is None:
        raise HTTPException(status_code=404, detail="No such version of this scene")
    return {"id": version_id, "content": content}


@router.post("/structure/{node_id}/history/{version_id}/restore")
def restore_version(
    node_id: str,
    version_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    client_id: str | None = Depends(change_log.get_client_id),
):
    """The scene's prose as it stood at a version, as one change ⌘Z can take back."""
    node = _verify_node_access(node_id, db, current_user)
    content = scene_history.content_of(db, node, version_id)
    if content is None:
        raise HTTPException(status_code=404, detail="No such version of this scene")
    change_log.rewrite_prose(
        db,
        node,
        content,
        label=f"Put back an earlier version of “{node.title or 'Untitled'}”",
        batch_id=str(uuid.uuid4()),
        actor_id=current_user.id,
        client_id=client_id,
    )
    db.commit()
    db.refresh(node)
    return {"id": node.id, "content": node.content, "word_count": node.word_count, "updated_at": node.updated_at}
