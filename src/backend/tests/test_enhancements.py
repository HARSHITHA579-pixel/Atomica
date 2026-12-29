import os
import tempfile
from datetime import date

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


@pytest.fixture
def client(monkeypatch):
    sent = {}
    monkeypatch.setattr(auth_mod, "send_verification_email", lambda e, n, t: sent.update(verify=t))
    from app.core.ratelimit import RateLimiter
    monkeypatch.setattr(auth_mod, '_limiter', RateLimiter(1000, 60.0))
    monkeypatch.setattr(auth_mod, '_email_limiter', RateLimiter(1000, 3600.0))
    monkeypatch.setattr(auth_mod, "send_password_reset_email", lambda e, n, t: sent.update(reset=t))
    with TestClient(app, base_url="https://testserver") as c:
        c.sent = sent
        yield c


def _signup_verified(client, email):
    r = client.post("/v1/auth/signup", json={
        "firstName": "Enh", "fullName": "Enh User", "email": email,
        "password": "correct horse battery", "timezone": "UTC"})
    assert r.status_code in (200, 201), r.text
    v = client.post("/v1/auth/verify-email", json={"token": client.sent["verify"]})
    assert v.status_code == 200, v.text
    s = client.post("/v1/auth/signin", json={"email": email, "password": "correct horse battery"})
    assert s.status_code == 200, s.text


def test_energy_inputs_upsert_and_history(client):
    _signup_verified(client, "energy@example.com")
    body = {"sleep": 80, "work": 60, "exercise": 70, "rest": 90, "dateKey": TODAY, "timezone": "UTC"}
    r = client.put("/v1/energy/inputs", json=body, headers=ORIGIN)
    assert r.status_code == 200, r.text
    # weighted: .3*80+.2*60+.25*70+.25*90 = 76
    assert r.json()["data"]["score"] == 76
    assert r.json()["data"]["snapshot"]["hasSavedInputs"] is True
    assert all("Go gently" not in p["note"] for p in r.json()["data"]["snapshot"]["phases"])
    body["sleep"] = 40
    r2 = client.put("/v1/energy/inputs", json=body, headers=ORIGIN)
    assert r2.json()["data"]["score"] == 64
    hist = client.get("/v1/energy/history?range=7d")
    points = hist.json()["data"]["points"]
    assert len(points) == 1 and points[0]["score"] == 64  # edited today, no duplicate/fabricated days


def test_new_habit_toggle_reward_and_neutral(client):
    _signup_verified(client, "habit@example.com")
    r = client.post("/v1/habits", json={
        "title": "Drink water", "cue": "After waking", "identityTag": "Hydrated", "kind": "positive",
        "classification": "positive", "category": "vitality", "timeOfDay": "morning",
        "frequency": "3x / week", "targetLabel": "2 min", "targetMinutes": 2,
        "rewardText": "A film night"}, headers=ORIGIN)
    assert r.status_code == 201, r.text
    habit = r.json()["data"]
    assert habit["reward"]["targetCount"] == 3
    t = client.post(f"/v1/habits/{habit['id']}/toggle",
                    json={"completed": True, "completedMinutes": 2, "dateKey": TODAY, "timezone": "UTC"},
                    headers=ORIGIN)
    assert t.status_code == 200, t.text
    assert t.json()["data"]["habit"]["completed"] is True
    # persisted after reload
    lst = client.get("/v1/habits").json()["data"]
    assert [h for h in lst if h["id"] == habit["id"]][0]["completed"] is True
    # neutral habit classification + suggestion
    sug = client.get("/v1/habits/classify", params={"title": "Excessive social media scrolling"})
    assert sug.json()["data"]["suggestedClassification"] == "negative"
    rewards = client.get("/v1/rewards").json()["data"]["items"]
    assert rewards and rewards[0]["reward"] == "A film night" and rewards[0]["achieved"] is False
    claim = client.post(f"/v1/rewards/{rewards[0]['id']}/claim", headers=ORIGIN)
    assert claim.status_code == 409  # not earned by creation alone


def test_routine_todo_preferences_glance(client):
    _signup_verified(client, "prod@example.com")
    r = client.post("/v1/routines", json={"title": "Make the bed", "timeOfDay": "07:00"}, headers=ORIGIN)
    assert r.status_code == 201, r.text
    item = r.json()["data"]
    tog = client.post(f"/v1/routines/{item['id']}/toggle",
                      json={"completed": True, "dateKey": TODAY, "timezone": "UTC"}, headers=ORIGIN)
    assert tog.json()["data"]["completionPct"] == 100
    todo = client.post("/v1/todos", json={"title": "Report", "progress": 50, "priority": "high"}, headers=ORIGIN)
    assert todo.json()["data"]["status"] == "partial"
    client.post("/v1/todos", json={"title": "Done thing", "progress": 100}, headers=ORIGIN)
    client.post("/v1/todos", json={"title": "Pending thing", "progress": 0}, headers=ORIGIN)
    lst = client.get("/v1/todos").json()["data"]
    assert lst["productivityPct"] == 50  # (50+100+0)/3
    pref = client.patch("/v1/preferences", json={"createHabitTourCompleted": True}, headers=ORIGIN)
    assert pref.json()["data"]["createHabitTourCompleted"] is True
    assert pref.json()["data"]["productivityTourCompleted"] is False
    pref = client.patch("/v1/preferences", json={"productivityTourCompleted": True}, headers=ORIGIN)
    assert pref.json()["data"]["productivityTourCompleted"] is True
    assert pref.json()["data"]["createHabitTourCompleted"] is True  # other prefs preserved
    glance = client.get("/v1/ai/today-glance", params={"dateKey": TODAY})
    assert glance.status_code == 200 and glance.json()["data"]["message"]
    glance2 = client.get("/v1/ai/today-glance", params={"dateKey": TODAY})
    assert glance2.json()["data"]["message"] == glance.json()["data"]["message"]  # daily cache


def test_password_reset_invalidates_session(client):
    _signup_verified(client, "reset@example.com")
    assert client.get("/v1/auth/session").json()["data"]["authenticated"] is True
    r = client.post("/v1/auth/forgot-password", json={"email": "reset@example.com"}, headers=ORIGIN)
    assert r.status_code == 200
    # no enumeration for unknown email
    r2 = client.post("/v1/auth/forgot-password", json={"email": "nobody@example.com"}, headers=ORIGIN)
    assert r2.status_code == 200 and r2.json()["data"]["message"] == r.json()["data"]["message"]
    reset = client.post("/v1/auth/reset-password",
                        json={"token": client.sent["reset"], "password": "new correct horse"}, headers=ORIGIN)
    assert reset.status_code == 200, reset.text
    reuse = client.post("/v1/auth/reset-password",
                        json={"token": client.sent["reset"], "password": "another password"}, headers=ORIGIN)
    assert reuse.status_code == 400
    old = client.post("/v1/auth/signin", json={"email": "reset@example.com", "password": "correct horse battery"}, headers=ORIGIN)
    assert old.status_code == 401
    new = client.post("/v1/auth/signin", json={"email": "reset@example.com", "password": "new correct horse"}, headers=ORIGIN)
    assert new.status_code == 200
