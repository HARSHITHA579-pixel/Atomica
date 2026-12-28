"""Pure streak logic. `done` is the set of YYYY-MM-DD keys on which a habit was completed."""
from datetime import date, timedelta

from app.services.timeutil import to_key


def _is_active(d: date, frequency: str) -> bool:
    return not (frequency == "Weekdays" and d.weekday() >= 5)


def _active_on_or_before(d: date, frequency: str) -> date:
    while not _is_active(d, frequency):
        d -= timedelta(days=1)
    return d


def _prev_active(d: date, frequency: str) -> date:
    return _active_on_or_before(d - timedelta(days=1), frequency)


def current_streak(done: set[str], today: date, frequency: str = "Daily") -> int:
    """Consecutive active days ending today (or yesterday if today isn't done yet).
    '5x / week' and '3x / week' are treated like Daily in this MVP."""
    cursor = _active_on_or_before(today, frequency)
    if cursor == today and to_key(cursor) not in done:
        cursor = _prev_active(cursor, frequency)
    count = 0
    while to_key(cursor) in done:
        count += 1
        cursor = _prev_active(cursor, frequency)
    return count


def best_streak(done: set[str], frequency: str = "Daily") -> int:
    days = sorted(d for d in (date.fromisoformat(k) for k in done) if _is_active(d, frequency))
    best = run = 0
    prev: date | None = None
    for d in days:
        run = run + 1 if prev is not None and _prev_active(d, frequency) == prev else 1
        best = max(best, run)
        prev = d
    return best


def week_flags(done: set[str], today: date) -> list[bool]:
    monday = today - timedelta(days=today.weekday())
    return [to_key(monday + timedelta(days=i)) in done for i in range(7)]


# ---- DB operations shared by the habits API and Aura actions ----
from datetime import datetime, timezone  # noqa: E402

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import models as _m  # noqa: E402


def create_habit(db: Session, user: _m.User, *, title: str, cue: str = "After my morning drink",
                 identity_tag: str = "Consistent Mover", kind: str = "positive",
                 classification: str | None = None, category: str = "vitality",
                 time_of_day: str = "anytime", frequency: str = "Daily",
                 target_label: str = "", target_minutes: int = 10) -> _m.Habit:
    classification = classification or ("negative" if kind == "reduce" else "positive")
    kind = "reduce" if classification == "negative" else "positive"
    habit = _m.Habit(user_id=user.id, title=title.strip()[:80], cue=cue[:140],
                     identity_tag=identity_tag or "Consistent Mover", kind=kind,
                     classification=classification, category=category, time_of_day=time_of_day,
                     frequency=frequency, target_label=target_label or f"{target_minutes} min",
                     target_minutes=target_minutes)
    db.add(habit)
    db.flush()
    return habit


def owned_habit(db: Session, user: _m.User, habit_id: str) -> _m.Habit | None:
    h = db.get(_m.Habit, habit_id)
    return h if h is not None and h.user_id == user.id and not h.archived else None


def find_habit(db: Session, user: _m.User, title_query: str) -> _m.Habit | None:
    q = title_query.strip().lower()
    rows = list(db.scalars(select(_m.Habit).where(
        _m.Habit.user_id == user.id, _m.Habit.archived.is_(False)).order_by(_m.Habit.created_at)))
    for r in rows:
        if r.title.lower() == q:
            return r
    matches = [r for r in rows if q in r.title.lower() or r.title.lower() in q]
    return matches[0] if len(matches) == 1 else None


def toggle_habit(db: Session, user: _m.User, habit: _m.Habit, date_key: str,
                 completed: bool, completed_minutes: int | None = None) -> _m.HabitLog | None:
    """User-scoped log upsert/delete. Returns the log when completed."""
    existing = db.scalar(select(_m.HabitLog).where(
        _m.HabitLog.habit_id == habit.id, _m.HabitLog.user_id == user.id,
        _m.HabitLog.date_key == date_key))
    if not completed:
        if existing:
            db.delete(existing)
            db.flush()
        return None
    minutes = completed_minutes if completed_minutes else habit.target_minutes
    status = "Avoided" if habit.kind == "reduce" else "Completed"
    if existing:
        existing.completed_minutes, existing.status = minutes, status
        existing.logged_at = datetime.now(timezone.utc)
        db.flush()
        return existing
    log = _m.HabitLog(user_id=user.id, habit_id=habit.id, date_key=date_key,
                      completed_minutes=minutes, status=status, note=habit.cue)
    db.add(log)
    db.flush()
    return log
