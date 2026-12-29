"""Aura's language layer. Swap providers with env vars only (LLM_PROVIDER=mock|openai).

The same code talks to Ollama, vLLM, or Hugging Face's router: they all speak the OpenAI chat API.
If the model fails (down, slow, bad key) we fall back to MockProvider so the app never breaks.
"""
import logging
import re

from app.services.ai.context import system_prompt

log = logging.getLogger("atomica.ai")
_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_VERSION_SEG_RE = re.compile(r"/v\d[\w.-]*$")


def normalize_llm_base_url(raw: str) -> str:
    """Accept tunnel root, .../v1, or full .../v1/chat/completions.

    Code appends /chat/completions and /models, so base must end at the
    version segment. Without this, a tunnel root 404s on chat while the
    old probe counted that 404 as 'reachable' (status said Connected).
    """
    url = (raw or "").strip().rstrip("/")
    for suffix in ("/chat/completions", "/models"):
        if url.endswith(suffix):
            url = url[: -len(suffix)].rstrip("/")
            break
    if url and not _VERSION_SEG_RE.search(url):
        url += "/v1"
    return url


class MockProvider:
    name = "mock"

    def generate(self, ctx: dict, history: list[dict], user_text: str) -> str:
        t = user_text.lower()
        name = ctx["firstName"]
        structured = ctx["tone"] == "structured"
        energy = ctx["energy"]["score"] if ctx["energy"] else None
        done = [h for h in ctx["habits"] if h["completed"]]
        todo = [h for h in ctx["habits"] if not h["completed"]]
        goal = ctx["goals"][0] if ctx["goals"] else None

        if "my day" in t or "understand" in t:
            if structured:
                return (f"Today, {name}: {len(done)}/{len(ctx['habits'])} habits done"
                        + (f", estimated energy {energy}/100." if energy is not None else ".")
                        + (f" Next: {todo[0]['title']}." if todo else " Everything planned is done."))
            return (f"Looking at today, {name}, you've completed {len(done)} of {len(ctx['habits'])} habits"
                    + (f" and your estimated energy is {energy}/100." if energy is not None else ".")
                    + (f" One gentle next step: {todo[0]['title']}." if todo else " That's a great place to rest."))
        if "improve" in t or "tomorrow" in t:
            if todo:
                return (f"Pick just one change, {name}: tomorrow, do the 2-minute version of '{todo[0]['title']}'. "
                        "Small and repeatable beats big and rare.")
            return "You covered your habits today. Tomorrow, protect that same routine and add nothing new."
        if "energy" in t:
            if energy is None:
                return "I can't see your energy data right now. Turn on energy memory in Settings if you'd like me to."
            return (f"Your estimated energy is {energy}/100. It's an illustrative estimate from your habits and "
                    "check-ins, not a medical measurement. A short walk or a 5-minute reset usually helps most.")
        if any(w in t for w in ("tired", "stress", "anxious", "overwhelm", "sad")):
            return (f"That sounds heavy, {name}. Let's keep today small: one slow breath cycle, a glass of water, "
                    "then the easiest habit on your list. If this feeling lasts, talking to someone you trust can really help.")
        if goal:
            return f"I'm here, {name}. Your goal is '{goal}'. What's one small thing that would move it forward today?"
        return f"I'm here, {name}. Tell me how today is going, or ask me to look at your day."


class OpenAICompatProvider:
    name = "openai"

    def __init__(self, base_url: str, api_key: str, model: str, timeout: float, max_tokens: int):
        self.base_url = normalize_llm_base_url(base_url)
        self.api_key, self.model = api_key, model
        self.timeout, self.max_tokens = timeout, max_tokens

    def _chat(self, messages: list[dict], temperature: float = 0.6,
              timeout: float | None = None, attempts: int = 1,
              max_tokens: int | None = None) -> str:
        import httpx  # imported lazily so mock mode needs nothing extra

        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        last_exc: Exception | None = None
        for _ in range(attempts):
            try:
                resp = httpx.post(
                    f"{self.base_url}/chat/completions",
                    json={"model": self.model, "messages": messages,
                          "max_tokens": max_tokens or self.max_tokens,
                          "temperature": temperature},
                    headers=headers, timeout=timeout if timeout else self.timeout,
                )
                if resp.status_code >= 400:
                    # Body names the real cause (wrong path/model/auth);
                    # never log the URL (tunnel host) or key.
                    log.warning("LLM HTTP %s model=%s body=%s", resp.status_code,
                                self.model, resp.text[:300])
                resp.raise_for_status()
                choice = resp.json()["choices"][0]
                msg = choice.get("message") or {}
                text = msg.get("content") or msg.get("reasoning_content") or ""
                text = _THINK_RE.sub("", text).strip()
                if text:
                    return text
                raise ValueError(f"empty model reply finish={choice.get('finish_reason')}")
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
        raise RuntimeError(f"LLM call failed: {last_exc}")

    def generate(self, ctx: dict, history: list[dict], user_text: str) -> str:

        messages = [{"role": "system", "content": system_prompt(ctx)}]
        for m in history[-8:]:
            role = m.get("role") or ("assistant" if m.get("sender") == "companion" else "user")
            messages.append({"role": "assistant" if role in ("assistant", "companion") else "user",
                             "content": (m.get("content") or m.get("text") or "")[:1000]})
        messages.append({"role": "user", "content": user_text})
        return self._chat(messages)[:2000]  # timeout = LLM_TIMEOUT_S

LLM_ENDPOINT_KEY = "llm_endpoint"


def effective_llm_config(db=None) -> dict:
    """DB override (Kaggle auto-update) first, env LLM_BASE_URL fallback.

    Returns provider/base_url/model/source. The tunnel URL itself is
    never returned by status endpoints; source says where it came from.
    A DB read failure (e.g. table not migrated yet) falls back to env
    instead of breaking chat."""
    from app.core.config import get_settings

    s = get_settings()
    cfg = {"provider": s.llm_provider, "base_url": s.llm_base_url,
           "model": s.llm_model, "source": "env"}
    if db is not None:
        try:
            from app import models as m

            row = db.get(m.RuntimeConfig, LLM_ENDPOINT_KEY)
            value = row.value if row is not None else None
            if isinstance(value, dict) and value.get("base_url"):
                cfg["base_url"] = str(value["base_url"])
                if value.get("model"):
                    cfg["model"] = str(value["model"])
                cfg["provider"] = "openai"
                cfg["source"] = "db"
        except Exception:  # noqa: BLE001 - env fallback beats a broken chat
            log.exception("runtime_config read failed; using env LLM config")
            try:
                db.rollback()
            except Exception:
                pass
    return cfg


def get_provider(db=None):
    from app.core.config import get_settings

    s = get_settings()
    cfg = effective_llm_config(db)
    if cfg["provider"] == "openai" and cfg["base_url"] and cfg["model"]:
        return OpenAICompatProvider(cfg["base_url"], s.llm_api_key, cfg["model"],
                                    s.llm_timeout_s, s.llm_max_tokens)
    return MockProvider()


def generate_reply(ctx: dict, history: list[dict], user_text: str, provider=None, db=None) -> tuple[str, str]:
    """Returns (text, provider_name_used). Never raises."""
    provider = provider or get_provider(db)
    try:
        return provider.generate(ctx, history, user_text), provider.name
    except Exception:  # noqa: BLE001
        log.exception("LLM provider failed; falling back to mock")
        return MockProvider().generate(ctx, history, user_text), "mock-fallback"


INTENTS = {"create_habit", "create_todo", "complete_habit", "complete_todo",
           "set_todo_progress", "cancel_todo", "delete_todo", "delete_habit",
           "list_pending", "weekly_analysis", "chat"}


_probe_cache: dict = {"at": 0.0, "result": None, "key": None}


def _probe(base_url: str, api_key: str, model: str) -> dict:
    """GET {base}/models, cached 30s. Returns reachable/detail/modelMatch.

    404 after normalization likely means the Kaggle app implements chat
    but not /models -> reachable, unverified. 401/403 = auth problem,
    a served-model list without LLM_MODEL = model mismatch: both must
    report fallback, not Connected. 5s (was 2s) for tunnel cold starts.
    """
    import time

    base = normalize_llm_base_url(base_url)
    key = (base, model)
    now = time.monotonic()
    if _probe_cache["key"] == key and now - _probe_cache["at"] < 30:
        return dict(_probe_cache["result"])
    result = {"reachable": False, "detail": "unreachable", "modelMatch": None}
    try:
        import httpx

        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        resp = httpx.get(f"{base}/models", headers=headers, timeout=5.0)
        if resp.status_code == 200:
            ids = [d.get("id") for d in (resp.json().get("data") or [])
                   if isinstance(d, dict) and d.get("id")]
            if ids and model not in ids:
                result = {"reachable": False, "detail": "model_not_served",
                          "modelMatch": False, "servedModels": ids[:5]}
            else:
                result = {"reachable": True, "detail": "ok",
                          "modelMatch": True if ids else None}
        elif resp.status_code == 404:
            result = {"reachable": True, "detail": "models_endpoint_missing",
                      "modelMatch": None}
        elif resp.status_code in (401, 403):
            result = {"reachable": False, "detail": "auth_rejected",
                      "modelMatch": None}
        else:
            result = {"reachable": False, "detail": f"http_{resp.status_code}",
                      "modelMatch": None}
    except Exception:  # noqa: BLE001 - unreachable is a status, not an error
        pass
    _probe_cache.update(at=now, result=result, key=key)
    return dict(result)


def probe_endpoint(base_url: str, api_key: str, model: str) -> dict:
    """Stricter probe for accepting a NEW tunnel URL: the Kaggle app
    serves GET /health at the root and may not implement /models, so
    accept health 200 OR a /models list containing the model. A dead
    Cloudflare tunnel (502/530) or wrong host is rejected, so a bad
    update never overwrites a working URL."""
    base = normalize_llm_base_url(base_url)
    root = base[: -len("/v1")] if base.endswith("/v1") else base
    try:
        import httpx

        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        resp = httpx.get(f"{root}/health", headers=headers, timeout=5.0)
        if resp.status_code == 200:
            return {"reachable": True, "detail": "ok"}
        probe = _probe(base, api_key, model)
        if probe["detail"] == "ok":
            return {"reachable": True, "detail": "ok"}
        return {"reachable": False, "detail": probe["detail"]}
    except Exception:  # noqa: BLE001
        return {"reachable": False, "detail": "unreachable"}


def provider_status(db=None) -> dict:
    """Honest status: 'configured' = env or DB override set; 'reachable'
    = probe above; mode connected only when both. detail says WHY
    fallback; source is db|env. Never returns URL or secret."""
    from app.core.config import get_settings

    s = get_settings()
    cfg = effective_llm_config(db)
    configured = cfg["provider"] == "openai" and bool(cfg["base_url"] and cfg["model"])
    if not configured:
        return {"provider": "mock", "configured": False, "model": None,
                "reachable": False, "mode": "mock", "detail": "not_configured",
                "source": cfg["source"]}
    probe = _probe(cfg["base_url"], s.llm_api_key, cfg["model"])
    return {"provider": cfg["provider"], "configured": True, "model": cfg["model"],
            "reachable": probe["reachable"], "source": cfg["source"],
            "mode": "connected" if probe["reachable"] else "fallback",
            "detail": probe["detail"], "modelMatch": probe["modelMatch"],
            **({"servedModels": probe["servedModels"]}
               if probe.get("servedModels") else {})}


def extract_intent_llm(user_text: str, db=None) -> dict | None:
    """Structured intent via JSON prompting (works with OpenAI-compatible
    models like Kaggle Qwen3 that may not native-tool-call). Returns None on
    mock/unconfigured/invalid output so the deterministic parser takes over."""
    import json

    # Gate: plain chat must not pay an extra LLM call (on a single T4 the
    # intent call queues ahead of the reply; a client-side timeout does
    # not stop server-side generation). Only action-like text qualifies.
    if not re.search(r"\b(add|create|remind|delete|remove|cancel|complete|finish|"
                     r"done|mark|set|track|start|list|show|pending|habit|task|"
                     r"to-?do|progress|week)\b", user_text, re.I):
        return None
    provider = get_provider(db)
    if not isinstance(provider, OpenAICompatProvider):
        return None
    prompt = (
        "Classify the user request for a habit/to-do app. Reply with ONLY a JSON object: "
        '{"intent": one of ' + ", ".join(sorted(INTENTS)) + ', "title": string or null, '
        '"progress": integer 0-100 or null}. title is the habit/task name mentioned. '
        "Use chat when no action is requested. No other text."
    )
    try:
        raw = provider._chat([{"role": "system", "content": prompt},
                              {"role": "user", "content": user_text[:1000]}],
                             temperature=0, timeout=8.0, attempts=1, max_tokens=64)
        start, end = raw.find("{"), raw.rfind("}")
        data = json.loads(raw[start:end + 1])
    except Exception:  # noqa: BLE001 - fall back to deterministic parser
        log.exception("LLM intent extraction failed; using deterministic parser")
        return None
    if not isinstance(data, dict) or data.get("intent") not in INTENTS:
        return None
    title = data.get("title")
    progress = data.get("progress")
    return {"intent": data["intent"],
            "title": title.strip()[:200] if isinstance(title, str) and title.strip() else None,
            "progress": max(0, min(100, int(progress))) if isinstance(progress, (int, float)) else None,
            "source": "llm"}
