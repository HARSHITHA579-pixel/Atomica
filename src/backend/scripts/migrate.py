"""Safely initialize or migrate an Atomica database.

Handles, in order:
  * fresh database                     -> alembic upgrade head
  * database with an alembic revision  -> alembic upgrade head (idempotent at head)
  * create_all database at head schema -> stamp head (no data touched)
  * pre-0002 create_all database (0001 tables/columns, no revision)
                                       -> stamp 0001_initial, upgrade to head
  * hybrid: new code already ran init_db()/create_all on a pre-0002 database,
    so the 0002 tables exist but the 0002 columns on users/habits/
    energy_overrides do not (create_all never alters existing tables)
                                       -> drop the still-empty 0002 tables, then
                                          stamp 0001_initial and upgrade; if a
                                          0002 table already holds rows, apply
                                          only the missing 0002 columns and
                                          stamp head, preserving those rows
Anything else is a genuinely partial/unknown schema and is refused untouched.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from alembic import command
from alembic.config import Config
from sqlalchemy import Boolean, Column, DateTime, Integer, JSON, String, inspect, text, true

from app import models  # noqa: F401
from app.core.db import Base, engine

EXPECTED_TABLES = set(Base.metadata.tables)
HEAD_COLUMNS = {
    name: {c.name for c in table.columns} for name, table in Base.metadata.tables.items()
}

# Exact 0001_initial schema (tables and columns), for recognising a
# pre-enhancement create_all database that has no alembic revision.
BASELINE_REVISION = "0001_initial"
BASELINE_COLUMNS = {
    "users": {
        "id", "email", "password_hash", "first_name", "full_name", "gender",
        "role_or_focus", "companion_name", "companion_tone",
        "daily_reminder_time", "evening_checkin_time", "quiet_hours",
        "weekly_digest", "habit_nudges", "theme", "timezone", "privacy",
        "memory", "created_at",
    },
    "habits": {
        "id", "user_id", "title", "cue", "identity_tag", "kind", "category",
        "time_of_day", "frequency", "target_label", "target_minutes",
        "archived", "created_at",
    },
    "habit_logs": {
        "id", "user_id", "habit_id", "date_key", "completed_minutes",
        "status", "note", "logged_at",
    },
    "journal_entries": {
        "id", "user_id", "date_key", "created_at", "content", "mood", "tags",
        "energy_at_time", "voice_captured", "ai_reflection",
    },
    "chat_messages": {
        "id", "user_id", "sender", "text", "suggested_follow_up", "card",
        "created_at",
    },
    "improvements": {
        "id", "user_id", "date_key", "title", "why_it_matters",
        "estimated_time", "cue", "expected_lift", "two_minute_version",
        "status", "created_at",
    },
    "notifications": {
        "id", "user_id", "kind", "title", "body", "created_at", "read",
    },
    "energy_overrides": {"id", "user_id", "date_key", "scores"},
}
BASELINE_TABLES = set(BASELINE_COLUMNS)
NEW_TABLES = EXPECTED_TABLES - BASELINE_TABLES

# Columns 0002 adds to pre-existing tables. Used only for the hybrid case
# where the 0002 tables already exist (and may hold rows): applying just
# these columns is exactly the rest of the 0002 upgrade.
NEW_COLUMNS = {
    "users": [
        # server_default true grandfathers existing users as verified.
        Column("email_verified", Boolean, nullable=False, server_default=true()),
        Column("session_version", Integer, nullable=False, server_default="0"),
        Column("preferences", JSON, nullable=False, server_default="{}"),
    ],
    "habits": [
        Column("classification", String(10), nullable=False, server_default="positive"),
    ],
    "energy_overrides": [
        Column("computed_score", Integer, nullable=True),
        Column("updated_at", DateTime(timezone=True), nullable=True),
    ],
}


def _revision(conn) -> str | None:
    inspector = inspect(conn)
    if "alembic_version" not in inspector.get_table_names():
        return None
    rows = conn.execute(text("SELECT version_num FROM alembic_version")).fetchall()
    if len(rows) > 1:
        raise RuntimeError("Multiple Alembic revisions found; manual database review required.")
    return rows[0][0] if rows else None


def _schema(conn) -> dict[str, set[str]]:
    inspector = inspect(conn)
    return {
        name: {c["name"] for c in inspector.get_columns(name)}
        for name in inspector.get_table_names()
        if name in EXPECTED_TABLES
    }


def _matches(schema: dict[str, set[str]], expected: dict[str, set[str]]) -> bool:
    return set(schema) == set(expected) and all(
        schema[name] == cols for name, cols in expected.items()
    )


def _is_hybrid(schema: dict[str, set[str]]) -> bool:
    """All head tables present, old tables still at 0001 columns, new tables
    at head columns: the state create_all leaves on a pre-0002 database."""
    if set(schema) != EXPECTED_TABLES:
        return False
    return all(schema[name] == cols for name, cols in BASELINE_COLUMNS.items()) and all(
        schema[name] == HEAD_COLUMNS[name] for name in NEW_TABLES
    )


def _apply_missing_columns(conn) -> None:
    """Apply only the 0002 column additions (hybrid case with rows to keep)."""
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    ops = Operations(MigrationContext.configure(conn))
    for table, columns in NEW_COLUMNS.items():
        for column in columns:
            ops.add_column(table, column)
    # New signups must default to unverified (mirrors 0002; no-op on SQLite).
    try:
        ops.alter_column("users", "email_verified", server_default=text("false"))
    except Exception:
        pass
    conn.execute(text("UPDATE habits SET classification='negative' WHERE kind='reduce'"))


def main() -> None:
    config = Config(str(ROOT / "alembic.ini"))
    with engine.connect() as conn:
        revision = _revision(conn)
        schema = _schema(conn)

    if revision:
        command.upgrade(config, "head")
        return
    if not schema:
        command.upgrade(config, "head")
        return
    if _matches(schema, HEAD_COLUMNS):
        # create_all database already at the current schema; just record it.
        command.stamp(config, "head")
        return
    if _matches(schema, BASELINE_COLUMNS):
        # Pre-0002 create_all database: it is exactly the 0001 baseline.
        command.stamp(config, BASELINE_REVISION)
        command.upgrade(config, "head")
        return
    if _is_hybrid(schema):
        with engine.begin() as conn:
            nonempty = [
                name
                for name in sorted(NEW_TABLES)
                if conn.execute(text(f'SELECT COUNT(*) FROM "{name}"')).scalar()
            ]
            if nonempty:
                _apply_missing_columns(conn)
        if nonempty:
            command.stamp(config, "head")
        else:
            # 0002 tables exist but are empty: drop them so the real 0002
            # upgrade can create them, then upgrade from the 0001 baseline.
            with engine.begin() as conn:
                for name in sorted(NEW_TABLES):
                    conn.execute(text(f'DROP TABLE IF EXISTS "{name}"'))
            command.stamp(config, BASELINE_REVISION)
            command.upgrade(config, "head")
        return
    raise RuntimeError(
        "Partial or unknown existing Atomica schema detected; "
        "manual review required before migration. "
        f"Tables found: {sorted(schema)}"
    )


if __name__ == "__main__":
    main()
