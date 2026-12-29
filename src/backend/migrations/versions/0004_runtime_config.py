"""Runtime config table: DB override for the Aura LLM endpoint so a
changed Kaggle tunnel URL updates without redeploy (env fallback)."""
import sqlalchemy as sa
from alembic import op

revision = "0004_runtime_config"
down_revision = "0003_aura_notifications_todos"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "runtime_config",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("value", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("runtime_config")
