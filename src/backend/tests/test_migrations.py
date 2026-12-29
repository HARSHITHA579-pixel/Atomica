import os
import sqlite3
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
HEAD = "0004_runtime_config"
NEW_TABLES = {
    "auth_tokens",
    "habit_rewards",
    "routine_items",
    "routine_completions",
    "todo_items",
    "daily_glances",
    "conversations",
    "conversation_messages",
    "pending_actions",
    "feedback",
    "memory_entries",
    "notification_preferences",
    "push_subscriptions",
    "runtime_config",
}

USER_INSERT = (
    "INSERT INTO users (id,email,password_hash,first_name,full_name,gender,"
    "role_or_focus,companion_name,companion_tone,daily_reminder_time,"
    "evening_checkin_time,quiet_hours,weekly_digest,habit_nudges,theme,"
    "timezone,privacy,memory,created_at) VALUES ('usr_1','keep@example.com',"
    "'hash','Keep','Keep User','unspecified','focus','Aura','gentle','08:30',"
    "'21:00',1,1,1,'light','UTC','{}','{}','2026-12-01 00:00:00')"
)


def run(db_path: Path, *args: str):
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{db_path}"
    return subprocess.run(
        [sys.executable, *args],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
    )


def run_migrate(db_path: Path):
    return run(db_path, "scripts/migrate.py")


def make_old_database(db_path: Path, *, hybrid: bool = False):
    """Pre-0002 create_all database: 0001 schema, a user, no alembic revision.

    hybrid=True also runs the new code's init_db() first, which adds the 0002
    tables via create_all but cannot add the 0002 columns.
    """
    result = run(db_path, "-m", "alembic", "upgrade", "0001_initial")
    assert result.returncode == 0, result.stderr
    conn = sqlite3.connect(db_path)
    conn.execute(USER_INSERT)
    conn.execute(
        "INSERT INTO habits (id,user_id,title,cue,identity_tag,kind,category,"
        "time_of_day,frequency,target_label,target_minutes,archived,created_at) "
        "VALUES ('hab_1','usr_1','Scrolling','phone','calm','reduce','focus',"
        "'evening','daily','10 min',10,0,'2026-12-01 00:00:00')"
    )
    conn.execute("DROP TABLE alembic_version")
    conn.commit()
    conn.close()
    if hybrid:
        result = run(db_path, "-c", "from app.core.db import init_db; init_db()")
        assert result.returncode == 0, result.stderr


def assert_migrated(db_path: Path):
    conn = sqlite3.connect(db_path)
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert NEW_TABLES <= tables
    assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == (HEAD,)
    # Existing user preserved and grandfathered as verified.
    assert conn.execute(
        "SELECT email, email_verified, session_version FROM users"
    ).fetchone() == ("keep@example.com", 1, 0)
    assert conn.execute("SELECT classification FROM habits").fetchone() == ("negative",)
    conn.close()


def test_fresh_database_migrates_and_is_idempotent(tmp_path):
    db_path = tmp_path / "fresh.db"
    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr

    conn = sqlite3.connect(db_path)
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {
        "users",
        "habits",
        "habit_logs",
        "journal_entries",
        "chat_messages",
        "improvements",
        "notifications",
        "energy_overrides",
        "alembic_version",
    } | NEW_TABLES <= tables
    assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == (HEAD,)
    conn.close()

    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr


def test_existing_create_all_database_is_stamped(tmp_path):
    db_path = tmp_path / "existing.db"
    init = run(
        db_path,
        "-c",
        "from app.core.db import init_db, SessionLocal; "
        "from app.models import User; "
        "init_db(); db=SessionLocal(); "
        "db.add(User(email='keep@example.com', password_hash='hash', "
        "first_name='Keep', full_name='Keep User')); db.commit(); db.close()",
    )
    assert init.returncode == 0, init.stderr

    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr

    conn = sqlite3.connect(db_path)
    assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == (HEAD,)
    assert conn.execute("SELECT email FROM users").fetchone() == ("keep@example.com",)
    conn.close()


def test_pre_0002_create_all_database_upgrades(tmp_path):
    db_path = tmp_path / "old.db"
    make_old_database(db_path)

    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_migrated(db_path)

    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_migrated(db_path)


def test_hybrid_create_all_database_upgrades(tmp_path):
    # New code already started once: 0002 tables exist (empty), 0002 columns don't.
    db_path = tmp_path / "hybrid.db"
    make_old_database(db_path, hybrid=True)

    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_migrated(db_path)


def test_hybrid_database_with_new_table_rows_preserves_them(tmp_path):
    db_path = tmp_path / "hybrid_rows.db"
    make_old_database(db_path, hybrid=True)
    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO todo_items (id,user_id,title,progress,cancelled,priority,sort_order,"
        "created_at,updated_at) VALUES ('todo_1','usr_1','Keep me',50,0,'medium',0,"
        "'2026-12-01 00:00:00','2026-12-01 00:00:00')"
    )
    conn.commit()
    conn.close()

    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_migrated(db_path)
    conn = sqlite3.connect(db_path)
    assert conn.execute("SELECT title, progress FROM todo_items").fetchone() == ("Keep me", 50)
    conn.close()


def test_partial_unknown_schema_is_refused(tmp_path):
    db_path = tmp_path / "partial.db"
    conn = sqlite3.connect(db_path)
    conn.execute("CREATE TABLE users (id TEXT PRIMARY KEY)")
    conn.commit()
    conn.close()

    result = run_migrate(db_path)
    assert result.returncode != 0
    assert "Partial or unknown" in result.stderr


def make_0002_database(db_path: Path, *, hybrid: bool = False, drop_revision: bool = True):
    """Exact 0002 schema with a user + todo; hybrid=True also runs head
    init_db() (create_all adds 0003 tables, not the 0003 columns)."""
    result = run(db_path, "-m", "alembic", "upgrade", "0002_enhancements")
    assert result.returncode == 0, result.stderr
    conn = sqlite3.connect(db_path)
    conn.execute(
        "INSERT INTO users (id,email,password_hash,first_name,full_name,gender,"
        "role_or_focus,companion_name,companion_tone,daily_reminder_time,"
        "evening_checkin_time,quiet_hours,weekly_digest,habit_nudges,theme,"
        "timezone,privacy,memory,created_at,email_verified,session_version,preferences) "
        "VALUES ('usr_1','keep@example.com','hash','Keep','Keep User','unspecified',"
        "'focus','Aura','gentle','08:30','21:00',1,1,1,'light','UTC','{}','{}',"
        "'2026-12-01 00:00:00',1,0,'{}')")
    conn.execute(
        "INSERT INTO todo_items (id,user_id,title,progress,priority,sort_order,"
        "created_at,updated_at) VALUES ('todo_1','usr_1','Keep me',50,'medium',0,"
        "'2026-12-01 00:00:00','2026-12-01 00:00:00')")
    if drop_revision:
        conn.execute("DROP TABLE alembic_version")
    conn.commit()
    conn.close()
    if hybrid:
        result = run(db_path, "-c", "from app.core.db import init_db; init_db()")
        assert result.returncode == 0, result.stderr


def assert_0003(db_path: Path):
    conn = sqlite3.connect(db_path)
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert NEW_TABLES <= tables
    assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == (HEAD,)
    assert conn.execute("SELECT email FROM users").fetchone() == ("keep@example.com",)
    assert conn.execute("SELECT title, progress, cancelled FROM todo_items").fetchone() == ("Keep me", 50, 0)
    conn.close()


def test_stamped_0002_database_upgrades(tmp_path):
    db_path = tmp_path / "stamped0002.db"
    make_0002_database(db_path, drop_revision=False)
    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_0003(db_path)


def test_0002_no_revision_database_upgrades(tmp_path):
    db_path = tmp_path / "old0002.db"
    make_0002_database(db_path)
    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_0003(db_path)
    result = run_migrate(db_path)  # idempotent
    assert result.returncode == 0, result.stderr
    assert_0003(db_path)


def test_hybrid_head_create_all_on_0002_preserves_rows(tmp_path):
    db_path = tmp_path / "hybrid0002.db"
    make_0002_database(db_path, hybrid=True)
    result = run_migrate(db_path)
    assert result.returncode == 0, result.stderr
    assert_0003(db_path)
