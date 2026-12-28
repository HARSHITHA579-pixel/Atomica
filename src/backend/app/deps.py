from datetime import date

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.envelope import ApiError
from app.core.security import decode_session_payload
from app.models import User
from app.services import timeutil as tu
from app.services.workspace import Workspace

COOKIE_NAME = "atomica_session"


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE_NAME)
    payload = decode_session_payload(token, get_settings().secret_key) if token else None
    user = db.get(User, payload["sub"]) if payload else None
    if user is None or int(payload.get("ver", 0)) != int(user.session_version or 0):
        raise ApiError("UNAUTHORIZED", "Please sign in to continue.", 401)
    if not user.email_verified:
        raise ApiError("EMAIL_NOT_VERIFIED", "Please verify your email before continuing.", 403)
    return user


def client_tz(request: Request, user: User, body_timezone: str | None = None) -> str:
    """Client timezone, validated. Previously an invalid/missing header fell
    through to UTC inside timeutil while the client sent its real zone in the
    request body (which was ignored) — that mismatch is what produced
    'dateKey is too far from today' around midnight / after travel.
    Order: explicit body timezone, X-User-Timezone header, stored user zone."""
    for candidate in (body_timezone, request.headers.get("x-user-timezone"), user.timezone):
        if candidate and tu.valid_tz(candidate):
            return candidate
    return "UTC"


def _parse(date_key: str) -> date:
    try:
        return tu.parse_date_key(date_key)
    except ValueError:
        raise ApiError("VALIDATION_ERROR", "dateKey must be YYYY-MM-DD.", 422, {"dateKey": "Invalid date."})


def resolve_today(request: Request, user: User, date_key: str | None = None,
                  body_timezone: str | None = None) -> str:
    """'Today' mutations (toggle habit/routine, save energy, glance, chat):
    accept the client's local date within +-1 day of the server's date in the
    client's own timezone (covers every real timezone offset + clock skew).
    Anything further is a stale tab / wrong clock, not a timezone effect."""
    tz = client_tz(request, user, body_timezone)
    server_today = tu.today_key(tz)
    if not date_key:
        return server_today
    d = _parse(date_key)
    if abs((d - date.fromisoformat(server_today)).days) > 1:
        raise ApiError(
            "VALIDATION_ERROR",
            "dateKey is too far from today. Refresh the app so it uses your current local date.",
            422, {"dateKey": "Out of range.", "serverToday": server_today, "timezone": tz})
    return date_key


def resolve_date_key(request: Request, user: User, date_key: str | None = None,
                     body_timezone: str | None = None, *, allow_future_days: int = 1) -> str:
    """Historical dates (journal backfill/summary, energy snapshot for a past
    day, routine list for a past day): any past date is legitimate and must
    not be rejected by the today-window — that was the other half of the
    dateKey bug. Only far-future dates are refused."""
    tz = client_tz(request, user, body_timezone)
    server_today = tu.today_key(tz)
    if not date_key:
        return server_today
    d = _parse(date_key)
    if (d - date.fromisoformat(server_today)).days > allow_future_days:
        raise ApiError("VALIDATION_ERROR", "dateKey cannot be in the future.", 422,
                       {"dateKey": "Out of range.", "serverToday": server_today, "timezone": tz})
    return date_key


def workspace(request: Request, db: Session, user: User, date_key: str | None = None) -> Workspace:
    return Workspace(db, user, client_tz(request, user), resolve_today(request, user, date_key))


def client_ip(request: Request) -> str:
    # Uvicorn only accepts forwarded headers from --forwarded-allow-ips.
    # request.client has already been replaced with the trusted forwarded client IP.
    return request.client.host if request.client else "unknown"
