"""Email verification, habit classification/rewards, routines, todos, daily glance.

Existing users are grandfathered as email_verified=True so nobody is locked out;
only new signups start unverified.
"""
import sqlalchemy as sa
from alembic import op

revision = "0002_enhancements"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Grandfather existing production users as verified.
    op.add_column("users", sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("users", sa.Column("session_version", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("users", sa.Column("preferences", sa.JSON(), nullable=False, server_default="{}"))
    # New rows default to unverified (Postgres; harmless no-op pattern on SQLite via batch not needed for tests using create_all).
    try:
        op.alter_column("users", "email_verified", server_default=sa.false())
    except Exception:
        pass

    op.add_column("habits", sa.Column("classification", sa.String(10), nullable=False, server_default="positive"))
    op.execute("UPDATE habits SET classification='negative' WHERE kind='reduce'")
    op.add_column("energy_overrides", sa.Column("computed_score", sa.Integer(), nullable=True))
    op.add_column("energy_overrides", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

    op.create_table(
        "auth_tokens",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("purpose", sa.String(16), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_authtoken_user_purpose", "auth_tokens", ["user_id", "purpose"])
    op.create_index(op.f("ix_auth_tokens_token_hash"), "auth_tokens", ["token_hash"], unique=True)

    op.create_table(
        "habit_rewards",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("habit_id", sa.String(32), sa.ForeignKey("habits.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reward_text", sa.String(200), nullable=False),
        sa.Column("milestone_label", sa.String(160), nullable=False),
        sa.Column("target_count", sa.Integer(), nullable=False),
        sa.Column("window_days", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("start_date_key", sa.String(10), nullable=False),
        sa.Column("achieved_date_key", sa.String(10), nullable=True),
        sa.Column("claimed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reminder_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_reminded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(op.f("ix_habit_rewards_user_id"), "habit_rewards", ["user_id"])
    op.create_index(op.f("ix_habit_rewards_habit_id"), "habit_rewards", ["habit_id"])

    op.create_table(
        "routine_items",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("time_of_day", sa.String(5), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(op.f("ix_routine_items_user_id"), "routine_items", ["user_id"])

    op.create_table(
        "routine_completions",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("routine_item_id", sa.String(32), sa.ForeignKey("routine_items.id", ondelete="CASCADE"), nullable=False),
        sa.Column("date_key", sa.String(10), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("routine_item_id", "date_key", name="uq_routine_day"),
    )
    op.create_index(op.f("ix_routine_completions_user_id"), "routine_completions", ["user_id"])

    op.create_table(
        "todo_items",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("progress", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("priority", sa.String(10), nullable=False, server_default="medium"),
        sa.Column("due_date_key", sa.String(10), nullable=True),
        sa.Column("due_time", sa.String(5), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(op.f("ix_todo_items_user_id"), "todo_items", ["user_id"])

    op.create_table(
        "daily_glances",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("date_key", sa.String(10), nullable=False),
        sa.Column("message", sa.String(400), nullable=False),
        sa.Column("source", sa.String(16), nullable=False, server_default="fallback"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "date_key", name="uq_glance_user_day"),
    )
    op.create_index(op.f("ix_daily_glances_user_id"), "daily_glances", ["user_id"])


def downgrade() -> None:
    op.drop_table("daily_glances")
    op.drop_table("todo_items")
    op.drop_table("routine_completions")
    op.drop_table("routine_items")
    op.drop_table("habit_rewards")
    op.drop_table("auth_tokens")
    op.drop_column("energy_overrides", "updated_at")
    op.drop_column("energy_overrides", "computed_score")
    op.drop_column("habits", "classification")
    op.drop_column("users", "preferences")
    op.drop_column("users", "session_version")
    op.drop_column("users", "email_verified")
