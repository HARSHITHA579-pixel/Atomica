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


def client_tz(request: Request, user: User) -> str:
    return request.headers.get("x-user-timezone") or user.timezone or "UTC"


def resolve_today(request: Request, user: User, date_key: str | None = None) -> str:
    """Use the client's local date, but only if it is within +-1 day of the server's idea of 'today'."""
    tz = client_tz(request, user)
    server_today = tu.today_key(tz)
    if not date_key:
        return server_today
    try:
        d = tu.parse_date_key(date_key)
    except ValueError:
        raise ApiError("VALIDATION_ERROR", "dateKey must be YYYY-MM-DD.", 422, {"dateKey": "Invalid date."})
    if abs((d - date.fromisoformat(server_today)).days) > 1:
        raise ApiError("VALIDATION_ERROR", "dateKey is too far from today.", 422, {"dateKey": "Out of range."})
    return date_key


def workspace(request: Request, db: Session, user: User, date_key: str | None = None) -> Workspace:
    return Workspace(db, user, client_tz(request, user), resolve_today(request, user, date_key))


def client_ip(request: Request) -> str:
    # Uvicorn only accepts forwarded headers from --forwarded-allow-ips.
    # request.client has already been replaced with the trusted forwarded client IP.
    return request.client.host if request.client else "unknown"
