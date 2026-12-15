"""
The Lighthouse's scene history: "The Light" was written over three sittings, so History of this
scene (the editor's ⋯) has versions to show. The change log holds what autosave would have
written: a first draft, the scene at the end of the next sitting, and the scene as it is now.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from ..models.change import Change
from ..models.structure import StructureNode

#: The opening line the first draft had, before the barometer.
_FIRST_OPENING = "<p>It had been a quiet day at the lighthouse, the way most days were.</p>"


def _paragraphs(html: str) -> list[str]:
    return [p + "</p>" for p in html.split("</p>") if p.strip()]


def seed_light_history(db: Session, scene: StructureNode, user_id: str) -> None:
    """Two earlier sittings of the scene: three days ago (a first draft) and yesterday."""
    paras = _paragraphs(scene.content or "")
    if len(paras) < 4:
        return
    first_draft = _FIRST_OPENING + "".join(paras[1:3])
    yesterday = "".join(paras[:-1])
    now = datetime.now(UTC)
    saves = [
        (now - timedelta(days=3), "", first_draft),
        (now - timedelta(days=1, hours=2), first_draft, yesterday),
        (now - timedelta(hours=3), yesterday, scene.content or ""),
    ]
    for at, before, after in saves:
        db.add(
            Change(
                story_id=scene.story_id,
                entity_type="structure_node",
                entity_id=scene.id,
                action="content",
                before={"content": before},
                after={"content": after},
                label=f"Edited “{scene.title}”",
                actor_id=user_id,
                undoable=False,
                created_at=at,
            )
        )
    db.flush()
