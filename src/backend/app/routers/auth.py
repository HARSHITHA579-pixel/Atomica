import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import models as m
from app.core.config import get_settings
from app.core.db import get_db
from app.core.envelope import ApiError, respond
from app.core.ratelimit import RateLimiter
from app.core.security import (create_session_token, decode_session_payload, hash_auth_token,
                               hash_password, is_valid_email, normalize_email, verify_password)
from app.deps import COOKIE_NAME, client_ip
from app.models import User
from app.schemas import EmailIn, ResetPasswordIn, SignInIn, SignUpIn, TokenIn
from app.services import timeutil as tu
from app.services.email import EmailNotConfigured, EmailSendError, send_password_reset_email, send_verification_email
from app.services.workspace import Workspace, seed_user

router = APIRouter(prefix="/v1/auth", tags=["auth"])
_settings = get_settings()
_limiter = RateLimiter(_settings.rate_limit_auth_per_min, 60.0)
_email_limiter = RateLimiter(5, 3600.0)
_DUMMY_HASH = hash_password("not-a-real-password")


def _check_rate(request: Request) -> None:
    if not _limiter.allow(client_ip(request)):
        raise ApiError("RATE_LIMITED", "Too many attempts. Please wait a minute and try again.", 429, retryable=True)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _issue_token(db: Session, user: User, purpose: str, ttl_hours: int) -> str:
    db.execute(update(m.AuthToken).where(
        m.AuthToken.user_id == user.id, m.AuthToken.purpose == purpose, m.AuthToken.used_at.is_(None)
    ).values(used_at=_now()))
    raw = secrets.token_urlsafe(32)
    db.add(m.AuthToken(user_id=user.id, purpose=purpose, token_hash=hash_auth_token(raw),
                       expires_at=_now() + timedelta(hours=ttl_hours)))
    db.flush()
    return raw


def _recent_token(db: Session, user: User, purpose: str) -> bool:
    latest = db.scalar(select(m.AuthToken).where(
        m.AuthToken.user_id == user.id, m.AuthToken.purpose == purpose
    ).order_by(m.AuthToken.created_at.desc()))
    if not latest:
        return False
    return (_now() - _as_utc(latest.created_at)).total_seconds() < _settings.email_resend_cooldown_seconds


def _send_or_503(fn, *args) -> None:
    try:
        fn(*args)
    except EmailNotConfigured as exc:
        raise ApiError("EMAIL_NOT_CONFIGURED", str(exc), 503, retryable=False) from exc
    except EmailSendError as exc:
        raise ApiError("EMAIL_SEND_FAILED", str(exc), 502, retryable=True) from exc


def _session_response(request: Request, db: Session, user: User, status_code: int = 200):
    token, exp = create_session_token(user.id, _settings.secret_key, _settings.session_days,
                                      session_version=user.session_version or 0)
    tz = request.headers.get("x-user-timezone") or user.timezone
    ws = Workspace(db, user, tz, tu.today_key(tz))
    payload = {
        "session": {"userId": user.id, "email": user.email, "authenticated": True,
                    "expiresAt": exp.isoformat().replace("+00:00", "Z")},
        "user": ws.user_payload(),
    }
    resp = respond(request, payload, status_code)
    resp.set_cookie(COOKIE_NAME, token, max_age=_settings.session_days * 86400, httponly=True,
                    secure=_settings.cookie_secure, samesite=_settings.cookie_samesite, path="/")
    return resp


@router.post("/signup")
def signup(body: SignUpIn, request: Request, db: Session = Depends(get_db)):
    _check_rate(request)
    email = normalize_email(body.email)
    if not is_valid_email(email):
        raise ApiError("VALIDATION_ERROR", "Please enter a valid email.", 422, {"email": "Invalid email address."})
    if not _settings.email_configured:
        raise ApiError("EMAIL_NOT_CONFIGURED",
                       "Email verification is not configured yet. Set BREVO_API_KEY, BREVO_SENDER_EMAIL and FRONTEND_URL on the backend, then try again.",
                       503)
    existing = db.scalar(select(User).where(User.email == email))
    if existing and existing.email_verified:
        raise ApiError("CONFLICT", "An account with this email already exists. Try signing in.", 409)
    if existing and not existing.email_verified:
        if not _recent_token(db, existing, "verify"):
            raw = _issue_token(db, existing, "verify", _settings.email_token_ttl_hours)
            db.commit()
            _send_or_503(send_verification_email, existing.email, existing.first_name, raw)
        return respond(request, {"verificationRequired": True, "email": email,
                                 "message": "Check your email to verify your account. If you already requested a link, wait a minute before resending."}, 200)
    tz = body.timezone if tu.valid_tz(body.timezone) else "UTC"
    user = User(email=email, password_hash=hash_password(body.password), first_name=body.first_name,
                full_name=body.full_name, timezone=tz, email_verified=False)
    db.add(user)
    db.flush()
    seed_user(db, user, tu.today_key(tz))
    raw = _issue_token(db, user, "verify", _settings.email_token_ttl_hours)
    db.commit()
    _send_or_503(send_verification_email, user.email, user.first_name, raw)
    return respond(request, {"verificationRequired": True, "email": email,
                             "message": "Check your email to verify your account before signing in."}, 201)


@router.post("/verify-email")
def verify_email(body: TokenIn, request: Request, db: Session = Depends(get_db)):
    _check_rate(request)
    row = db.scalar(select(m.AuthToken).where(m.AuthToken.token_hash == hash_auth_token(body.token),
                                              m.AuthToken.purpose == "verify"))
    if not row:
        raise ApiError("INVALID_TOKEN", "This verification link is invalid. Request a new one from the sign-in page.", 400)
    user = db.get(User, row.user_id)
    if user and user.email_verified:
        return respond(request, {"verified": True, "alreadyVerified": True,
                                 "message": "Your email is already verified. You can sign in."})
    if row.used_at is not None:
        raise ApiError("INVALID_TOKEN", "This verification link was already used. Request a new one if you still cannot sign in.", 400)
    if _as_utc(row.expires_at) < _now():
        raise ApiError("TOKEN_EXPIRED", "This verification link has expired. Request a new verification email.", 400)
    if not user:
        raise ApiError("INVALID_TOKEN", "This verification link is invalid.", 400)
    user.email_verified = True
    row.used_at = _now()
    db.commit()
    return respond(request, {"verified": True, "alreadyVerified": False,
                             "message": "Email verified. You can now sign in."})


@router.post("/resend-verification")
def resend_verification(body: EmailIn, request: Request, db: Session = Depends(get_db)):
    _check_rate(request)
    if not _email_limiter.allow(f"verify:{client_ip(request)}:{normalize_email(body.email)}"):
        raise ApiError("RATE_LIMITED", "Too many verification emails requested. Please wait and try again.", 429, retryable=True)
    user = db.scalar(select(User).where(User.email == normalize_email(body.email)))
    if user and not user.email_verified and not _recent_token(db, user, "verify"):
        if not _settings.email_configured:
            raise ApiError("EMAIL_NOT_CONFIGURED",
                           "Email verification is not configured yet. Set BREVO_API_KEY, BREVO_SENDER_EMAIL and FRONTEND_URL on the backend.",
                           503)
        raw = _issue_token(db, user, "verify", _settings.email_token_ttl_hours)
        db.commit()
        _send_or_503(send_verification_email, user.email, user.first_name, raw)
    return respond(request, {"sent": True,
                             "message": "If an unverified account exists for that email, a verification link is on its way. Please wait at least a minute between resends."})


@router.post("/forgot-password")
def forgot_password(body: EmailIn, request: Request, db: Session = Depends(get_db)):
    _check_rate(request)
    if not _email_limiter.allow(f"reset:{client_ip(request)}:{normalize_email(body.email)}"):
        raise ApiError("RATE_LIMITED", "Too many password-reset requests. Please wait and try again.", 429, retryable=True)
    user = db.scalar(select(User).where(User.email == normalize_email(body.email)))
    if user and user.email_verified and not _recent_token(db, user, "reset"):
        if not _settings.email_configured:
            raise ApiError("EMAIL_NOT_CONFIGURED",
                           "Password reset email is not configured yet. Set BREVO_API_KEY, BREVO_SENDER_EMAIL and FRONTEND_URL on the backend.",
                           503)
        raw = _issue_token(db, user, "reset", _settings.password_reset_ttl_hours)
        db.commit()
        _send_or_503(send_password_reset_email, user.email, user.first_name, raw)
    return respond(request, {"sent": True,
                             "message": "If an account exists for that email, a password-reset link is on its way."})


@router.post("/reset-password")
def reset_password(body: ResetPasswordIn, request: Request, db: Session = Depends(get_db)):
    _check_rate(request)
    row = db.scalar(select(m.AuthToken).where(m.AuthToken.token_hash == hash_auth_token(body.token),
                                              m.AuthToken.purpose == "reset"))
    if not row or row.used_at is not None:
        raise ApiError("INVALID_TOKEN", "This password-reset link is invalid or was already used. Request a new one.", 400)
    if _as_utc(row.expires_at) < _now():
        raise ApiError("TOKEN_EXPIRED", "This password-reset link has expired. Request a new one.", 400)
    user = db.get(User, row.user_id)
    if not user:
        raise ApiError("INVALID_TOKEN", "This password-reset link is invalid.", 400)
    user.password_hash = hash_password(body.password)
    user.session_version = (user.session_version or 0) + 1
    row.used_at = _now()
    db.execute(update(m.AuthToken).where(m.AuthToken.user_id == user.id, m.AuthToken.used_at.is_(None)).values(used_at=_now()))
    db.commit()
    resp = respond(request, {"reset": True, "message": "Password updated. Please sign in with your new password."})
    resp.delete_cookie(COOKIE_NAME, path="/")
    return resp


@router.post("/signin")
def signin(body: SignInIn, request: Request, db: Session = Depends(get_db)):
    _check_rate(request)
    user = db.scalar(select(User).where(User.email == normalize_email(body.email)))
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not ok:
        raise ApiError("UNAUTHORIZED", "Invalid email or password.", 401)
    if not user.email_verified:
        raise ApiError("EMAIL_NOT_VERIFIED",
                       "Please verify your email before signing in. Check your inbox or resend the verification email.", 403)
    return _session_response(request, db, user)


@router.post("/signout")
def signout(request: Request):
    resp = respond(request, {"signedOut": True})
    resp.delete_cookie(COOKIE_NAME, path="/")
    return resp


@router.get("/session")
def session(request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    payload = decode_session_payload(token, _settings.secret_key) if token else None
    user = db.get(User, payload["sub"]) if payload else None
    if not user or not user.email_verified or int(payload.get("ver", 0)) != int(user.session_version or 0):
        return respond(request, None)
    return respond(request, {"userId": user.id, "email": user.email, "authenticated": True})
