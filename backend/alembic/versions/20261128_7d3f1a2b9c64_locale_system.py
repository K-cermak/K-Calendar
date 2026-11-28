"""locale follows the device

Revision ID: 7d3f1a2b9c64
Revises: fb478d4f0cf3
Create Date: 2026-11-28 20:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "7d3f1a2b9c64"
down_revision: str | None = "fb478d4f0cf3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("device_locale", sa.String(length=16), nullable=True))
    # English was the only language before, so "en" was never a choice, only the default.
    op.execute("UPDATE users SET locale = 'system' WHERE locale = 'en'")


def downgrade() -> None:
    op.execute("UPDATE users SET locale = 'en' WHERE locale = 'system'")
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("device_locale")
