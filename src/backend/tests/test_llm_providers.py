"""Aura LLM wiring: base-URL normalization, probe honesty, timeouts, intent gate."""
import httpx
import pytest

from app.services.ai import providers as prov
from app.services.ai.providers import (OpenAICompatProvider,
                                       extract_intent_llm,
                                       normalize_llm_base_url)


@pytest.mark.parametrize("raw,expected", [
    ("https://x.trycloudflare.com", "https://x.trycloudflare.com/v1"),
    ("https://x.trycloudflare.com/", "https://x.trycloudflare.com/v1"),
    ("https://x.trycloudflare.com/v1", "https://x.trycloudflare.com/v1"),
    ("https://x.trycloudflare.com/v1/", "https://x.trycloudflare.com/v1"),
    ("https://x.trycloudflare.com/v1/chat/completions",
     "https://x.trycloudflare.com/v1"),
    ("https://x.trycloudflare.com/chat/completions",
     "https://x.trycloudflare.com/v1"),
    ("http://127.0.0.1:8000/v1/models", "http://127.0.0.1:8000/v1"),
    ("", ""),
])
def test_normalize_base_url(raw, expected):
    assert normalize_llm_base_url(raw) == expected


def _resp(status=200, payload=None):
    return httpx.Response(status, json=payload or {},
                          request=httpx.Request("GET", "http://t/v1/models"))


@pytest.fixture(autouse=True)
def clear_probe_cache():
    prov._probe_cache.update(at=0.0, result=None, key=None)


def test_probe_model_mismatch_is_fallback(monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _resp(
        200, {"data": [{"id": "some-other-model"}]}))
    r = prov._probe("https://t.example", "", "Qwen/Qwen3-4B-Instruct-2507")
    assert r["reachable"] is False and r["detail"] == "model_not_served"
    assert r["servedModels"] == ["some-other-model"]


def test_probe_auth_and_missing_models_endpoint(monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _resp(401))
    assert prov._probe("https://t.example/v1", "k", "m")["detail"] == "auth_rejected"
    prov._probe_cache.update(at=0.0, result=None, key=None)
    # Kaggle FastAPI may implement chat but not /models: reachable, unverified.
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _resp(404))
    r = prov._probe("https://t.example", "", "m")
    assert r["reachable"] is True and r["detail"] == "models_endpoint_missing"


def test_chat_posts_normalized_url_and_config_timeout(monkeypatch):
    seen = {}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, timeout=timeout, max_tokens=json["max_tokens"],
                    headers=headers)
        return _resp(200, {"choices": [{"message": {"content": "hi"},
                                        "finish_reason": "stop"}]})

    monkeypatch.setattr(httpx, "post", fake_post)
    p = OpenAICompatProvider("https://t.example", "", "m", timeout=45.0,
                             max_tokens=350)
    ctx = {"firstName": "A", "tone": "warm", "energy": None, "habits": [],
           "goals": [], "companionName": "Aura", "memory": {}, "privacy": {},
           "journal": [], "recentChat": []}
    # system_prompt needs a fuller ctx; call _chat directly for wiring.
    assert p._chat([{"role": "user", "content": "hi"}]) == "hi"
    assert seen["url"] == "https://t.example/v1/chat/completions"
    assert seen["timeout"] == 45.0 and seen["headers"] == {}  # empty key = no header


def test_intent_gate_skips_plain_chat(monkeypatch):
    calls = []
    monkeypatch.setattr(prov, "get_provider",
                        lambda: calls.append(1) or OpenAICompatProvider(
                            "https://t.example/v1", "", "m", 45.0, 350))
    assert extract_intent_llm("I feel tired today, how is my day?") is None
    assert calls == []  # no LLM call paid for plain chat
