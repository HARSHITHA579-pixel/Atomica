"""Aura actions: intent -> real, user-scoped DB operation via the same
service layer as the REST APIs. Confirmations are generated from the actual
DB result; failures are surfaced, never papered over. Deletes only ever
create a PendingAction — nothing is deleted before explicit confirmation.
"""
import re
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.services import habits as hb
from app.services import productivity as prod
from app.services.ai.providers import extract_intent_llm

PENDING_TTL_MINUTES = 15


def _clean_title(raw: str) -> str:
    t = raw.strip().strip("\"'").rstrip(".!")
    t = re.sub(r"^(a|an|the)\s+", "", t, flags=re.I)
    return t[:200].strip()


def parse_intent(text: str) -> dict:
    """Deterministic parser (works with mock / no LLM)."""
    t = " ".join(text.strip().split())
    low = t.lower()

    if re.search(r"\b(weekly|week)\b.*\b(analysis|summary|review|progress)\b|\bhow was my week\b", low):
        return {"intent": "weekly_analysis", "title": None, "progress": None}
    if re.search(r"\b(list|show|what are|what's|whats)\b.*\b(pending|open|remaining|left)\b.*\b(tasks?|to-?dos?)\b"
                 r"|\bpending tasks?\b|\bwhat('s| is) left\b", low):
        return {"intent": "list_pending", "title": None, "progress": None}

    mdel = re.match(r"(?:please\s+)?(?:delete|remove)\s+(?:the\s+)?(habit|task|to-?do)\s+(?:called\s+|named\s+)?(.+)", low)
    if mdel:
        kind = "habit" if mdel.group(1) == "habit" else "todo"
        return {"intent": f"delete_{kind}", "title": _clean_title(t[mdel.start(2):]), "progress": None}
    mdel = re.match(r"(?:please\s+)?(?:delete|remove)\s+(.+)", low)
    if mdel:
        return {"intent": "delete_todo", "title": _clean_title(t[mdel.start(1):]), "progress": None}

    mcan = re.match(r"(?:please\s+)?cancel\s+(?:the\s+)?(?:task|to-?do)\s+(?:called\s+|named\s+)?(.+)", low)
    if mcan:
        return {"intent": "cancel_todo", "title": _clean_title(t[mcan.start(1):]), "progress": None}

    mprog = re.search(r"(?:set|mark|update)\s+(?:the\s+)?(?:task\s+|to-?do\s+)?(.+?)\s+(?:to\s+)?(\d{1,3})\s*%(?:\s+done)?$", low)
    if mprog:
        return {"intent": "set_todo_progress", "title": _clean_title(t[mprog.start(1):mprog.end(1)]),
                "progress": max(0, min(100, int(mprog.group(2))))}

    mtick = re.match(r"(?:please\s+)?(?:tick|complete|finish|mark)\s+(?:off\s+)?(?:the\s+)?(habit|task|to-?do)?\s*(.+?)(?:\s+as\s+(?:done|complete|completed))?$", low)
    if mtick and ("done" in low or "complete" in low or "tick" in low or "finish" in low):
        kind = mtick.group(1)
        title = _clean_title(t[mtick.start(2):mtick.end(2)])
        title = re.sub(r"\s+as\s+(done|complete|completed)$", "", title, flags=re.I)
        intent = "complete_habit" if kind == "habit" else "complete_todo" if kind else "complete_any"
        return {"intent": intent, "title": title, "progress": 100}
    mdone = re.match(r"(?:i\s+)?(?:did|finished|completed)\s+(?:the\s+)?(habit\s+)?(.+)", low)
    if mdone:
        return {"intent": "complete_habit" if mdone.group(1) else "complete_any",
                "title": _clean_title(t[mdone.start(2):]), "progress": 100}

    mhab = re.match(r"(?:please\s+)?(?:create|add|start|new)\s+(?:a\s+)?habit\s*(?:called\s+|named\s+|to\s+|:)?\s*(.+)", low)
    if mhab:
        return {"intent": "create_habit", "title": _clean_title(t[mhab.start(1):]), "progress": None}
    mtodo = re.match(r"(?:please\s+)?(?:create|add)\s+(?:a\s+)?(?:task|to-?do)\s*(?:called\s+|named\s+|to\s+|:)?\s*(.+)", low)
    if mtodo:
        return {"intent": "create_todo", "title": _clean_title(t[mtodo.start(1):]), "progress": None}
    mrem = re.match(r"(?:please\s+)?remind me to\s+(.+)", low)
    if mrem:
        return {"intent": "create_todo", "title": _clean_title(t[mrem.start(1):]), "progress": None}
    return {"intent": "chat", "title": None, "progress": None}


def resolve_intent(text: str, db=None) -> dict:
    """LLM structured intent when configured; deterministic otherwise.
    A deterministic action match wins over an LLM 'chat' (never lose an
    explicit command), and vice versa an LLM action is honoured."""
    det = parse_intent(text)
    if det["intent"] != "chat":
        # Explicit command: never wait on (or depend on) the LLM/Kaggle
        # tunnel — actions must work when it is off.
        return det
    llm = extract_intent_llm(text, db=db)
    if llm is None:
        return det
    if llm["intent"] == "chat" and det["intent"] != "chat":
        return det
    if llm["intent"] != "chat" and not llm.get("title") and det.get("title"):
        llm["title"] = det["title"]
    return llm


def _action(type_: str, status: str, summary: str) -> dict:
    return {"type": type_, "status": status, "summary": summary}


def weekly_analysis(db: Session, user: m.User, today_key: str) -> str:
    today = date.fromisoformat(today_key)
    week = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    habits = list(db.scalars(select(m.Habit).where(
        m.Habit.user_id == user.id, m.Habit.archived.is_(False))))
    logs = list(db.scalars(select(m.HabitLog).where(
        m.HabitLog.user_id == user.id, m.HabitLog.date_key.in_(week))))
    possible = len(habits) * 7
    pct = round(100 * len(logs) / possible) if possible else 0
    payload = prod.todos_payload(db, user)
    energy = [e.computed_score for e in db.scalars(select(m.EnergyOverride).where(
        m.EnergyOverride.user_id == user.id, m.EnergyOverride.date_key.in_(week)))
        if e.computed_score is not None]
    journal = list(db.scalars(select(m.JournalEntry).where(
        m.JournalEntry.user_id == user.id, m.JournalEntry.date_key.in_(week))))
    parts = [f"This week: {len(logs)} habit completion(s)"
             + (f" ({pct}% of {possible} possible)" if possible else "")
             + f"; to-dos {payload['completed']} completed, {payload['partial']} partial, "
               f"{payload['pending']} pending, {payload['cancelled']} cancelled "
               f"(productivity {payload['productivityPct']}%)"]
    if energy:
        parts.append(f"saved energy averaged {round(sum(energy) / len(energy))}/100 over {len(energy)} day(s)")
    parts.append(f"{len(journal)} journal entr{'y' if len(journal) == 1 else 'ies'}")
    return "; ".join(parts) + "."


def execute_intent(db: Session, user: m.User, intent: dict, today_key: str,
                   conversation_id: str | None = None) -> dict:
    """Returns {actions, pendingAction, refresh, reply|None}.
    reply is set only when the action result itself is the answer."""
    kind, title = intent.get("intent", "chat"), (intent.get("title") or "").strip()
    out = {"actions": [], "pendingAction": None, "refresh": [], "reply": None}
    if kind == "chat":
        return out

    def fail(summary: str):
        out["actions"].append(_action(kind, "failed", summary))
        out["reply"] = summary
        return out

    try:
        if kind == "create_habit":
            if len(title) < 2:
                return fail("I couldn't tell what habit to create — try 'add habit Read 10 pages'.")
            habit = hb.create_habit(db, user, title=title, cue="At a time that suits you")
            db.flush()
            out["actions"].append(_action(kind, "done", f"Created habit '{habit.title}'."))
            out["refresh"] = ["habits"]
        elif kind == "create_todo":
            if not title:
                return fail("I couldn't tell what task to add — try 'add task Buy milk'.")
            item = prod.create_todo(db, user, title)
            db.flush()
            out["actions"].append(_action(kind, "done", f"Added to-do '{item.title}'."))
            out["refresh"] = ["todos"]
        elif kind in ("complete_habit", "complete_todo", "complete_any"):
            habit = hb.find_habit(db, user, title) if kind != "complete_todo" else None
            todo = prod.find_todo(db, user, title) if kind != "complete_habit" and not habit else None
            if habit:
                hb.toggle_habit(db, user, habit, today_key, True)
                out["actions"].append(_action("complete_habit", "done",
                                              f"Marked habit '{habit.title}' complete for today."))
                out["refresh"] = ["habits"]
            elif todo:
                prod.apply_todo_fields(todo, {"progress": 100})
                db.flush()
                out["actions"].append(_action("complete_todo", "done",
                                              f"Marked to-do '{todo.title}' complete (100%)."))
                out["refresh"] = ["todos"]
            else:
                return fail(f"I couldn't find a {'habit' if kind == 'complete_habit' else 'task'} matching '{title}', so nothing was changed.")
        elif kind == "set_todo_progress":
            todo = prod.find_todo(db, user, title)
            if not todo:
                return fail(f"I couldn't find a task matching '{title}', so nothing was changed.")
            prod.apply_todo_fields(todo, {"progress": intent.get("progress") or 0})
            db.flush()
            out["actions"].append(_action(kind, "done",
                                          f"Set '{todo.title}' to {todo.progress}% ({prod.todo_status(todo)})."))
            out["refresh"] = ["todos"]
        elif kind == "cancel_todo":
            todo = prod.find_todo(db, user, title)
            if not todo:
                return fail(f"I couldn't find a task matching '{title}', so nothing was changed.")
            prod.apply_todo_fields(todo, {"status": "cancelled"})
            db.flush()
            out["actions"].append(_action(kind, "done",
                                          f"Cancelled '{todo.title}'. It no longer counts toward productivity."))
            out["refresh"] = ["todos"]
        elif kind in ("delete_todo", "delete_habit"):
            target = (prod.find_todo(db, user, title) if kind == "delete_todo"
                      else hb.find_habit(db, user, title))
            if not target:
                return fail(f"I couldn't find a {'task' if kind == 'delete_todo' else 'habit'} matching '{title}', so nothing was deleted.")
            summary = f"Delete {'to-do' if kind == 'delete_todo' else 'habit'} '{target.title}'?"
            pending = m.PendingAction(
                user_id=user.id, conversation_id=conversation_id, type=kind,
                payload={"id": target.id, "title": target.title}, summary=summary,
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=PENDING_TTL_MINUTES))
            db.add(pending)
            db.flush()
            out["actions"].append(_action(kind, "pending_confirmation", summary))
            out["pendingAction"] = {"id": pending.id, "summary": summary,
                                    "expiresAt": pending.expires_at.isoformat().replace("+00:00", "Z")}
            out["reply"] = summary + " Confirm to delete it, or cancel to keep it. Nothing is deleted yet."
            return out
        elif kind == "list_pending":
            payload = prod.todos_payload(db, user)
            open_items = [r for r in payload["items"] if r["status"] in ("pending", "partial")]
            if open_items:
                listing = "; ".join(f"{r['title']} ({r['progress']}%)" for r in open_items)
                summary = f"You have {len(open_items)} open task(s): {listing}."
            else:
                summary = "You have no pending tasks."
            out["actions"].append(_action(kind, "done", summary))
            out["reply"] = summary
            return out
        elif kind == "weekly_analysis":
            summary = weekly_analysis(db, user, today_key)
            out["actions"].append(_action(kind, "done", summary))
            out["reply"] = summary
            return out
        else:
            return fail(f"I don't know how to do '{kind}' yet, so nothing was changed.")
    except Exception as exc:  # noqa: BLE001 - surface, never fake success
        db.rollback()
        return fail(f"That didn't work ({type(exc).__name__}), so nothing was changed.")
    out["reply"] = " ".join(a["summary"] for a in out["actions"])
    return out


def resolve_pending(db: Session, user: m.User, pending: m.PendingAction, confirm: bool) -> dict:
    """Confirm/cancel a pending destructive action. Caller checks ownership."""
    now = datetime.now(timezone.utc)
    expires = pending.expires_at if pending.expires_at.tzinfo else pending.expires_at.replace(tzinfo=timezone.utc)
    if pending.status != "pending":
        return {"action": _action(pending.type, "failed",
                                  f"This action was already {pending.status}."),
                "refresh": [], "conflict": True}
    if now > expires:
        pending.status, pending.resolved_at = "expired", now
        db.flush()
        return {"action": _action(pending.type, "failed",
                                  "This confirmation expired, so nothing was deleted."),
                "refresh": [], "conflict": True}
    if not confirm:
        pending.status, pending.resolved_at = "cancelled", now
        db.flush()
        return {"action": _action(pending.type, "done",
                                  f"Cancelled — '{pending.payload.get('title', '')}' was kept."),
                "refresh": [], "conflict": False}
    target_id = pending.payload.get("id", "")
    if pending.type == "delete_todo":
        todo = prod.owned_todo(db, user, target_id)
        if not todo:
            pending.status, pending.resolved_at = "failed", now
            db.flush()
            return {"action": _action(pending.type, "failed", "That to-do no longer exists."),
                    "refresh": [], "conflict": True}
        title = todo.title
        db.delete(todo)
        refresh = ["todos"]
    else:
        habit = hb.owned_habit(db, user, target_id)
        if not habit:
            pending.status, pending.resolved_at = "failed", now
            db.flush()
            return {"action": _action(pending.type, "failed", "That habit no longer exists."),
                    "refresh": [], "conflict": True}
        title = habit.title
        habit.archived = True
        refresh = ["habits"]
    pending.status, pending.resolved_at = "confirmed", now
    db.flush()
    return {"action": _action(pending.type, "done", f"Deleted '{title}'."),
            "refresh": refresh, "conflict": False}
