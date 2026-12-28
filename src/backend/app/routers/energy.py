from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.core.db import get_db
from app.core.envelope import ApiError, respond
from app.deps import client_tz, current_user, resolve_date_key, resolve_today
from app.schemas import ContributorIn, EnergyInputsIn
from app.services import energy as en
from app.services.workspace import Workspace

router = APIRouter(prefix="/v1/energy", tags=["energy"])
RANGES = {"7d": 7, "14d": 14, "30d": 30}


def _ws(request, db, user, date_key=None) -> Workspace:
    return Workspace(db, user, client_tz(request, user), resolve_today(request, user, date_key))


@router.get("")
def snapshot(request: Request, dateKey: str | None = None, trendRange: str = Query(default="7d"),
             user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    return respond(request, Workspace(db, user, client_tz(request, user),
                                     resolve_date_key(request, user, dateKey)).energy_snapshot(RANGES.get(trendRange, 7)))


@router.patch("/contributors/{contributor_id}")
def update_contributor(contributor_id: str, body: ContributorIn, request: Request, user: m.User = Depends(current_user),
                       db: Session = Depends(get_db)):
    if contributor_id not in en.CONTRIBUTOR_ORDER:
        raise ApiError("NOT_FOUND", "Unknown energy contributor.", 404)
    date_key = resolve_today(request, user, body.date_key, body.timezone)
    row = db.scalar(select(m.EnergyOverride).where(m.EnergyOverride.user_id == user.id, m.EnergyOverride.date_key == date_key))
    scores = dict(row.scores) if row else {}
    scores[contributor_id] = int(round(body.score))
    if row:
        row.scores = scores
    else:
        db.add(m.EnergyOverride(user_id=user.id, date_key=date_key, scores=scores))
    if row:
        row.computed_score = en.overall_score(en.contributor_scores([], scores)) if len(scores)==4 else row.computed_score
    db.commit()
    snap = _ws(request, db, user, body.date_key).energy_snapshot()
    return respond(request, {"score": snap["score"], "status": snap["status"], "contributors": snap["contributors"],
                             "isIllustrativeEstimate": True})


@router.get("/history")
def history(request: Request, range: str = Query(default="7d"), user: m.User = Depends(current_user),
            db: Session = Depends(get_db)):
    key = range if range in RANGES else "7d"
    ws = _ws(request, db, user)
    return respond(request, {"range": key, "points": ws.energy_snapshot(RANGES[key])["historicalTrend"]})


@router.put("/inputs")
def save_inputs(body: EnergyInputsIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """Save today's four self-reported inputs as one daily record (upsert; history preserved)."""
    date_key = resolve_today(request, user, body.date_key, body.timezone)
    scores = {"sleep": body.sleep, "work": body.work, "exercise": body.exercise, "rest": body.rest}
    score = en.overall_score(scores)
    row = db.scalar(select(m.EnergyOverride).where(m.EnergyOverride.user_id == user.id, m.EnergyOverride.date_key == date_key))
    if row:
        row.scores = scores
        row.computed_score = score
    else:
        db.add(m.EnergyOverride(user_id=user.id, date_key=date_key, scores=scores, computed_score=score))
    db.commit()
    snap = _ws(request, db, user, body.date_key).energy_snapshot()
    return respond(request, {"snapshot": snap, "score": snap["score"], "status": snap["status"],
                             "savedInputs": scores, "dateKey": date_key, "isIllustrativeEstimate": True})
