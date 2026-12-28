"""First-milestone rewards tied to habit frequency. Pure helpers + DB evaluation."""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m

TARGETS = {"Daily": 7, "Weekdays": 5, "5x / week": 5, "3x / week": 3}


def milestone_for(frequency: str, kind: str) -> tuple[int, str]:
    target = TARGETS.get(frequency, 7)
    verb = "Avoid/reduce on" if kind == "reduce" else "Complete"
    if frequency == "Daily":
        label = f"{verb} the daily target on 7 days in the first 7 days"
    elif frequency == "Weekdays":
        label = f"{verb} 5 weekday sessions in the first 7 days"
    else:
        label = f"{verb} {target} scheduled sessions in the first 7 days"
    return target, label


def reward_dict(r: m.HabitReward, habit_title: str) -> dict:
    return {
        "id": r.id, "habitId": r.habit_id, "habitTitle": habit_title, "reward": r.reward_text,
        "milestone": r.milestone_label, "targetCount": r.target_count, "windowDays": r.window_days,
        "startDateKey": r.start_date_key, "achievedDateKey": r.achieved_date_key,
        "achieved": r.achieved_date_key is not None, "claimed": r.claimed,
        "reminderCount": r.reminder_count,
    }


def evaluate_reward(db: Session, reward: m.HabitReward, today_key: str) -> bool:
    """Mark achieved when enough logs exist inside the first window. Returns True if newly achieved."""
    if reward.achieved_date_key:
        return False
    start = date.fromisoformat(reward.start_date_key)
    end = start + timedelta(days=reward.window_days - 1)
    logs = list(db.scalars(select(m.HabitLog.date_key).where(
        m.HabitLog.habit_id == reward.habit_id, m.HabitLog.user_id == reward.user_id).order_by(m.HabitLog.date_key)))
    in_window = [k for k in logs if start <= date.fromisoformat(k) <= end]
    if len(in_window) >= reward.target_count:
        reward.achieved_date_key = in_window[reward.target_count - 1]
        return True
    return False
