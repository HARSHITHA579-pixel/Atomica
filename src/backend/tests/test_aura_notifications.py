import os
import tempfile
import uuid
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "sqlite:///" + tempfile.mktemp(suffix=".db"))
os.environ.setdefault("ALLOWED_ORIGINS", "https://atomica.vercel.app")
os.environ.setdefault("COOKIE_SECURE", "true")
os.environ.setdefault("BREVO_API_KEY", "test-key")
os.environ.setdefault("BREVO_SENDER_EMAIL", "atomica@example.com")
os.environ.setdefault("FRONTEND_URL", "https://atomica.vercel.app")

import pytest
from fastapi.testclient import TestClient

from app.main import app
import app.routers.auth as auth_mod

ORIGIN = {"Origin": "https://atomica.vercel.app"}
TODAY = date.today().isoformat()


def make_client():
    sent = {}
    c = TestClient(app, base_url="https://testserver")
    c.__enter__()
    c.sent = sent
    return c


@pytest.fixture
def clients(monkeypatch):
    from app.core.ratelimit import RateLimiter
    monkeypatch.setattr(auth_mod, "_limiter", RateLimiter(10000, 60.0))
    monkeypatch.setattr(auth_mod, "_email_limiter", RateLimiter(10000, 3600.0))
    made = []

    def factory():
        c = make_client()
        monkeypatch.setattr(auth_mod, "send_verification_email",
                            lambda e, n, t, c=c: c.sent.update(verify=t))
        monkeypatch.setattr(auth_mod, "send_password_reset_email",
                            lambda e, n, t, c=c: c.sent.update(reset=t))
        email = f"u{uuid.uuid4().hex[:10]}@example.com"
        r = c.post("/v1/auth/signup", json={
            "firstName": "Aura", "fullName": "Aura User", "email": email,
            "password": "correct horse battery", "timezone": "UTC"}, headers=ORIGIN)
        assert r.status_code in (200, 201), r.text
        v = c.post("/v1/auth/verify-email", json={"token": c.sent["verify"]}, headers=ORIGIN)
        assert v.status_code == 200, v.text
        s = c.post("/v1/auth/signin", json={"email": email, "password": "correct horse battery"},
                   headers=ORIGIN)
        assert s.status_code == 200, s.text
        c.email = email
        made.append(c)
        return c

    yield factory
    for c in made:
        c.__exit__(None, None, None)


def data(resp):
    assert resp.status_code in (200, 201), resp.text
    return resp.json()["data"]


def new_conversation(c):
    return data(c.post("/v1/ai/conversations", json={}, headers=ORIGIN))


def say(c, conv_id, text):
    return data(c.post(f"/v1/ai/conversations/{conv_id}/messages",
                       json={"content": text, "dateKey": TODAY, "timezone": "UTC"}, headers=ORIGIN))


# ---------------- to-do end-to-end ----------------
def test_todo_add_tick_partial_cancel_productivity(clients):
    c = clients()
    # Regression: adding a task must not 404 and must appear in the list.
    t1 = data(c.post("/v1/todos", json={"title": "Report"}, headers=ORIGIN))
    assert t1["status"] == "pending" and t1["progress"] == 0
    assert [t["id"] for t in data(c.get("/v1/todos"))["items"]] == [t1["id"]]
    # tick complete, then partial
    assert data(c.patch(f"/v1/todos/{t1['id']}", json={"progress": 100}, headers=ORIGIN))["status"] == "completed"
    t2 = data(c.post("/v1/todos", json={"title": "Slides", "progress": 50}, headers=ORIGIN))
    assert t2["status"] == "partial"
    t3 = data(c.post("/v1/todos", json={"title": "Wrong task"}, headers=ORIGIN))
    cancelled = data(c.patch(f"/v1/todos/{t3['id']}", json={"status": "cancelled"}, headers=ORIGIN))
    assert cancelled["status"] == "cancelled" and cancelled["cancelled"] is True
    payload = data(c.get("/v1/todos"))
    # Cancelled excluded from denominator: (100+50)/2 = 75.
    assert payload["productivityPct"] == 75
    assert (payload["completed"], payload["partial"], payload["pending"], payload["cancelled"]) == (1, 1, 0, 1)
    # Setting progress un-cancels.
    revived = data(c.patch(f"/v1/todos/{t3['id']}", json={"progress": 25}, headers=ORIGIN))
    assert revived["status"] == "partial" and revived["cancelled"] is False
    # Validation.
    assert c.post("/v1/todos", json={"title": ""}, headers=ORIGIN).status_code == 422
    assert c.patch(f"/v1/todos/{t1['id']}", json={"progress": 101}, headers=ORIGIN).status_code == 422
    assert c.patch(f"/v1/todos/{t1['id']}", json={"status": "bogus"}, headers=ORIGIN).status_code == 422


# ---------------- dateKey ----------------
def test_datekey_historical_allowed_today_window_enforced(clients):
    c = clients()
    entry = data(c.post("/v1/journal/entries", json={
        "content": "Backfilled note", "mood": "Calm", "tags": ["Rest"],
        "dateKey": "2020-01-02", "timezone": "Asia/Kolkata"}, headers=ORIGIN))
    assert entry["entry"]["dateKey"] == "2020-01-02"
    summary = data(c.post("/v1/ai/journal-summary",
                          json={"dateKey": "2020-01-02", "timezone": "Asia/Kolkata"}, headers=ORIGIN))
    assert summary["entryCount"] == 1
    snap = c.get("/v1/energy", params={"dateKey": "2020-01-02"})
    assert snap.status_code == 200, snap.text
    routines = c.get("/v1/routines", params={"dateKey": "2020-01-02"})
    assert routines.status_code == 200, routines.text
    # Today-mutations still reject far dates, with a clear, actionable error.
    habit = data(c.get("/v1/habits"))[0]
    bad = c.post(f"/v1/habits/{habit['id']}/toggle", json={
        "completed": True, "dateKey": "2020-01-02", "timezone": "Asia/Kolkata"}, headers=ORIGIN)
    assert bad.status_code == 422
    assert "too far from today" in bad.json()["error"]["message"]
    assert bad.json()["error"]["details"]["serverToday"]
    # Future journal date refused.
    future = (date.today() + timedelta(days=30)).isoformat()
    assert c.post("/v1/journal/entries", json={
        "content": "x", "mood": "Calm", "dateKey": future, "timezone": "UTC"},
        headers=ORIGIN).status_code == 422


def test_resolve_today_uses_body_timezone():
    from app.deps import client_tz, resolve_today
    from app.services import timeutil as tu
    user = SimpleNamespace(timezone="UTC")
    req = SimpleNamespace(headers={})
    assert client_tz(req, user, "Asia/Kolkata") == "Asia/Kolkata"
    assert client_tz(req, user, "Not/AZone") == "UTC"  # invalid falls back, never crashes
    assert resolve_today(req, user, tu.today_key("Asia/Kolkata"), "Asia/Kolkata")


# ---------------- Aura actions + conversations ----------------
def test_aura_actions_create_tick_list_weekly_delete_confirm(clients):
    c = clients()
    conv = new_conversation(c)
    r = say(c, conv["id"], "add habit Drink water")
    assert r["actions"][0]["status"] == "done" and "Drink water" in r["assistantMessage"]["content"]
    assert r["refresh"] == ["habits"]
    assert any(h["title"] == "Drink water" for h in data(c.get("/v1/habits")))

    r = say(c, conv["id"], "add task Buy milk")
    assert r["actions"][0]["type"] == "create_todo" and r["refresh"] == ["todos"]
    assert any(t["title"] == "Buy milk" for t in data(c.get("/v1/todos"))["items"])

    r = say(c, conv["id"], "tick habit Drink water")
    assert r["actions"][0]["status"] == "done"
    habit = [h for h in data(c.get("/v1/habits")) if h["title"] == "Drink water"][0]
    assert habit["completed"] is True

    r = say(c, conv["id"], "what are my pending tasks?")
    assert "Buy milk" in r["assistantMessage"]["content"]

    r = say(c, conv["id"], "weekly analysis")
    assert "This week" in r["assistantMessage"]["content"]
    assert "to-dos" in r["assistantMessage"]["content"]

    # Delete: pending only, nothing deleted before confirmation.
    r = say(c, conv["id"], "delete task Buy milk")
    assert r["actions"][0]["status"] == "pending_confirmation"
    assert r["pendingAction"]["id"] and r["pendingAction"]["expiresAt"]
    assert any(t["title"] == "Buy milk" for t in data(c.get("/v1/todos"))["items"])
    # Cancel keeps it.
    cancelled = data(c.post(f"/v1/ai/actions/{r['pendingAction']['id']}/cancel", headers=ORIGIN))
    assert "kept" in cancelled["action"]["summary"]
    assert any(t["title"] == "Buy milk" for t in data(c.get("/v1/todos"))["items"])
    # Ask again and confirm: now it is deleted.
    r = say(c, conv["id"], "delete task Buy milk")
    done = data(c.post(f"/v1/ai/actions/{r['pendingAction']['id']}/confirm", headers=ORIGIN))
    assert done["action"]["status"] == "done" and done["refresh"] == ["todos"]
    assert not any(t["title"] == "Buy milk" for t in data(c.get("/v1/todos"))["items"])
    # Failure is surfaced, never faked.
    r = say(c, conv["id"], "tick habit No such habit xyz")
    assert r["actions"][0]["status"] == "failed"
    assert "nothing was changed" in r["assistantMessage"]["content"]


def test_pending_action_expiry(clients):
    c = clients()
    conv = new_conversation(c)
    say(c, conv["id"], "add task Expiring task")
    r = say(c, conv["id"], "delete task Expiring task")
    from app.core.db import SessionLocal
    from app.models import PendingAction
    db = SessionLocal()
    row = db.get(PendingAction, r["pendingAction"]["id"])
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit(); db.close()
    resp = c.post(f"/v1/ai/actions/{r['pendingAction']['id']}/confirm", headers=ORIGIN)
    assert resp.status_code == 409
    assert any(t["title"] == "Expiring task" for t in data(c.get("/v1/todos"))["items"])


def test_conversation_crud_and_context(clients):
    c = clients()
    conv = data(c.post("/v1/ai/conversations", json={"title": "Morning"}, headers=ORIGIN))
    say(c, conv["id"], "add task Plan the day")
    listed = data(c.get("/v1/ai/conversations"))
    mine = [x for x in listed if x["id"] == conv["id"]][0]
    assert mine["messageCount"] == 2 and mine["title"] == "Morning"
    renamed = data(c.patch(f"/v1/ai/conversations/{conv['id']}",
                           json={"title": "Renamed"}, headers=ORIGIN))
    assert renamed["title"] == "Renamed"
    got = data(c.get(f"/v1/ai/conversations/{conv['id']}"))
    assert [m["role"] for m in got["messages"]] == ["user", "assistant"]
    assert got["messages"][1]["actions"][0]["type"] == "create_todo"
    # Memory/context: goal set in profile memory is used by the reply.
    data(c.patch("/v1/ai/memory", json={"goals": ["Sleep earlier"]}, headers=ORIGIN))
    r = say(c, conv["id"], "hello")
    assert "Sleep earlier" in r["assistantMessage"]["content"]
    assert data(c.delete(f"/v1/ai/conversations/{conv['id']}", headers=ORIGIN))["deletedId"] == conv["id"]
    assert c.get(f"/v1/ai/conversations/{conv['id']}").status_code == 404


def test_feedback_and_memory_injection(clients):
    c = clients()
    conv = new_conversation(c)
    r = say(c, conv["id"], "help me understand my day")
    msg_id = r["assistantMessage"]["id"]
    fb = data(c.post("/v1/ai/feedback", json={
        "targetType": "message", "targetId": msg_id, "rating": "down",
        "reason": "too many reminders about scrolling"}, headers=ORIGIN))
    assert fb["rating"] == "down"
    glance = data(c.get("/v1/ai/today-glance", params={"dateKey": TODAY}))
    assert glance["id"]
    data(c.post("/v1/ai/feedback", json={
        "targetType": "glance", "targetId": glance["id"], "rating": "up"}, headers=ORIGIN))
    # Retrieval: feedback + activity notes reach the system prompt.
    from app.core.db import SessionLocal
    from app.models import User
    from app.services.ai.context import build_context, system_prompt
    from app.services.ai.memory import memory_notes
    from sqlalchemy import select
    db = SessionLocal()
    user = db.scalar(select(User).where(User.email == c.email))
    notes = memory_notes(db, user, TODAY)
    db.commit(); db.close()
    assert any("too many reminders about scrolling" in n for n in notes)
    assert any(n.startswith("Activity (7d)") for n in notes)
    ctx = build_context(user={"firstName": "A", "companionName": "Aura", "companionTone": "gentle"},
                        memory={}, privacy={}, habits=[], energy=None, journal=[],
                        recent_chat=[], memory_notes=notes)
    prompt = system_prompt(ctx)
    assert "Do not repeat that kind of suggestion" in prompt
    assert "too many reminders about scrolling" in prompt
    # Local-only mode drops memory notes.
    ctx2 = build_context(user={"firstName": "A", "companionName": "Aura", "companionTone": "gentle"},
                         memory={}, privacy={"localOnlyMode": True}, habits=[], energy=None,
                         journal=[], recent_chat=[], memory_notes=notes)
    assert ctx2["memoryNotes"] == []


# ---------------- notifications ----------------
def test_notifications_generate_dedupe_prefs_quiet_push(clients):
    c = clients()
    # Disable quiet hours for determinism (start == end means no quiet window).
    prefs = data(c.put("/v1/notifications/preferences", json={
        "habits": True, "todos": True, "goals": True, "gentle": True,
        "quietStart": "00:00", "quietEnd": "00:00", "browserPush": False}, headers=ORIGIN))
    assert prefs["quietStart"] == "00:00"
    data(c.post("/v1/todos", json={"title": "Notify me"}, headers=ORIGIN))
    first = data(c.post("/v1/notifications/generate", headers=ORIGIN))
    assert first["created"], first
    cats = {n["category"] for n in first["notifications"]}
    assert "todos" in cats and "habits" in cats
    assert all(set(n) >= {"id", "category", "title", "body", "createdAt", "readAt"}
               for n in first["notifications"])
    # Dedupe: generating again creates nothing new.
    second = data(c.post("/v1/notifications/generate", headers=ORIGIN))
    assert second["created"] == []
    listed = data(c.get("/v1/notifications"))
    assert isinstance(listed, list) and listed
    # Mark read / read-all.
    one = data(c.patch(f"/v1/notifications/{listed[0]['id']}/read", headers=ORIGIN))
    assert one["readAt"] is not None
    assert data(c.post("/v1/notifications/read-all", headers=ORIGIN))["unreadCount"] == 0
    # Category pref off + quiet hours suppress generation for a fresh user.
    c2 = clients()
    data(c2.put("/v1/notifications/preferences", json={
        "habits": False, "todos": False, "goals": False, "gentle": False,
        "quietStart": "00:00", "quietEnd": "00:00", "browserPush": True}, headers=ORIGIN))
    assert data(c2.post("/v1/notifications/generate", headers=ORIGIN))["created"] == []
    data(c2.put("/v1/notifications/preferences", json={
        "habits": True, "todos": True, "goals": True, "gentle": True,
        "quietStart": "00:00", "quietEnd": "23:59", "browserPush": True}, headers=ORIGIN))
    assert data(c2.post("/v1/notifications/generate", headers=ORIGIN))["created"] == []
    # Push subscription stored (idempotent per endpoint).
    sub = {"endpoint": "https://push.example.com/abc", "keys": {"p256dh": "k", "auth": "a"}}
    assert data(c.post("/v1/notifications/push-subscription", json=sub, headers=ORIGIN))["stored"] is True
    assert data(c.post("/v1/notifications/push-subscription", json=sub, headers=ORIGIN))["stored"] is True


# ---------------- isolation ----------------
def test_multi_user_isolation(clients):
    a, b = clients(), clients()
    habit = data(a.post("/v1/habits", json={
        "title": "A habit", "cue": "After waking", "kind": "positive", "category": "vitality",
        "timeOfDay": "morning", "frequency": "Daily", "targetMinutes": 5}, headers=ORIGIN))
    todo = data(a.post("/v1/todos", json={"title": "A todo"}, headers=ORIGIN))
    routine = data(a.post("/v1/routines", json={"title": "A routine"}, headers=ORIGIN))
    journal = data(a.post("/v1/journal/entries", json={
        "content": "A secret", "mood": "Calm", "dateKey": TODAY, "timezone": "UTC"},
        headers=ORIGIN))["entry"]
    conv = new_conversation(a)
    msg = say(a, conv["id"], "add task A aura task")
    pending = say(a, conv["id"], "delete task A aura task")["pendingAction"]
    data(a.put("/v1/energy/inputs", json={
        "sleep": 90, "work": 90, "exercise": 90, "rest": 90,
        "dateKey": TODAY, "timezone": "UTC"}, headers=ORIGIN))
    data(a.put("/v1/notifications/preferences", json={
        "quietStart": "00:00", "quietEnd": "00:00"}, headers=ORIGIN))
    notifs = data(a.get("/v1/notifications"))
    reward = data(a.post("/v1/rewards", json={"habitId": habit["id"], "rewardText": "Film"},
                         headers=ORIGIN))

    checks = [
        b.patch(f"/v1/habits/{habit['id']}", json={"cue": "hacked"}, headers=ORIGIN),
        b.delete(f"/v1/habits/{habit['id']}", headers=ORIGIN),
        b.post(f"/v1/habits/{habit['id']}/toggle",
               json={"completed": True, "dateKey": TODAY, "timezone": "UTC"}, headers=ORIGIN),
        b.patch(f"/v1/todos/{todo['id']}", json={"progress": 100}, headers=ORIGIN),
        b.delete(f"/v1/todos/{todo['id']}", headers=ORIGIN),
        b.patch(f"/v1/routines/{routine['id']}", json={"title": "hacked"}, headers=ORIGIN),
        b.delete(f"/v1/routines/{routine['id']}", headers=ORIGIN),
        b.post(f"/v1/routines/{routine['id']}/toggle",
               json={"completed": True, "dateKey": TODAY, "timezone": "UTC"}, headers=ORIGIN),
        b.delete(f"/v1/journal/entries/{journal['id']}", headers=ORIGIN),
        b.get(f"/v1/ai/conversations/{conv['id']}"),
        b.patch(f"/v1/ai/conversations/{conv['id']}", json={"title": "hacked"}, headers=ORIGIN),
        b.delete(f"/v1/ai/conversations/{conv['id']}", headers=ORIGIN),
        b.post(f"/v1/ai/conversations/{conv['id']}/messages",
               json={"content": "hi"}, headers=ORIGIN),
        b.post(f"/v1/ai/actions/{pending['id']}/confirm", headers=ORIGIN),
        b.post(f"/v1/ai/actions/{pending['id']}/cancel", headers=ORIGIN),
        b.post("/v1/ai/feedback", json={"targetType": "message",
               "targetId": msg["assistantMessage"]["id"], "rating": "up"}, headers=ORIGIN),
        b.post(f"/v1/rewards/{reward['id']}/claim", headers=ORIGIN),
    ]
    if notifs:
        checks.append(b.patch(f"/v1/notifications/{notifs[0]['id']}/read", headers=ORIGIN))
    for resp in checks:
        assert resp.status_code == 404, resp.text
    # Lists/state are scoped too.
    assert all(t["title"] != "A todo" for t in data(b.get("/v1/todos"))["items"])
    assert all(h["title"] != "A habit" for h in data(b.get("/v1/habits")))
    assert data(b.get("/v1/ai/conversations")) == []
    assert data(b.get("/v1/energy", params={"dateKey": TODAY}))["hasSavedInputs"] is False
    # A's records untouched.
    assert any(t["title"] == "A todo" and t["progress"] == 0
               for t in data(a.get("/v1/todos"))["items"])


# ---------------- Kaggle / LLM unreachable ----------------
def _unreachable_settings():
    return SimpleNamespace(llm_provider="openai", llm_base_url="http://127.0.0.1:9/v1",
                           llm_model="Qwen/Qwen3-4B-Instruct-2507", llm_api_key="",
                           llm_timeout_s=30.0, llm_max_tokens=350)


def test_llm_unreachable_actions_chat_status_glance(clients, monkeypatch):
    import app.core.config as config_mod
    monkeypatch.setattr(config_mod, "get_settings", _unreachable_settings)
    c = clients()
    status = data(c.get("/v1/ai/status"))
    assert status["configured"] is True and status["reachable"] is False
    assert status["mode"] == "fallback" and status["model"]
    conv = new_conversation(c)
    # Actions still execute via the deterministic parser (no LLM wait).
    r = say(c, conv["id"], "add task Offline task")
    assert r["actions"][0]["status"] == "done"
    assert any(t["title"] == "Offline task" for t in data(c.get("/v1/todos"))["items"])
    # Chat degrades honestly with a deterministic fallback reply.
    r = say(c, conv["id"], "help me understand my day")
    assert "offline" in r["assistantMessage"]["content"].lower()
    assert "habits" in r["assistantMessage"]["content"].lower()
    # Glance fallback works.
    glance = data(c.get("/v1/ai/today-glance", params={"dateKey": TODAY}))
    assert glance["message"] and glance["source"] == "fallback"


def test_ai_status_mock_honest(clients):
    c = clients()
    status = data(c.get("/v1/ai/status"))
    assert status == {"provider": "mock", "configured": False, "model": None,
                      "reachable": False, "mode": "mock", "detail": "not_configured",
                      "source": "env"}
