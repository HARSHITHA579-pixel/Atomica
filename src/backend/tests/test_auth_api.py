import os
import tempfile

import pytest
from fastapi.testclient import TestClient

_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_db.name}"
os.environ["ALLOWED_ORIGINS"] = "https://atomica.vercel.app"
os.environ["COOKIE_SECURE"] = "true"
os.environ["COOKIE_SAMESITE"] = "lax"
os.environ.setdefault("BREVO_API_KEY", "test-key")
os.environ.setdefault("BREVO_SENDER_EMAIL", "atomica@example.com")
os.environ.setdefault("FRONTEND_URL", "https://atomica.vercel.app")

from app.main import app  # noqa: E402


@pytest.fixture
def client():
    with TestClient(app, base_url="https://testserver") as test_client:
        yield test_client


def test_health_and_auth_session(client, monkeypatch):
    sent = {}
    import app.routers.auth as auth_mod
    from app.core.ratelimit import RateLimiter
    monkeypatch.setattr(auth_mod, '_limiter', RateLimiter(1000, 60.0))
    monkeypatch.setattr(auth_mod, 'send_verification_email', lambda e, n, t: sent.update(token=t))
    health = client.get("/v1/health")
    assert health.status_code == 200
    assert health.json()["data"]["status"] == "ok"

    signup = client.post(
        "/v1/auth/signup",
        json={
            "firstName": "Test",
            "fullName": "Test User",
            "email": "test@example.com",
            "password": "correct horse battery",
            "timezone": "UTC",
        },
    )
    assert signup.status_code == 201
    assert signup.json()["data"]["verificationRequired"] is True
    # Unverified users cannot sign in yet.
    blocked = client.post("/v1/auth/signin", json={"email": "test@example.com", "password": "correct horse battery"})
    assert blocked.status_code == 403
    verify = client.post("/v1/auth/verify-email", json={"token": sent["token"]})
    assert verify.status_code == 200 and verify.json()["data"]["verified"] is True
    again = client.post("/v1/auth/verify-email", json={"token": sent["token"]})
    assert again.json()["data"]["alreadyVerified"] is True
    signin0 = client.post("/v1/auth/signin", json={"email": "test@example.com", "password": "correct horse battery"})
    assert signin0.status_code == 200
    assert "atomica_session" in signin0.headers["set-cookie"]
    cookie = signin0.headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "Secure" in cookie
    assert "SameSite=lax" in cookie

    session = client.get("/v1/auth/session")
    assert session.status_code == 200
    assert session.json()["data"]["authenticated"] is True

    signout = client.post(
        "/v1/auth/signout",
        headers={"Origin": "https://atomica.vercel.app"},
    )
    assert signout.status_code == 200
    assert signout.json()["data"]["signedOut"] is True

    session = client.get("/v1/auth/session")
    assert session.status_code == 200
    assert session.json()["data"] is None

    signin = client.post(
        "/v1/auth/signin",
        json={
            "email": "test@example.com",
            "password": "correct horse battery",
        },
    )
    assert signin.status_code == 200
    assert "atomica_session" in signin.headers["set-cookie"]

    session = client.get("/v1/auth/session")
    assert session.status_code == 200
    assert session.json()["data"]["authenticated"] is True

    signout = client.post(
        "/v1/auth/signout",
        headers={"Origin": "https://atomica.vercel.app"},
    )
    assert signout.status_code == 200
    assert signout.json()["data"]["signedOut"] is True

    session = client.get("/v1/auth/session")
    assert session.status_code == 200
    assert session.json()["data"] is None


def test_cors_allows_configured_credentialed_origin(client):
    response = client.options(
        "/v1/auth/signin",
        headers={
            "Origin": "https://atomica.vercel.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://atomica.vercel.app"
    assert response.headers["access-control-allow-credentials"] == "true"


def test_cors_rejects_disallowed_origin(client):
    response = client.options(
        "/v1/auth/signin",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize(
    "origin",
    [None, "not-an-origin", "https://atomica.vercel.app/", "https://evil.example"],
)
def test_cookie_authenticated_unsafe_request_requires_allowed_origin(client, origin):
    client.cookies.set("atomica_session", "fake")
    headers = {"Origin": origin} if origin else {}

    response = client.post("/v1/auth/signout", headers=headers)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_cookie_authenticated_unsafe_request_allows_configured_origin(client):
    client.cookies.set("atomica_session", "fake")

    response = client.post(
        "/v1/auth/signout",
        headers={"Origin": "https://atomica.vercel.app"},
    )

    assert response.status_code == 200
