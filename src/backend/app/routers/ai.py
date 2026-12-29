"""Aura endpoints. Numbers/cards come from code; only the wording can come from a model."""
import hmac
import ipaddress
import logging
from collections import Counter
from datetime import datetime, timezone
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Request
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import models as m
from app.core.envelope import ApiError, respond
from app.core.db import get_db
from app.core.ratelimit import RateLimiter
from app.deps import client_ip, client_tz, current_user, resolve_date_key, resolve_today
from app.schemas import (CompanionIn, ConversationIn, ConversationMessageIn,
                         ConversationPatchIn, FeedbackIn, ImprovementStatusIn,
                         JournalSummaryIn, LlmEndpointIn, MemoryPatchIn)
from app.services import serializers as sz
from app.services import timeutil as tu
from app.services.ai.cards import build_card, pick_follow_up, wants_card
from app.services.ai.context import build_context
from app.services.ai import actions as aura_actions
from app.services.ai import memory as aura_memory
from app.services.ai.providers import (LLM_ENDPOINT_KEY, _probe_cache,
                                        effective_llm_config, generate_reply,
                                        normalize_llm_base_url, probe_endpoint,
                                        provider_status)
from app.services.workspace import Workspace, generate_improvements, greeting_text

router = APIRouter(prefix="/v1/ai", tags=["ai"])
log = logging.getLogger("atomica.ai")
# Tunnel restarts are rare; 10 updates / 10 min per IP is generous and
# still stops token guessing + probe abuse.
_llm_endpoint_limiter = RateLimiter(10, 600.0)


def _ws(request, db, user, date_key=None) -> Workspace:
    return Workspace(db, user, client_tz(request, user), resolve_today(request, user, date_key))


def _clean_list(items: list[str]) -> list[str]:
    return list(dict.fromkeys(s.strip()[:200] for s in items if s and s.strip()))[:20]


def _aura_reply(db, user, ws, text, history_rows, conversation_id=None):
    """Execute any requested action for real; otherwise generate a reply with
    structured-memory injection. Returns (reply_text, result, provider)."""
    intent = aura_actions.resolve_intent(text, db=db)
    result = aura_actions.execute_intent(db, user, intent, ws.today_key, conversation_id)
    if result["reply"] is not None:
        return result["reply"], result, "actions"
    privacy = sz.privacy_dict(user.privacy)
    notes = [] if privacy.get("localOnlyMode") else aura_memory.memory_notes(db, user, ws.today_key)
    ctx = build_context(user=ws.user_payload(), memory=sz.memory_dict(user.memory), privacy=privacy,
                        habits=ws.habits_payload(), energy=ws.energy_snapshot(),
                        journal=ws.journal_payload(limit=10), recent_chat=history_rows,
                        memory_notes=notes)
    reply, provider = generate_reply(ctx, history_rows, text, db=db)
    if provider == "mock-fallback":
        reply = ("Aura's model is offline right now, so this is a basic reply. " + reply)
    return reply, result, provider


@router.post("/companion/messages")
def send_message(body: CompanionIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    ws = Workspace(db, user, client_tz(request, user, body.timezone),
                   resolve_today(request, user, body.date_key, body.timezone))
    history_rows = ws.chat_payload(limit=10)  # BEFORE saving the new message
    user_msg = m.ChatMessage(user_id=user.id, sender="user", text=body.text)
    db.add(user_msg)
    db.flush()
    text, result, provider = _aura_reply(db, user, ws, body.text, history_rows)
    ctx_card = None
    if wants_card(body.text) and not result["actions"]:
        ctx = build_context(user=ws.user_payload(), memory=sz.memory_dict(user.memory),
                            privacy=sz.privacy_dict(user.privacy), habits=ws.habits_payload(),
                            energy=ws.energy_snapshot(), journal=ws.journal_payload(limit=10),
                            recent_chat=history_rows)
        ctx_card = build_card(ctx, ws.overall_streak())
    reply = m.ChatMessage(user_id=user.id, sender="companion", text=text,
                          suggested_follow_up=pick_follow_up(body.text), card=ctx_card)
    db.add(reply)
    db.commit()
    resp = respond(request, {"userMessage": sz.chat_dict(user_msg, ws.tz),
                             "companionMessage": sz.chat_dict(reply, ws.tz),
                             "actions": result["actions"], "pendingAction": result["pendingAction"],
                             "refresh": result["refresh"]})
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
    ws = Workspace(db, user, client_tz(request, user, body.timezone),
                   resolve_date_key(request, user, body.date_key, body.timezone))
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
        return respond(request, {"id": existing.id, "dateKey": ws.today_key, "message": existing.message, "source": existing.source})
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
    cfg = effective_llm_config(db)
    if cfg["provider"] == "openai" and cfg["base_url"] and cfg["model"]:
        ctx = build_context(user=ws.user_payload(), memory=mem, privacy=sz.privacy_dict(user.privacy),
                            habits=ws.habits_payload(), energy=ws.energy_snapshot(),
                            journal=journal, recent_chat=[])
        prompt = ("Write ONE short encouraging sentence (max 28 words) for Today at a Glance using ONLY these facts, "
                  f"inventing nothing: {facts}. Do not mention facts that are null or empty.")
        text, provider = generate_reply(ctx, [], prompt, db=db)
        if provider != "mock-fallback" and text.strip():
            message, source = text.strip()[:400], "ai"
    # Avoid repeating yesterday's exact message.
    yesterday = db.scalar(select(m.DailyGlance).where(m.DailyGlance.user_id == user.id)
                          .order_by(m.DailyGlance.date_key.desc()))
    if yesterday and yesterday.message == message and source == "fallback":
        message = fallback + " One tiny step is enough."
    glance = m.DailyGlance(user_id=user.id, date_key=ws.today_key, message=message, source=source)
    db.add(glance)
    db.commit()
    return respond(request, {"id": glance.id, "dateKey": ws.today_key, "message": message,
                             "source": source, "facts": facts})


# ---------------- persistent conversations, actions, feedback, status ----------------
def _iso(dt) -> str:
    return tu.as_utc(dt).isoformat().replace("+00:00", "Z")


def _conversation_dict(db: Session, c: m.Conversation) -> dict:
    count = len(list(db.scalars(select(m.ConversationMessage.id).where(
        m.ConversationMessage.conversation_id == c.id,
        m.ConversationMessage.user_id == c.user_id))))
    return {"id": c.id, "title": c.title, "createdAt": _iso(c.created_at),
            "updatedAt": _iso(c.updated_at), "messageCount": count}


def _message_dict(msg: m.ConversationMessage) -> dict:
    out = {"id": msg.id, "role": msg.role, "content": msg.content,
           "createdAt": _iso(msg.created_at)}
    if msg.actions:
        out["actions"] = msg.actions
    return out


def _owned_conversation(db: Session, user: m.User, conversation_id: str) -> m.Conversation:
    c = db.get(m.Conversation, conversation_id)
    if c is None or c.user_id != user.id:
        raise ApiError("NOT_FOUND", "Conversation not found.", 404)
    return c


@router.get("/status")
def ai_status(request: Request, user: m.User = Depends(current_user),
              db: Session = Depends(get_db)):
    return respond(request, provider_status(db))


@router.post("/llm-endpoint")
def update_llm_endpoint(body: LlmEndpointIn, request: Request,
                        db: Session = Depends(get_db)):
    """Kaggle tunnel auto-update (free, no domain needed).

    The notebook POSTs its new Cloudflare tunnel URL here after startup;
    it is stored in runtime_config and used immediately (DB override
    beats env LLM_BASE_URL), surviving backend restarts. Auth is a
    shared secret header compared in constant time against
    LLM_ENDPOINT_UPDATE_TOKEN; unset env = endpoint disabled. The
    secret and tunnel URL are never logged or returned."""
    from app.core.config import get_settings

    settings = get_settings()
    expected = settings.llm_endpoint_update_token
    if not expected:
        raise ApiError("LLM_ENDPOINT_DISABLED",
                       "LLM endpoint update is not configured on the server.", 503)
    if not _llm_endpoint_limiter.allow(client_ip(request)):
        raise ApiError("RATE_LIMITED", "Too many endpoint updates; try again later.",
                       429, retryable=True)
    provided = request.headers.get("x-llm-endpoint-token", "")
    if not hmac.compare_digest(provided, expected):
        raise ApiError("UNAUTHORIZED", "Invalid endpoint update token.", 401)

    raw = body.base_url.strip()
    parsed = urlparse(raw)
    host = (parsed.hostname or "").lower()
    if (parsed.scheme != "https" or not host or parsed.username
            or parsed.password or parsed.query or parsed.fragment
            or host in {"localhost"} or host.endswith(".local")):
        raise ApiError("VALIDATION_ERROR",
                       "base_url must be a public https URL without credentials, query or fragment.",
                       422)
    try:
        ip = ipaddress.ip_address(host)
        if not ip.is_global:
            raise ApiError("VALIDATION_ERROR", "base_url host must be public.", 422)
    except ValueError:
        pass  # hostname, not an IP literal

    base_url = normalize_llm_base_url(raw)
    model = (body.model or "").strip() or effective_llm_config(db)["model"] \
        or settings.llm_model
    if not model:
        raise ApiError("VALIDATION_ERROR",
                       "model is required (none configured on the server).", 422)

    probe = probe_endpoint(base_url, settings.llm_api_key, model)
    if not probe["reachable"] and not body.force:
        # Do not overwrite a working URL with an unreachable one.
        raise ApiError("LLM_ENDPOINT_UNREACHABLE",
                       f"New endpoint did not answer its health/models probe "
                       f"({probe['detail']}); previous endpoint kept. "
                       f"Retry once the tunnel is up, or send force=true.",
                       502, retryable=True)

    row = db.get(m.RuntimeConfig, LLM_ENDPOINT_KEY)
    if row is None:
        row = m.RuntimeConfig(key=LLM_ENDPOINT_KEY, value={})
        db.add(row)
    row.value = {"base_url": base_url, "model": model}
    db.commit()
    db.refresh(row)
    _probe_cache.update(at=0.0, result=None, key=None)
    log.info("LLM endpoint updated via auto-update (source=db, probe=%s)",
             probe["detail"])
    return respond(request, {"source": "db", "model": model,
                             "probe": probe["detail"],
                             "updatedAt": _iso(row.updated_at)})


@router.get("/conversations")
def list_conversations(request: Request, user: m.User = Depends(current_user),
                       db: Session = Depends(get_db)):
    rows = list(db.scalars(select(m.Conversation).where(m.Conversation.user_id == user.id)
                           .order_by(m.Conversation.updated_at.desc())))
    return respond(request, [_conversation_dict(db, c) for c in rows])


@router.post("/conversations")
def create_conversation(body: ConversationIn, request: Request,
                        user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    c = m.Conversation(user_id=user.id, title=(body.title or "New conversation").strip()[:160])
    db.add(c)
    db.commit()
    return respond(request, _conversation_dict(db, c), 201)


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, request: Request,
                     user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    c = _owned_conversation(db, user, conversation_id)
    msgs = list(db.scalars(select(m.ConversationMessage).where(
        m.ConversationMessage.conversation_id == c.id,
        m.ConversationMessage.user_id == user.id)
        .order_by(m.ConversationMessage.created_at, m.ConversationMessage.id)))
    return respond(request, {"id": c.id, "title": c.title,
                             "messages": [_message_dict(x) for x in msgs]})


@router.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: str, body: ConversationPatchIn, request: Request,
                        user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    c = _owned_conversation(db, user, conversation_id)
    c.title = body.title.strip()[:160]
    db.commit()
    return respond(request, _conversation_dict(db, c))


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, request: Request,
                        user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    c = _owned_conversation(db, user, conversation_id)
    db.execute(delete(m.ConversationMessage).where(
        m.ConversationMessage.conversation_id == c.id,
        m.ConversationMessage.user_id == user.id))
    db.delete(c)
    db.commit()
    return respond(request, {"deletedId": conversation_id})


@router.post("/conversations/{conversation_id}/messages")
def post_conversation_message(conversation_id: str, body: ConversationMessageIn,
                              request: Request, user: m.User = Depends(current_user),
                              db: Session = Depends(get_db)):
    c = _owned_conversation(db, user, conversation_id)
    tz = client_tz(request, user, body.timezone)
    today_key = resolve_today(request, user, body.date_key, body.timezone)
    ws = Workspace(db, user, tz, today_key)
    history = list(db.scalars(select(m.ConversationMessage).where(
        m.ConversationMessage.conversation_id == c.id,
        m.ConversationMessage.user_id == user.id)
        .order_by(m.ConversationMessage.created_at.desc()).limit(10)))
    history_rows = [{"role": x.role, "content": x.content} for x in reversed(history)]
    user_msg = m.ConversationMessage(conversation_id=c.id, user_id=user.id,
                                     role="user", content=body.content)
    db.add(user_msg)
    db.flush()
    if c.title == "New conversation":
        c.title = body.content.strip()[:60] or c.title
    text, result, provider = _aura_reply(db, user, ws, body.content, history_rows, c.id)
    assistant = m.ConversationMessage(conversation_id=c.id, user_id=user.id, role="assistant",
                                      content=text, actions=result["actions"] or None)
    db.add(assistant)
    c.updated_at = datetime.now(timezone.utc)
    # Conversation memory snapshot (topics only, capped).
    aura_memory.upsert_memory(db, user, "conversation", c.id, {
        "title": c.title,
        "recentRequests": [h["content"][:120] for h in history_rows if h["role"] == "user"][-2:]
        + [body.content[:120]]})
    db.commit()
    resp = respond(request, {
        "userMessage": _message_dict(user_msg),
        "assistantMessage": _message_dict(assistant),
        "actions": result["actions"],
        "pendingAction": result["pendingAction"],
        "refresh": result["refresh"],
    }, 201)
    resp.headers["X-Aura-Provider"] = provider
    return resp


def _owned_pending(db: Session, user: m.User, action_id: str) -> m.PendingAction:
    row = db.get(m.PendingAction, action_id)
    if row is None or row.user_id != user.id:
        raise ApiError("NOT_FOUND", "Action not found.", 404)
    return row


@router.post("/actions/{action_id}/confirm")
def confirm_action(action_id: str, request: Request, user: m.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    row = _owned_pending(db, user, action_id)
    result = aura_actions.resolve_pending(db, user, row, confirm=True)
    db.commit()
    if result["conflict"]:
        raise ApiError("CONFLICT", result["action"]["summary"], 409)
    return respond(request, {"action": result["action"], "refresh": result["refresh"]})


@router.post("/actions/{action_id}/cancel")
def cancel_action(action_id: str, request: Request, user: m.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    row = _owned_pending(db, user, action_id)
    result = aura_actions.resolve_pending(db, user, row, confirm=False)
    db.commit()
    if result["conflict"]:
        raise ApiError("CONFLICT", result["action"]["summary"], 409)
    return respond(request, {"action": result["action"], "refresh": result["refresh"]})


@router.post("/feedback")
def post_feedback(body: FeedbackIn, request: Request, user: m.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    # Validate target ownership when an id is given (message or glance).
    if body.target_id:
        if body.target_type == "message":
            msg = db.get(m.ConversationMessage, body.target_id) or db.get(m.ChatMessage, body.target_id)
            if msg is None or msg.user_id != user.id:
                raise ApiError("NOT_FOUND", "Message not found.", 404)
        else:
            glance = db.get(m.DailyGlance, body.target_id)
            if glance is None or glance.user_id != user.id:
                raise ApiError("NOT_FOUND", "Glance not found.", 404)
    row = aura_memory.record_feedback(db, user, body.target_type, body.target_id,
                                      body.rating, body.reason)
    db.commit()
    return respond(request, {"id": row.id, "targetType": row.target_type,
                             "targetId": row.target_id, "rating": row.rating,
                             "reason": row.reason}, 201)
