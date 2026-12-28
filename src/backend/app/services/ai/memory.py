"""Structured Aura memory: four separate stores, retrieved into the prompt.
No fine-tuning — adaptation is retrieval + explicit instructions only.

  profile      goals/preferences/tone (from user.memory + feedback tone)
  feedback     thumbs up/down + reasons -> avoid dismissed suggestions,
               keep what landed, adapt tone
  activity     derived live from real rows (habits done/skipped, energy
               trend, journal themes only — never raw text, to-do patterns)
  conversation per-conversation topic snapshot (last user requests)
"""
from collections import Counter
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.services import serializers as sz


def upsert_memory(db: Session, user: m.User, kind: str, key: str, value: dict) -> m.MemoryEntry:
    row = db.scalar(select(m.MemoryEntry).where(
        m.MemoryEntry.user_id == user.id, m.MemoryEntry.kind == kind, m.MemoryEntry.key == key))
    if row:
        row.value = value
    else:
        row = m.MemoryEntry(user_id=user.id, kind=kind, key=key, value=value)
        db.add(row)
    db.flush()
    return row


def record_feedback(db: Session, user: m.User, target_type: str, target_id: str | None,
                    rating: str, reason: str | None) -> m.Feedback:
    row = m.Feedback(user_id=user.id, target_type=target_type, target_id=target_id,
                     rating=rating, reason=(reason or "").strip()[:500] or None)
    db.add(row)
    db.flush()
    # Feedback memory: one rolling entry the prompt can honour.
    recent = list(db.scalars(select(m.Feedback).where(m.Feedback.user_id == user.id)
                             .order_by(m.Feedback.created_at.desc()).limit(20)))
    downs = [f.reason for f in recent if f.rating == "down" and f.reason]
    ups = sum(1 for f in recent if f.rating == "up")
    upsert_memory(db, user, "feedback", "summary",
                  {"avoid": downs[:5], "positiveCount": ups,
                   "negativeCount": sum(1 for f in recent if f.rating == "down")})
    return row


def activity_summary(db: Session, user: m.User, today_key: str) -> dict:
    today = date.fromisoformat(today_key)
    week = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    habits = list(db.scalars(select(m.Habit).where(
        m.Habit.user_id == user.id, m.Habit.archived.is_(False))))
    logs = list(db.scalars(select(m.HabitLog).where(
        m.HabitLog.user_id == user.id, m.HabitLog.date_key.in_(week))))
    done_today = {lg.habit_id for lg in logs if lg.date_key == today_key}
    energy = list(db.scalars(select(m.EnergyOverride).where(
        m.EnergyOverride.user_id == user.id, m.EnergyOverride.date_key.in_(week))
        .order_by(m.EnergyOverride.date_key)))
    journal = list(db.scalars(select(m.JournalEntry).where(m.JournalEntry.user_id == user.id)
                              .order_by(m.JournalEntry.created_at.desc()).limit(10)))
    todos = list(db.scalars(select(m.TodoItem).where(m.TodoItem.user_id == user.id)))
    themes = [t for t, _ in Counter(t for e in journal for t in (e.tags or [])).most_common(5)]
    return {
        "habitsTotal": len(habits),
        "habitsDoneToday": len(done_today),
        "habitsSkippedToday": [h.title for h in habits if h.id not in done_today][:5],
        "habitLogsThisWeek": len(logs),
        "energyScoresThisWeek": [e.computed_score for e in energy if e.computed_score is not None],
        "journalThemes": themes,
        "latestMood": journal[0].mood if journal else None,
        "todos": {
            "pending": sum(1 for t in todos if not t.cancelled and t.progress == 0),
            "partial": sum(1 for t in todos if not t.cancelled and 0 < t.progress < 100),
            "completed": sum(1 for t in todos if not t.cancelled and t.progress >= 100),
            "cancelled": sum(1 for t in todos if t.cancelled),
        },
    }


def memory_notes(db: Session, user: m.User, today_key: str) -> list[str]:
    """Prompt-ready notes. Caller must skip this in local-only mode
    (build_context also drops notes when minimal)."""
    notes: list[str] = []
    mem = sz.memory_dict(user.memory)
    if mem.get("goals"):
        notes.append("Profile goals: " + "; ".join(mem["goals"][:5]))
    if mem.get("preferences"):
        notes.append("Profile preferences: " + "; ".join(mem["preferences"][:5]))
    notes.append(f"Preferred tone: {user.companion_tone}.")
    fb = db.scalar(select(m.MemoryEntry).where(
        m.MemoryEntry.user_id == user.id, m.MemoryEntry.kind == "feedback",
        m.MemoryEntry.key == "summary"))
    if fb:
        for reason in (fb.value or {}).get("avoid", [])[:5]:
            notes.append(f"User dismissed a suggestion because: {reason}. Do not repeat that kind of suggestion.")
        if (fb.value or {}).get("positiveCount"):
            notes.append("User liked previous replies in this style; keep it.")
    act = activity_summary(db, user, today_key)
    upsert_memory(db, user, "activity", "latest", act)
    notes.append(
        f"Activity (7d): {act['habitLogsThisWeek']} habit completions; today "
        f"{act['habitsDoneToday']}/{act['habitsTotal']} habits done"
        + (f"; still open: {', '.join(act['habitsSkippedToday'])}" if act["habitsSkippedToday"] else "")
        + f"; to-dos pending {act['todos']['pending']}, partial {act['todos']['partial']}, "
          f"completed {act['todos']['completed']}, cancelled {act['todos']['cancelled']}.")
    if act["energyScoresThisWeek"]:
        notes.append("Saved energy scores this week: "
                     + ", ".join(str(s) for s in act["energyScoresThisWeek"]) + ".")
    if act["journalThemes"]:
        notes.append("Journal themes (not raw text): " + ", ".join(act["journalThemes"]) + ".")
    conv = list(db.scalars(select(m.MemoryEntry).where(
        m.MemoryEntry.user_id == user.id, m.MemoryEntry.kind == "conversation")
        .order_by(m.MemoryEntry.updated_at.desc()).limit(3)))
    for c in conv:
        topics = (c.value or {}).get("recentRequests") or []
        if topics:
            notes.append("Recent conversation topics: " + "; ".join(topics[-3:]) + ".")
    return notes[:12]
