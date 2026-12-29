"""
Daily allowance for the AI features, per account and per feature.

Each AI endpoint takes `Depends(ai_quota("<feature>"))` in place of `Depends(get_current_user)`.
A use is counted when the request is accepted, before the AI is called, and given back if the call then fails
(an AI error, a blank page, bad input). The window is fixed:
it opens at an account's first use of a feature and lasts 24 hours.

Every accepted response carries X-AI-Limit, X-AI-Remaining and X-AI-Reset (a Unix timestamp)
so the frontend can warn as the allowance runs low. Once it's used up, the endpoint answers
429 with the same headers plus Retry-After, and a `detail` that says when it resets.

Counts are kept in the database (ai_allowance), so a deploy or restart doesn't reset them. Taking a use is one
UPDATE ... WHERE uses < limit, so two requests at once can't both take the last use. If the database can't be
reached, the count falls back to memory for that request (and logs a warning), so the tool still works.

The request's state also carries the feature and the account, so usage_service can record each AI call against
them for the admin panel's Usage card.
"""
import contextvars
import logging
import threading
import time
from typing import Dict, List, Optional, Tuple

from fastapi import Depends, HTTPException, Response, status
from sqlalchemy import case, or_, select, update

from app.core.database import SessionLocal
from app.models import AiAllowance, User
from app.services.auth_service import get_current_user

AI_DAILY_LIMIT = 10
WINDOW_SECONDS = 24 * 60 * 60

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_windows: Dict[Tuple[int, str], List[float]] = {}  # fallback only: (user_id, feature) -> [window_start, uses]


def _consume(user_id: int, feature: str, now: float) -> Tuple[bool, int, float, Optional[float]]:
    """Counts one use if any are left. Returns (allowed, remaining, reset_at, window_start); window_start is None
    when the database couldn't be used and memory counted instead."""
    try:
        return _db_consume(user_id, feature, now)
    except Exception:
        logger.warning("AI allowance: the database couldn't be used, so this use was counted in memory",
                       exc_info=True)
        return (*_mem_consume(user_id, feature, now), None)


def _dialect_insert(db):
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:
        from sqlalchemy.dialects.sqlite import insert
    return insert


def _db_consume(user_id: int, feature: str, now: float) -> Tuple[bool, int, float, float]:
    """One statement decides: it starts a new window if the old one is over, or adds a use if any are left, and
    matches no row otherwise. Postgres locks the row for the UPDATE and re-checks the WHERE once a concurrent
    update commits, and SQLite takes one writer at a time, so the last use goes to exactly one request."""
    db = SessionLocal()
    try:
        insert = _dialect_insert(db)
        db.execute(insert(AiAllowance).values(user_id=user_id, feature=feature, window_start=now, uses=0)
                   .on_conflict_do_nothing(index_elements=["user_id", "feature"]))
        key = (AiAllowance.user_id == user_id) & (AiAllowance.feature == feature)
        expired = AiAllowance.window_start <= now - WINDOW_SECONDS
        taken = db.execute(
            update(AiAllowance).where(key, or_(expired, AiAllowance.uses < AI_DAILY_LIMIT))
            .values(uses=case((expired, 1), else_=AiAllowance.uses + 1),
                    window_start=case((expired, now), else_=AiAllowance.window_start))
        ).rowcount == 1
        window_start, uses = db.execute(select(AiAllowance.window_start, AiAllowance.uses).where(key)).one()
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
    remaining = max(AI_DAILY_LIMIT - int(uses), 0) if taken else 0
    return taken, remaining, window_start + WINDOW_SECONDS, window_start


def _mem_consume(user_id: int, feature: str, now: float) -> Tuple[bool, int, float]:
    with _lock:
        if len(_windows) > 50_000:  # drop expired windows so memory can't grow without bound
            for key in [k for k, w in _windows.items() if now - w[0] >= WINDOW_SECONDS]:
                del _windows[key]
        window = _windows.get((user_id, feature))
        if window is None or now - window[0] >= WINDOW_SECONDS:
            window = _windows[(user_id, feature)] = [now, 0]
        reset_at = window[0] + WINDOW_SECONDS
        if window[1] >= AI_DAILY_LIMIT:
            return False, 0, reset_at
        window[1] += 1
        return True, AI_DAILY_LIMIT - int(window[1]), reset_at


def uses_now(user_id: int, feature: str) -> int:
    """Uses counted in the account's current window (0 if none): for tests and checks."""
    db = SessionLocal()
    try:
        row = db.execute(select(AiAllowance.window_start, AiAllowance.uses)
                         .where(AiAllowance.user_id == user_id, AiAllowance.feature == feature)).first()
    finally:
        db.close()
    return int(row.uses) if row and time.time() - row.window_start < WINDOW_SECONDS else 0


def _format_wait(seconds: float) -> str:
    minutes = max(1, int(seconds // 60) + (1 if seconds % 60 else 0))
    hours, minutes = divmod(minutes, 60)
    if hours and minutes:
        return f"{hours} h {minutes} min"
    if hours:
        return f"{hours} h"
    return f"{minutes} min"


# Per-request note of whether an AI call failed and a fallback answered instead. A middleware (main.py) opens it
# for each request; the AI services mark it; quota_use gives the use back at the end of a request that fell back.
_ai_state: contextvars.ContextVar = contextvars.ContextVar("ai_state", default=None)


def begin_request_state(path: str = ""):
    return _ai_state.set({"fallback": False, "path": path})


def end_request_state(token) -> None:
    _ai_state.reset(token)


def note_ai_fallback() -> None:
    state = _ai_state.get()
    if state is not None:
        state["fallback"] = True


def _refund(user_id: int, feature: str, window_start: Optional[float]) -> None:
    """Gives back the use a failed call took, so an outage or a rejected upload doesn't use up the day. Only in
    the window the use was taken from, so a refund never adds to a newer window."""
    if window_start is not None:
        db = SessionLocal()
        try:
            db.execute(update(AiAllowance)
                       .where(AiAllowance.user_id == user_id, AiAllowance.feature == feature,
                              AiAllowance.window_start == window_start, AiAllowance.uses > 0)
                       .values(uses=AiAllowance.uses - 1))
            db.commit()
        except Exception:
            db.rollback()
            logger.warning("AI allowance: couldn't give back a failed call's use", exc_info=True)
        finally:
            db.close()
        return
    with _lock:
        window = _windows.get((user_id, feature))
        if window and window[1] > 0:
            window[1] -= 1


def ai_quota(feature: str):
    """A dependency that signs the user in (like get_current_user) and counts one use of `feature`."""
    def dependency(response: Response, current_user: User = Depends(get_current_user)):
        yield from quota_use(feature, response, current_user)
    return dependency


def quota_use(feature: str, response: Response, current_user: User):
    """Counts one use of `feature` (429 once none are left) and yields the user. If the endpoint then fails
    (an AI error, a blank page, bad input), the use is given back."""
    now = time.time()
    state = _ai_state.get()
    if state is not None:   # usage_service records this request's AI calls against them
        state["feature"], state["user_id"] = feature, current_user.id
    allowed, remaining, reset_at, window_start = _consume(current_user.id, feature, now)
    headers = {
        "X-AI-Limit": str(AI_DAILY_LIMIT),
        "X-AI-Remaining": str(remaining),
        "X-AI-Reset": str(int(reset_at)),
    }
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(f"You've used all {AI_DAILY_LIMIT} of today's uses of this feature. "
                    f"It resets in {_format_wait(reset_at - now)}."),
            headers={**headers, "Retry-After": str(max(1, int(reset_at - now)))},
        )
    response.headers.update(headers)
    try:
        yield current_user
    except Exception:
        _refund(current_user.id, feature, window_start)
        raise
    else:
        state = _ai_state.get()
        if state and state.get("fallback"):
            _refund(current_user.id, feature, window_start)
