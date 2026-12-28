"""Aura endpoints. Numbers/cards come from code; only the wording can come from a model."""
from collections import Counter
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import models as m
from app.core.envelope import ApiError, respond
from app.core.db import get_db
from app.deps import client_tz, current_user, resolve_today
from app.schemas import CompanionIn, ImprovementStatusIn, JournalSummaryIn, MemoryPatchIn
from app.services import serializers as sz
from app.services import timeutil as tu
from app.services.ai.cards import build_card, pick_follow_up, wants_card
from app.services.ai.context import build_context
from app.services.ai.providers import generate_reply
from app.services.workspace import Workspace, generate_improvements, greeting_text

router = APIRouter(prefix="/v1/ai", tags=["ai"])


def _ws(request, db, user, date_key=None) -> Workspace:
    return Workspace(db, user, client_tz(request, user), resolve_today(request, user, date_key))


def _clean_list(items: list[str]) -> list[str]:
    return list(dict.fromkeys(s.strip()[:200] for s in items if s and s.strip()))[:20]


@router.post("/companion/messages")
def send_message(body: CompanionIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    ws = _ws(request, db, user, body.date_key)
    history_rows = ws.chat_payload(limit=10)  # BEFORE saving the new message
    user_msg = m.ChatMessage(user_id=user.id, sender="user", text=body.text)
    db.add(user_msg)
    db.flush()

    snapshot = ws.energy_snapshot()
    ctx = build_context(user=ws.user_payload(), memory=sz.memory_dict(user.memory), privacy=sz.privacy_dict(user.privacy),
                        habits=ws.habits_payload(), energy=snapshot, journal=ws.journal_payload(limit=10),
                        recent_chat=history_rows)
    text, provider = generate_reply(ctx, history_rows, body.text)
    card = build_card(ctx, ws.overall_streak()) if wants_card(body.text) else None
    reply = m.ChatMessage(user_id=user.id, sender="companion", text=text, suggested_follow_up=pick_follow_up(body.text), card=card)
    db.add(reply)
    db.commit()
    resp = respond(request, {"userMessage": sz.chat_dict(user_msg, ws.tz), "companionMessage": sz.chat_dict(reply, ws.tz)})
    resp.headers["X-Aura-Provider"] = provider
    return resp


@router.get("/companion/messages")
def list_messages(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    return respond(request, _ws(request, db, user).chat_payload(limit=100))


@router.delete("/companion/messages")
def clear_messages(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(delete(m.ChatMessage).where(m.ChatMessage.user_id == user.id))
    db.add(m.ChatMessage(user_id=user.id, sender="companion", text=greeting_text(user),
                         suggested_follow_up="Help me understand my day."))
    db.commit()
    return respond(request, {"messages": _ws(request, db, user).chat_payload()})


@router.get("/memory")
def get_memory(request: Request, user: m.User = Depends(current_user)):
    return respond(request, sz.memory_dict(user.memory))


@router.patch("/memory")
def patch_memory(body: MemoryPatchIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    mem = sz.memory_dict(user.memory)
    camel = {"goals": "goals", "preferences": "preferences", "recurring_patterns": "recurringPatterns",
             "remember_habits": "rememberHabits", "remember_journal_themes": "rememberJournalThemes",
             "remember_energy_rhythm": "rememberEnergyRhythm"}
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        mem[camel[field]] = _clean_list(value) if isinstance(value, list) else value
    user.memory = mem
    db.commit()
    return respond(request, sz.memory_dict(user.memory))


@router.post("/journal-summary")
def journal_summary(body: JournalSummaryIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    ws = _ws(request, db, user, body.date_key)
    entries = list(db.scalars(select(m.JournalEntry).where(m.JournalEntry.user_id == user.id, m.JournalEntry.date_key == ws.today_key)
                              .order_by(m.JournalEntry.created_at.desc())))
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    label = tu.month_day(ws.today)
    if not entries:
        return respond(request, {"heading": f"No reflections on {label} yet",
                                 "body": "Add a quick note and Aura will summarize your day here.",
                                 "mood": "—", "energyAtTime": None, "tags": [], "entryCount": 0, "generatedAt": now})
    mood = Counter(e.mood for e in entries).most_common(1)[0][0]
    tags = list(dict.fromkeys(t for e in entries for t in (e.tags or [])))[:6]
    body_text = (f"You wrote {len(entries)} reflection(s) on {label}, mostly feeling {mood.lower()}."
                 + (f" Themes: {', '.join(tags)}." if tags else "")
                 + f" Your estimated energy was {entries[0].energy_at_time}/100 at your latest note.")
    return respond(request, {"heading": f"Your {label} in review", "body": body_text, "mood": mood,
                             "energyAtTime": entries[0].energy_at_time, "tags": tags, "entryCount": len(entries),
                             "generatedAt": now})


@router.post("/recommendations")
def recommendations(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    ws = _ws(request, db, user)
    db.execute(delete(m.Improvement).where(m.Improvement.user_id == user.id, m.Improvement.status == "pending"))
    for item in generate_improvements(ws):
        db.add(item)
    db.commit()
    ws = _ws(request, db, user)
    return respond(request, {"insight": ws.insight_payload(), "improvements": ws.improvements_payload()})


@router.patch("/recommendations/{improvement_id}")
def respond_to_improvement(improvement_id: str, body: ImprovementStatusIn, request: Request,
                           user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    imp = db.get(m.Improvement, improvement_id)
    if imp is None or imp.user_id != user.id:
        raise ApiError("NOT_FOUND", "Recommendation not found.", 404)
    imp.status = body.status
    db.commit()
    return respond(request, _ws(request, db, user).improvements_payload())


@router.post("/energy-observation")
def energy_observation(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    # Computed from server-side data; the client-sent snapshot is ignored on purpose.
    snap = _ws(request, db, user).energy_snapshot()
    return respond(request, {"observation": snap["aiObservation"],
                             "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")})


@router.get("/today-glance")
def today_glance(request: Request, dateKey: str | None = None,
                 user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """Personalized daily message from real habits/energy/journal/memory. Cached per user per day."""
    ws = _ws(request, db, user, dateKey)
    existing = db.scalar(select(m.DailyGlance).where(m.DailyGlance.user_id == user.id,
                                                     m.DailyGlance.date_key == ws.today_key))
    if existing:
        return respond(request, {"dateKey": ws.today_key, "message": existing.message, "source": existing.source})
    active = [h for h in ws.habits if getattr(h, "classification", "positive") != "neutral"]
    done = sum(1 for h in active if h.id in ws.today_log)
    score, status = ws.today_energy()
    saved = ws.overrides_by_date.get(ws.today_key)
    recent_energy = [ws.day(d)["score"] for d in tu.last_n_dates(ws.today, 7)
                     if tu.to_key(d) in ws.overrides_by_date]
    journal = ws.journal_payload(limit=5)
    mem = sz.memory_dict(user.memory)
    facts = {
        "firstName": user.first_name, "habitsDone": done, "habitsTotal": len(active),
        "streakDays": ws.overall_streak(), "energyScore": score if saved else None,
        "energyStatus": status if saved else None,
        "recentEnergyScores": recent_energy,
        "recentMoods": [j["mood"] for j in journal],
        "goals": mem.get("goals", []), "preferences": mem.get("preferences", []),
    }
    # Deterministic real-data fallback (also used when no LLM is configured).
    if facts["energyScore"] is not None and facts["energyScore"] < 58:
        fallback = "Your saved energy is lower today. Focus on recovery and keep the next step small."
    elif active and done == len(active):
        fallback = "You've completed today's habits. Protect the routine that is working and let it compound."
    elif done > 0:
        fallback = f"You've completed {done} of {len(active)} habits today. Keep the next step small and achievable."
    elif ws.overall_streak() > 0:
        fallback = f"You're on a {ws.overall_streak()}-day streak. One small habit today keeps the momentum."
    else:
        fallback = "Start with the two-minute version of one habit today — showing up is the win."
    message, source = fallback, "fallback"
    from app.core.config import get_settings
    settings = get_settings()
    if settings.llm_provider == "openai" and settings.llm_base_url and settings.llm_model:
        ctx = build_context(user=ws.user_payload(), memory=mem, privacy=sz.privacy_dict(user.privacy),
                            habits=ws.habits_payload(), energy=ws.energy_snapshot(),
                            journal=journal, recent_chat=[])
        prompt = ("Write ONE short encouraging sentence (max 28 words) for Today at a Glance using ONLY these facts, "
                  f"inventing nothing: {facts}. Do not mention facts that are null or empty.")
        text, provider = generate_reply(ctx, [], prompt)
        if provider != "mock-fallback" and text.strip():
            message, source = text.strip()[:400], "ai"
    # Avoid repeating yesterday's exact message.
    yesterday = db.scalar(select(m.DailyGlance).where(m.DailyGlance.user_id == user.id)
                          .order_by(m.DailyGlance.date_key.desc()))
    if yesterday and yesterday.message == message and source == "fallback":
        message = fallback + " One tiny step is enough."
    db.add(m.DailyGlance(user_id=user.id, date_key=ws.today_key, message=message, source=source))
    db.commit()
    return respond(request, {"dateKey": ws.today_key, "message": message, "source": source, "facts": facts})
