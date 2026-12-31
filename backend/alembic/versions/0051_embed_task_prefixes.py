"""codex_chunks.embedding: forget the vectors a nomic model made without a task prefix

nomic-embed-text is trained to read what a text is for from a prefix, and passages and questions
now carry theirs (services/codex/embeddings.py). A vector made without one is not comparable with
a prefixed question, and nothing in the row says which kind it is, so these are cleared. The
passages stay: they count as pending, and the next Index story embeds them again.

Revision ID: 0051_embed_task_prefixes
Revises: 0050_writing_goals
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0051_embed_task_prefixes"
down_revision: str | None = "0050_writing_goals"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _forget_nomic_vectors() -> None:
    # LIKE ignores case in SQLite, as the app's own check of the model's name does.
    op.execute(
        "UPDATE codex_chunks SET embedding = NULL, embed_model = '', dim = 0 WHERE embed_model LIKE '%nomic-embed-text%'"
    )


def upgrade() -> None:
    _forget_nomic_vectors()


def downgrade() -> None:
    # The version before this one asks its questions without a prefix.
    _forget_nomic_vectors()
