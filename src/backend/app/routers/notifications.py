"""Notifications: generated from real data on fetch, deduped, quiet-hours and
per-category preferences honoured. Contract shape:
GET /v1/notifications -> [{id,category,title,body,createdAt,readAt}]"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import models as m
from app.core.db import get_db
from app.core.envelope import ApiError, respond
from app.deps import client_tz, current_user, resolve_today
from app.schemas import NotificationPreferencesIn, PushSubscriptionIn
from app.services import notifications as notif

router = APIRouter(prefix="/v1/notifications", tags=["notifications"])


@router.get("")
def list_notifications(request: Request, user: m.User = Depends(current_user),
                       db: Session = Depends(get_db)):
    tz = client_tz(request, user)
    notif.generate(db, user, tz, resolve_today(request, user))
    db.commit()
    return respond(request, notif.list_notifications(db, user))


@router.post("/generate")
def generate_notifications(request: Request, user: m.User = Depends(current_user),
                           db: Session = Depends(get_db)):
    tz = client_tz(request, user)
    created = notif.generate(db, user, tz, resolve_today(request, user))
    db.commit()
    return respond(request, {"created": [notif.notification_dict(n) for n in created],
                             "notifications": notif.list_notifications(db, user)})


@router.post("/read-all")
def read_all(request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    result = db.execute(update(m.Notification).where(
        m.Notification.user_id == user.id, m.Notification.read.is_(False))
        .values(read=True, read_at=now))
    db.commit()
    return respond(request, {"unreadCount": 0, "updated": result.rowcount or 0})


@router.get("/preferences")
def get_preferences(request: Request, user: m.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    row = notif.get_prefs(db, user)
    db.commit()
    return respond(request, notif.prefs_dict(row))


@router.put("/preferences")
def put_preferences(body: NotificationPreferencesIn, request: Request,
                    user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    row = notif.get_prefs(db, user)
    for field, value in body.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(row, field, value)
    db.commit()
    return respond(request, notif.prefs_dict(row))


@router.post("/push-subscription")
def push_subscription(body: PushSubscriptionIn, request: Request,
                      user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    # Stored only; actual web-push sending needs VAPID keys (not configured).
    row = db.scalar(select(m.PushSubscription).where(
        m.PushSubscription.user_id == user.id,
        m.PushSubscription.endpoint == body.endpoint))
    if row:
        row.keys = body.keys
    else:
        row = m.PushSubscription(user_id=user.id, endpoint=body.endpoint, keys=body.keys)
        db.add(row)
    db.commit()
    return respond(request, {"stored": True, "id": row.id}, 201)


@router.patch("/{notification_id}/read")
def read_one(notification_id: str, request: Request, user: m.User = Depends(current_user),
             db: Session = Depends(get_db)):
    n = db.get(m.Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise ApiError("NOT_FOUND", "Notification not found.", 404)
    if not n.read:
        n.read = True
        n.read_at = datetime.now(timezone.utc)
        db.commit()
    unread = db.scalars(select(m.Notification.id).where(
        m.Notification.user_id == user.id, m.Notification.read.is_(False))).all()
    data = notif.notification_dict(n)
    data["unreadCount"] = len(unread)
    return respond(request, data)
