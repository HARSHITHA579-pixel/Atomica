"""Shared to-do / routine logic used by both the REST API and Aura actions,
so an action taken in chat is identical to one taken in the UI.

To-do status semantics:
  pending    progress 0
  partial    0 < progress < 100
  completed  progress 100 (tick)
  cancelled  user marked it wrong / won't-do. Progress is kept for the
             record, but cancelled items are EXCLUDED from the productivity
             denominator and from pending/partial/completed counts (they are
             reported separately as `cancelled`). Setting progress or a
             non-cancelled status un-cancels the item.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m


def todo_status(t: m.TodoItem) -> str:
    if getattr(t, "cancelled", False):
        return "cancelled"
    return "completed" if t.progress >= 100 else "partial" if t.progress > 0 else "pending"


def todo_dict(t: m.TodoItem) -> dict:
    return {"id": t.id, "title": t.title, "progress": t.progress, "status": todo_status(t),
            "cancelled": bool(getattr(t, "cancelled", False)),
            "priority": t.priority, "dueDateKey": t.due_date_key, "dueTime": t.due_time,
            "sortOrder": t.sort_order}


def todos_payload(db: Session, user: m.User) -> dict:
    items = list(db.scalars(select(m.TodoItem).where(m.TodoItem.user_id == user.id)
                            .order_by(m.TodoItem.sort_order, m.TodoItem.created_at)))
    rows = [todo_dict(t) for t in items]
    active = [r for r in rows if r["status"] != "cancelled"]
    pct = round(sum(r["progress"] for r in active) / len(active)) if active else 0
    return {"items": rows, "productivityPct": pct, "total": len(rows),
            "completed": sum(1 for r in active if r["status"] == "completed"),
            "partial": sum(1 for r in active if r["status"] == "partial"),
            "pending": sum(1 for r in active if r["status"] == "pending"),
            "cancelled": sum(1 for r in rows if r["status"] == "cancelled")}


def apply_todo_fields(t: m.TodoItem, fields: dict) -> None:
    """Apply a validated patch. `status`/`cancelled`/`progress` interact:
    cancelled wins if explicitly set; otherwise a progress/status change
    un-cancels. Status also drives progress (completed=100, pending=0,
    partial keeps progress or defaults to 50)."""
    status = fields.pop("status", None)
    cancelled = fields.pop("cancelled", None)
    for field, value in fields.items():
        setattr(t, field, value)
    if status == "cancelled" or cancelled is True:
        t.cancelled = True
        return
    if cancelled is False or status is not None or "progress" in fields:
        t.cancelled = False
    if status == "completed":
        t.progress = 100
    elif status == "pending":
        t.progress = 0
    elif status == "partial" and not (0 < t.progress < 100):
        t.progress = 50
    t.progress = max(0, min(100, int(t.progress)))


def create_todo(db: Session, user: m.User, title: str, progress: int = 0, priority: str = "medium",
                due_date_key: str | None = None, due_time: str | None = None,
                status: str | None = None, cancelled: bool | None = None) -> m.TodoItem:
    count = len(list(db.scalars(select(m.TodoItem.id).where(m.TodoItem.user_id == user.id))))
    item = m.TodoItem(user_id=user.id, title=title.strip()[:200], progress=progress,
                      priority=priority, due_date_key=due_date_key, due_time=due_time,
                      sort_order=count)
    apply_todo_fields(item, {"status": status, "cancelled": cancelled} if (status or cancelled is not None) else {})
    db.add(item)
    db.flush()
    return item


def owned_todo(db: Session, user: m.User, todo_id: str) -> m.TodoItem | None:
    item = db.get(m.TodoItem, todo_id)
    return item if item is not None and item.user_id == user.id else None


def find_todo(db: Session, user: m.User, title_query: str) -> m.TodoItem | None:
    q = title_query.strip().lower()
    rows = list(db.scalars(select(m.TodoItem).where(m.TodoItem.user_id == user.id)
                           .order_by(m.TodoItem.created_at)))
    for r in rows:
        if r.title.lower() == q:
            return r
    matches = [r for r in rows if q in r.title.lower() or r.title.lower() in q]
    return matches[0] if len(matches) == 1 else None
