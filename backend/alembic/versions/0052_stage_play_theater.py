"""story_structure_templates: the Stage Play's description says "theater", as a new database's does

The structures are seeded once, so a database that has them keeps the words it was made with. Only
the description exactly as it shipped is changed; one that somebody rewrote is theirs.

Revision ID: 0052_stage_play_theater
Revises: 0051_embed_task_prefixes
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0052_stage_play_theater"
down_revision: str | None = "0051_embed_task_prefixes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DESCRIPTION = "Acts of scenes for the {}, each scene opening on its marker (SCENE 1); a one-act play keeps one act."


def _reword(old: str, new: str) -> None:
    op.get_bind().execute(
        sa.text("UPDATE story_structure_templates SET description = :new WHERE description = :old"),
        {"old": DESCRIPTION.format(old), "new": DESCRIPTION.format(new)},
    )


def upgrade() -> None:
    _reword("theatre", "theater")


def downgrade() -> None:
    _reword("theater", "theatre")
