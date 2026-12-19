"""Writing goals: a story's word target and deadline, a scene's target, and words per day

``stories.word_target`` and ``stories.deadline`` (YYYY-MM-DD) are the writer's own aim for the
draft; ``structure_nodes.target_words`` is a scene's. ``writing_days`` holds the net words the
author's scene saves added on each day, per story and writer (services/writing_days.py).

Revision ID: 0050_writing_goals
Revises: 0049_scene_takes
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0050_writing_goals"
down_revision: str | None = "0049_scene_takes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Native ADD COLUMN, as 0047: no table rebuild under foreign_keys=ON.
    op.add_column("stories", sa.Column("word_target", sa.Integer(), nullable=True))
    op.add_column("stories", sa.Column("deadline", sa.String(), nullable=True))
    op.add_column("structure_nodes", sa.Column("target_words", sa.Integer(), nullable=True))
    op.create_table(
        "writing_days",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("story_id", sa.String(), nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("day", sa.String(), nullable=False),
        sa.Column("words", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["story_id"], ["stories.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("story_id", "user_id", "day", name="uq_writing_day"),
    )
    with op.batch_alter_table("writing_days", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_writing_days_story_id"), ["story_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_writing_days_user_id"), ["user_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("writing_days", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_writing_days_user_id"))
        batch_op.drop_index(batch_op.f("ix_writing_days_story_id"))
    op.drop_table("writing_days")
    op.execute("ALTER TABLE structure_nodes DROP COLUMN target_words")
    op.execute("ALTER TABLE stories DROP COLUMN deadline")
    op.execute("ALTER TABLE stories DROP COLUMN word_target")
