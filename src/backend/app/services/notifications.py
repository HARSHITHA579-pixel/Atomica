"""Notification generation: rule-based from real data, deduped, rate-limited,
quiet-hours and per-category preferences honoured. Generation happens on
fetch / explicit endpoint (no cron assumed). Push subscriptions are stored
only — sending needs VAPID keys, which are not configured by default."""
import hashlib
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.services import serializers as sz
from app.services import timeutil as tu

MAX_GENERATED_PER_DAY = 4
DEFAULT_PREFS = {"habits": True, "todos": True, "goals": True, "gentle": True,
                 "quietStart": "22:00", "quietEnd": "07:00", "browserPush": False}


def get_prefs(db: Session, user: m.User) -> m.NotificationPreference:
    row = db.get(m.NotificationPreference, user.id)
    if row is None:
        row = m.NotificationPreference(user_id=user.id)
        db.add(row)
        db.flush()
    return row


def prefs_dict(row: m.NotificationPreference) -> dict:
    return {"habits": bool(row.habits), "todos": bool(row.todos), "goals": bool(row.goals),
            "gentle": bool(row.gentle), "quietStart": row.quiet_start,
            "quietEnd": row.quiet_end, "browserPush": bool(row.browser_push)}


def in_quiet_hours(prefs: m.NotificationPreference, local: datetime) -> bool:
    start = time.fromisoformat(prefs.quiet_start)
    end = time.fromisoformat(prefs.quiet_end)
    now_t = local.timetz().replace(tzinfo=None)
    if start == end:
        return False
    if start < end:
        return start <= now_t < end
    return now_t >= start or now_t < end  # wraps midnight


def notification_dict(n: m.Notification) -> dict:
    return {"id": n.id, "category": n.category or n.kind, "title": n.title, "body": n.body,
            "createdAt": tu.as_utc(n.created_at).isoformat().replace("+00:00", "Z"),
            "readAt": (tu.as_utc(n.read_at).isoformat().replace("+00:00", "Z")
                       if n.read_at else None)}


def list_notifications(db: Session, user: m.User, limit: int = 50) -> list[dict]:
    rows = list(db.scalars(select(m.Notification).where(m.Notification.user_id == user.id)
                           .order_by(m.Notification.created_at.desc()).limit(limit)))
    return [notification_dict(n) for n in rows]


def generate(db: Session, user: m.User, tz_name: str, today_key: str,
             now: datetime | None = None) -> list[m.Notification]:
    """Create today's notifications from real state. Returns newly created."""
    now = tu.as_utc(now or datetime.now(timezone.utc))
    local = now.astimezone(tu.get_zone(tz_name))
    prefs = get_prefs(db, user)
    if in_quiet_hours(prefs, local):
        return []
    today = date.fromisoformat(today_key)
    day_start = datetime.combine(today, time.min, tzinfo=tu.get_zone(tz_name)).astimezone(timezone.utc)
    created_today = len(list(db.scalars(select(m.Notification.id).where(
        m.Notification.user_id == user.id, m.Notification.dedupe_key.is_not(None),
        m.Notification.created_at >= day_start))))
    budget = MAX_GENERATED_PER_DAY - created_today
    if budget <= 0:
        return []

    candidates: list[tuple[str, str, str, str]] = []  # category, dedupe, title, body
    if prefs.habits:
        habits = list(db.scalars(select(m.Habit).where(
            m.Habit.user_id == user.id, m.Habit.archived.is_(False))))
        done = {lg.habit_id for lg in db.scalars(select(m.HabitLog).where(
            m.HabitLog.user_id == user.id, m.HabitLog.date_key == today_key))}
        open_habits = [h for h in habits if h.id not in done]
        if open_habits:
            candidates.append((
                "habits", f"habits:{today_key}", "Habits still open today",
                f"{len(open_habits)} of {len(habits)} habits are still open. "
                f"Smallest next step: {open_habits[0].title}."))
    if prefs.todos:
        todos = list(db.scalars(select(m.TodoItem).where(
            m.TodoItem.user_id == user.id, m.TodoItem.cancelled.is_(False),
            m.TodoItem.progress < 100).order_by(m.TodoItem.created_at)))
        if todos:
            overdue = [t for t in todos if t.due_date_key and t.due_date_key < today_key]
            digest = hashlib.sha1(",".join(sorted(t.id for t in todos)).encode()).hexdigest()[:10]
            body = (f"{len(overdue)} task(s) are overdue. " if overdue else "") + \
                f"{len(todos)} open task(s), starting with '{todos[0].title}' ({todos[0].progress}%)."
            candidates.append(("todos", f"todos:{today_key}:{digest}", "Pending to-dos", body))
    if prefs.goals:
        goals = sz.memory_dict(user.memory).get("goals") or []
        week_key = (today - timedelta(days=today.weekday())).isoformat()
        if goals:
            candidates.append((
                "goals", f"goals:{week_key}", "Your goal this week",
                f"'{goals[0]}' — one small step today keeps it moving."))
    if prefs.gentle:
        candidates.append((
            "gentle", f"gentle:{today_key}", "A gentle check-in",
            "How is your energy today? A two-minute reset counts."))

    created: list[m.Notification] = []
    for category, dedupe, title, body in candidates:
        if len(created) >= budget:
            break
        exists = db.scalar(select(m.Notification.id).where(
            m.Notification.user_id == user.id, m.Notification.dedupe_key == dedupe))
        if exists:
            continue
        row = m.Notification(user_id=user.id, kind=category[:10], category=category,
                             title=title, body=body, dedupe_key=dedupe)
        db.add(row)
        db.flush()
        created.append(row)
    return created
