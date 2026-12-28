"""Daily routine checklist, productivity to-dos, habit rewards, user preferences.
All records are user-scoped; routine completion is stored per-day separately from the recurring item."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.core.db import get_db
from app.core.envelope import ApiError, respond
from app.deps import current_user, resolve_today
from app.schemas import PreferencesIn, RewardIn, RoutineIn, RoutinePatchIn, RoutineToggleIn, TodoIn, TodoPatchIn
from app.services.rewards import evaluate_reward, reward_dict

router = APIRouter(prefix="/v1", tags=["productivity"])


def _routine_dict(item: m.RoutineItem, completed: bool) -> dict:
    return {"id": item.id, "title": item.title, "timeOfDay": item.time_of_day,
            "sortOrder": item.sort_order, "completed": completed}


def _todo_dict(t: m.TodoItem) -> dict:
    status = "completed" if t.progress >= 100 else "partial" if t.progress > 0 else "pending"
    return {"id": t.id, "title": t.title, "progress": t.progress, "status": status,
            "priority": t.priority, "dueDateKey": t.due_date_key, "dueTime": t.due_time,
            "sortOrder": t.sort_order}


def _routines_payload(db: Session, user: m.User, date_key: str) -> dict:
    items = list(db.scalars(select(m.RoutineItem).where(
        m.RoutineItem.user_id == user.id, m.RoutineItem.archived.is_(False)
    ).order_by(m.RoutineItem.sort_order, m.RoutineItem.time_of_day, m.RoutineItem.created_at)))
    done = {c.routine_item_id: c.completed for c in db.scalars(select(m.RoutineCompletion).where(
        m.RoutineCompletion.user_id == user.id, m.RoutineCompletion.date_key == date_key))}
    rows = [_routine_dict(i, bool(done.get(i.id))) for i in items]
    completed = sum(1 for r in rows if r["completed"])
    return {"dateKey": date_key, "items": rows, "total": len(rows), "completed": completed,
            "remaining": len(rows) - completed,
            "completionPct": round(100 * completed / len(rows)) if rows else 0}


def _owned_routine(db: Session, user: m.User, item_id: str) -> m.RoutineItem:
    item = db.get(m.RoutineItem, item_id)
    if item is None or item.user_id != user.id or item.archived:
        raise ApiError("NOT_FOUND", "Routine item not found.", 404)
    return item


def _owned_todo(db: Session, user: m.User, todo_id: str) -> m.TodoItem:
    item = db.get(m.TodoItem, todo_id)
    if item is None or item.user_id != user.id:
        raise ApiError("NOT_FOUND", "To-do not found.", 404)
    return item


@router.get("/routines")
def list_routines(request: Request, dateKey: str | None = None,
                  user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    return respond(request, _routines_payload(db, user, resolve_today(request, user, dateKey)))


@router.post("/routines")
def create_routine(body: RoutineIn, request: Request, user: m.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    count = len(list(db.scalars(select(m.RoutineItem.id).where(
        m.RoutineItem.user_id == user.id, m.RoutineItem.archived.is_(False)))))
    item = m.RoutineItem(user_id=user.id, title=body.title, time_of_day=body.time_of_day,
                         sort_order=body.sort_order if body.sort_order is not None else count)
    db.add(item)
    db.commit()
    return respond(request, _routine_dict(item, False), 201)


@router.patch("/routines/{item_id}")
def update_routine(item_id: str, body: RoutinePatchIn, request: Request,
                   user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    item = _owned_routine(db, user, item_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(item, field, value)
    db.commit()
    return respond(request, _routine_dict(item, False))


@router.delete("/routines/{item_id}")
def delete_routine(item_id: str, request: Request, user: m.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    item = _owned_routine(db, user, item_id)
    item.archived = True
    db.commit()
    return respond(request, {"deletedId": item.id})


@router.post("/routines/{item_id}/toggle")
def toggle_routine(item_id: str, body: RoutineToggleIn, request: Request,
                   user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    item = _owned_routine(db, user, item_id)
    date_key = resolve_today(request, user, body.date_key)
    row = db.scalar(select(m.RoutineCompletion).where(
        m.RoutineCompletion.routine_item_id == item.id, m.RoutineCompletion.date_key == date_key))
    if row:
        row.completed = body.completed
    else:
        db.add(m.RoutineCompletion(user_id=user.id, routine_item_id=item.id,
                                   date_key=date_key, completed=body.completed))
    db.commit()
    return respond(request, _routines_payload(db, user, date_key))


@router.get("/todos")
def list_todos(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    items = list(db.scalars(select(m.TodoItem).where(m.TodoItem.user_id == user.id)
                            .order_by(m.TodoItem.sort_order, m.TodoItem.created_at)))
    rows = [_todo_dict(t) for t in items]
    pct = round(sum(r["progress"] for r in rows) / len(rows)) if rows else 0
    return respond(request, {"items": rows, "productivityPct": pct, "total": len(rows),
                             "completed": sum(1 for r in rows if r["progress"] >= 100),
                             "partial": sum(1 for r in rows if 0 < r["progress"] < 100),
                             "pending": sum(1 for r in rows if r["progress"] == 0)})


@router.post("/todos")
def create_todo(body: TodoIn, request: Request, user: m.User = Depends(current_user),
                db: Session = Depends(get_db)):
    count = len(list(db.scalars(select(m.TodoItem.id).where(m.TodoItem.user_id == user.id))))
    item = m.TodoItem(user_id=user.id, title=body.title, progress=body.progress, priority=body.priority,
                      due_date_key=body.due_date_key, due_time=body.due_time, sort_order=count)
    db.add(item)
    db.commit()
    return respond(request, _todo_dict(item), 201)


@router.patch("/todos/{todo_id}")
def update_todo(todo_id: str, body: TodoPatchIn, request: Request,
                user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    item = _owned_todo(db, user, todo_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(item, field, value)
    db.commit()
    return respond(request, _todo_dict(item))


@router.delete("/todos/{todo_id}")
def delete_todo(todo_id: str, request: Request, user: m.User = Depends(current_user),
                db: Session = Depends(get_db)):
    item = _owned_todo(db, user, todo_id)
    db.delete(item)
    db.commit()
    return respond(request, {"deletedId": todo_id})


def _rewards_payload(db: Session, user: m.User, today_key: str) -> list[dict]:
    rewards = list(db.scalars(select(m.HabitReward).where(m.HabitReward.user_id == user.id)
                              .order_by(m.HabitReward.created_at.desc())))
    changed = False
    out = []
    for r in rewards:
        if evaluate_reward(db, r, today_key):
            changed = True
        habit = db.get(m.Habit, r.habit_id)
        out.append(reward_dict(r, habit.title if habit else "Habit"))
    if changed:
        db.commit()
    return out


@router.get("/rewards")
def list_rewards(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    return respond(request, {"items": _rewards_payload(db, user, resolve_today(request, user))})


@router.post("/rewards/{reward_id}/claim")
def claim_reward(reward_id: str, request: Request, user: m.User = Depends(current_user),
                 db: Session = Depends(get_db)):
    reward = db.get(m.HabitReward, reward_id)
    if reward is None or reward.user_id != user.id:
        raise ApiError("NOT_FOUND", "Reward not found.", 404)
    evaluate_reward(db, reward, resolve_today(request, user))
    if not reward.achieved_date_key:
        raise ApiError("CONFLICT", "This reward milestone has not been completed yet.", 409)
    reward.claimed = True
    reward.claimed_at = datetime.now(timezone.utc)
    db.commit()
    habit = db.get(m.Habit, reward.habit_id)
    return respond(request, reward_dict(reward, habit.title if habit else "Habit"))


@router.post("/rewards/reminders/check")
def reward_reminders(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """At most two gentle reminders, at least a day apart, for achieved-but-unclaimed rewards."""
    today_key = resolve_today(request, user)
    items = _rewards_payload(db, user, today_key)
    now = datetime.now(timezone.utc)
    due = []
    for r in db.scalars(select(m.HabitReward).where(
            m.HabitReward.user_id == user.id, m.HabitReward.claimed.is_(False),
            m.HabitReward.achieved_date_key.is_not(None))):
        if r.reminder_count >= 2:
            continue
        last = r.last_reminded_at
        if last is not None:
            last = last if last.tzinfo else last.replace(tzinfo=timezone.utc)
            if now - last < timedelta(days=1):
                continue
        r.reminder_count += 1
        r.last_reminded_at = now
        habit = db.get(m.Habit, r.habit_id)
        due.append(reward_dict(r, habit.title if habit else "Habit"))
    db.commit()
    return respond(request, {"reminders": due, "items": items})


@router.get("/preferences")
def get_preferences(request: Request, user: m.User = Depends(current_user)):
    prefs = user.preferences or {}
    return respond(request, {
        "createHabitTourCompleted": bool(prefs.get("createHabitTourCompleted")),
        "twoMinuteOnboardingCompleted": bool(prefs.get("twoMinuteOnboardingCompleted")),
    })


@router.patch("/preferences")
def patch_preferences(body: PreferencesIn, request: Request, user: m.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    prefs = dict(user.preferences or {})
    if body.create_habit_tour_completed is not None:
        prefs["createHabitTourCompleted"] = body.create_habit_tour_completed
    if body.two_minute_onboarding_completed is not None:
        prefs["twoMinuteOnboardingCompleted"] = body.two_minute_onboarding_completed
    user.preferences = prefs
    db.commit()
    return get_preferences(request, user)


@router.post("/rewards")
def create_reward(body: RewardIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    habit = db.get(m.Habit, body.habit_id)
    if habit is None or habit.user_id != user.id or habit.archived:
        raise ApiError("NOT_FOUND", "Habit not found.", 404)
    from app.services.rewards import milestone_for
    target, label = milestone_for(habit.frequency, habit.kind)
    reward = m.HabitReward(user_id=user.id, habit_id=habit.id, reward_text=body.reward_text.strip(),
                           milestone_label=label, target_count=target, window_days=7,
                           start_date_key=resolve_today(request, user))
    db.add(reward)
    db.commit()
    return respond(request, reward_dict(reward, habit.title), 201)
