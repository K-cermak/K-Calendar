"""tags keep an order of their own

Revision ID: b3c5e7a9d1f2
Revises: 7d3f1a2b9c64
Create Date: 2026-12-21 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b3c5e7a9d1f2"
down_revision: str | None = "7d3f1a2b9c64"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Plain ALTER, not batch mode: rebuilding tags with foreign keys on would cascade into event_tags.
    op.add_column("tags", sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"))
    # Tags were listed by name_key, so that is the order users have seen until now.
    op.execute(
        "UPDATE tags SET sort_order = (SELECT COUNT(*) FROM tags AS earlier"
        " WHERE earlier.user_id = tags.user_id AND earlier.name_key < tags.name_key)"
    )


def downgrade() -> None:
    op.drop_column("tags", "sort_order")
