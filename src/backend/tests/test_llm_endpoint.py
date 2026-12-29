"""Kaggle tunnel auto-update: token auth, probe-before-accept, DB override."""
import os
import tempfile
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "sqlite:///" + tempfile.mktemp(suffix=".db"))
os.environ.setdefault("ALLOWED_ORIGINS", "https://atomica.vercel.app")
os.environ.setdefault("COOKIE_SECURE", "true")

import pytest
from fastapi.testclient import TestClient

import app.core.config as config_mod
import app.routers.ai as ai_mod
from app import models as m
from app.core.db import SessionLocal
from app.core.ratelimit import RateLimiter
from app.main import app
from app.services.ai import providers as prov

TOKEN = "test-update-token"
URL = "https://new-tunnel.trycloudflare.com"
MODEL = "Qwen/Qwen3-4B-Instruct-2507"


def _settings(token=TOKEN):
    return SimpleNamespace(
        llm_provider="openai", llm_base_url="https://old.example/v1",
        llm_model=MODEL, llm_api_key="", llm_timeout_s=45.0,
        llm_max_tokens=350, llm_endpoint_update_token=token)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(config_mod, "get_settings", lambda: _settings())
    monkeypatch.setattr(ai_mod, "_llm_endpoint_limiter", RateLimiter(1000, 600.0))
    monkeypatch.setattr(ai_mod, "probe_endpoint",
                        lambda *a, **k: {"reachable": True, "detail": "ok"})
    prov._probe_cache.update(at=0.0, result=None, key=None)
    with TestClient(app, base_url="https://testserver") as c:
        with SessionLocal() as db:
            row = db.get(m.RuntimeConfig, prov.LLM_ENDPOINT_KEY)
            if row is not None:
                db.delete(row)
                db.commit()
        yield c


def _post(client, body=None, token=TOKEN):
    headers = {"X-LLM-Endpoint-Token": token} if token is not None else {}
    return client.post("/v1/ai/llm-endpoint",
                       json=body or {"baseUrl": URL}, headers=headers)


def test_disabled_when_token_unset(client, monkeypatch):
    monkeypatch.setattr(config_mod, "get_settings", lambda: _settings(token=""))
    r = _post(client)
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "LLM_ENDPOINT_DISABLED"


def test_missing_and_wrong_token_rejected(client):
    assert _post(client, token=None).status_code == 401
    assert _post(client, token="wrong").status_code == 401
    with SessionLocal() as db:
        assert db.get(m.RuntimeConfig, prov.LLM_ENDPOINT_KEY) is None


@pytest.mark.parametrize("bad", [
    "http://new-tunnel.trycloudflare.com",       # not https
    "https://localhost:8000",                    # loopback
    "https://127.0.0.1:8000",                    # loopback IP
    "https://10.0.0.5",                          # private IP
    "https://user:pass@new.example.com",         # credentials
    "https://new.example.com/?x=1",              # query
    "not-a-url",
])
def test_validation_rejects_unsafe_urls(client, bad):
    r = _post(client, {"baseUrl": bad})
    assert r.status_code == 422, r.text


def test_probe_failure_keeps_previous_endpoint(client, monkeypatch):
    assert _post(client).status_code == 200
    monkeypatch.setattr(ai_mod, "probe_endpoint",
                        lambda *a, **k: {"reachable": False, "detail": "unreachable"})
    r = _post(client, {"baseUrl": "https://dead.trycloudflare.com"})
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "LLM_ENDPOINT_UNREACHABLE"
    with SessionLocal() as db:
        row = db.get(m.RuntimeConfig, prov.LLM_ENDPOINT_KEY)
        assert row.value["base_url"] == URL + "/v1"  # old working URL kept


def test_force_accepts_unreachable(client, monkeypatch):
    monkeypatch.setattr(ai_mod, "probe_endpoint",
                        lambda *a, **k: {"reachable": False, "detail": "unreachable"})
    r = _post(client, {"baseUrl": URL, "force": True})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["probe"] == "unreachable"


def test_update_persists_and_provider_uses_override(client):
    r = _post(client, {"baseUrl": URL + "/v1/chat/completions"})
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["source"] == "db" and data["model"] == MODEL
    assert URL not in r.text and TOKEN not in r.text  # never echo URL/secret
    with SessionLocal() as db:
        row = db.get(m.RuntimeConfig, prov.LLM_ENDPOINT_KEY)
        assert row.value == {"base_url": URL + "/v1", "model": MODEL}
        cfg = prov.effective_llm_config(db)
        assert cfg["source"] == "db" and cfg["base_url"] == URL + "/v1"
        provider = prov.get_provider(db)
        assert isinstance(provider, prov.OpenAICompatProvider)
        assert provider.base_url == URL + "/v1"


def test_status_reports_db_source_without_url(client, monkeypatch):
    assert _post(client).status_code == 200
    monkeypatch.setattr(prov, "_probe", lambda *a, **k: {
        "reachable": True, "detail": "ok", "modelMatch": True})
    with SessionLocal() as db:
        status = prov.provider_status(db)
    assert status["source"] == "db" and status["mode"] == "connected"
    assert URL not in str(status) and TOKEN not in str(status)


def test_env_fallback_when_no_override(client):
    with SessionLocal() as db:
        cfg = prov.effective_llm_config(db)
    assert cfg["source"] == "env"
    assert cfg["base_url"] == "https://old.example/v1"
