"""Safely initialize or migrate an Atomica database (head = 0004).

Handles, in order:
  * fresh database                     -> alembic upgrade head
  * database with an alembic revision  -> alembic upgrade head (idempotent at head;
                                          covers stamped 0001 and 0002 databases)
  * create_all database at head schema -> stamp head (no data touched)
  * exact 0001 schema, no revision     -> stamp 0001_initial, upgrade to head
  * exact 0002 schema, no revision     -> stamp 0002_enhancements, upgrade to head
  * exact 0003 schema, no revision     -> stamp 0003, upgrade to head
  * hybrid: new code already ran init_db()/create_all on an older database,
    so newer tables exist but columns added to pre-existing tables do not
    (create_all never alters existing tables) -> add only the missing
    columns, create only the missing tables, stamp head, preserving rows.
    Recognised only when every present table exactly matches a known
    historical version (0001 / 0002 / head) of that table.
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
BASELINE_REVISION = "0001_initial"
REV_0002 = "0002_enhancements"
REV_0003 = "0003_aura_notifications_todos"

# Tables/columns added by 0003/0004; head minus these is the older schema.
TABLES_0003 = {"conversations", "conversation_messages", "pending_actions",
               "feedback", "memory_entries", "notification_preferences",
               "push_subscriptions"}
TABLES_0004 = {"runtime_config"}
COLUMNS_0003 = {"todo_items": {"cancelled"},
                "notifications": {"category", "dedupe_key", "read_at"}}
SCHEMA_0003 = {name: cols for name, cols in HEAD_COLUMNS.items()
               if name not in TABLES_0004}
SCHEMA_0002 = {name: cols - COLUMNS_0003.get(name, set())
               for name, cols in HEAD_COLUMNS.items()
               if name not in TABLES_0003 | TABLES_0004}
NEW_TABLES = EXPECTED_TABLES - BASELINE_TABLES

# Every historical column-set each table may legitimately have in a
# no-revision database. A hybrid is completable iff each present table
# matches one of these exactly and all baseline tables are present.
KNOWN_VERSIONS: dict[str, list[set[str]]] = {}
for _name in EXPECTED_TABLES:
    _versions = []
    if _name in BASELINE_COLUMNS:
        _versions.append(BASELINE_COLUMNS[_name])
    if _name in SCHEMA_0002:
        _versions.append(SCHEMA_0002[_name])
    if _name in SCHEMA_0003:
        _versions.append(SCHEMA_0003[_name])
    _versions.append(HEAD_COLUMNS[_name])
    KNOWN_VERSIONS[_name] = _versions

# Columns added to pre-existing tables by 0002/0003, with safe server
# defaults for backfilling existing rows in the hybrid case.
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
    "todo_items": [
        Column("cancelled", Boolean, nullable=False, server_default=text("false")),
    ],
    "notifications": [
        Column("category", String(16), nullable=True),
        Column("dedupe_key", String(120), nullable=True),
        Column("read_at", DateTime(timezone=True), nullable=True),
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
    """All baseline tables present, no unknown tables, and every present
    table exactly at a known historical version of itself. This covers
    create_all-on-0001, create_all-on-0002, and the older 0002-only hybrid,
    while still refusing genuinely partial schemas."""
    if not BASELINE_TABLES <= set(schema) or not set(schema) <= EXPECTED_TABLES:
        return False
    return all(schema[name] in KNOWN_VERSIONS[name] for name in schema)


def _complete_hybrid(conn, schema: dict[str, set[str]]) -> None:
    """Add only missing columns (with backfill defaults) and create only
    missing tables, preserving every existing row."""
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    ops = Operations(MigrationContext.configure(conn))
    for table, columns in NEW_COLUMNS.items():
        for column in columns:
            if column.name not in schema.get(table, set()):
                ops.add_column(table, column)
    if "email_verified" not in schema.get("users", set()):
        # New signups must default to unverified (mirrors 0002; no-op on SQLite).
        try:
            ops.alter_column("users", "email_verified", server_default=text("false"))
        except Exception:
            pass
    if "classification" not in schema.get("habits", set()):
        conn.execute(text("UPDATE habits SET classification='negative' WHERE kind='reduce'"))
    missing = [Base.metadata.tables[name] for name in sorted(EXPECTED_TABLES - set(schema))]
    if missing:
        Base.metadata.create_all(bind=conn, tables=missing, checkfirst=True)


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
        command.stamp(config, BASELINE_REVISION)
        command.upgrade(config, "head")
        return
    if _matches(schema, SCHEMA_0002):
        command.stamp(config, REV_0002)
        command.upgrade(config, "head")
        return
    if _matches(schema, SCHEMA_0003):
        command.stamp(config, REV_0003)
        command.upgrade(config, "head")
        return
    if _is_hybrid(schema):
        with engine.begin() as conn:
            _complete_hybrid(conn, schema)
        command.stamp(config, "head")
        return
    raise RuntimeError(
        "Partial or unknown existing Atomica schema detected; "
        "manual review required before migration. "
        f"Tables found: {sorted(schema)}"
    )


if __name__ == "__main__":
    main()
