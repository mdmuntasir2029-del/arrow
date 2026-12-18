"""
Daily allowance for the AI features, per account and per feature.

Each AI endpoint takes `Depends(ai_quota("<feature>"))` in place of `Depends(get_current_user)`.
A use is counted when the request is accepted, before the AI is called, and given back if the call then fails
(an AI error, a blank page, bad input). The window is fixed:
it opens at an account's first use of a feature and lasts 24 hours.

Every accepted response carries X-AI-Limit, X-AI-Remaining and X-AI-Reset (a Unix timestamp)
so the frontend can warn as the allowance runs low. Once it's used up, the endpoint answers
429 with the same headers plus Retry-After, and a `detail` that says when it resets.

Counts are kept in memory (Arrow runs as a single process), so they reset on every deploy or
restart.
"""
import contextvars
import threading
import time
from typing import Dict, List, Tuple

from fastapi import Depends, HTTPException, Response, status

from app.models import User
from app.services.auth_service import get_current_user

AI_DAILY_LIMIT = 10
WINDOW_SECONDS = 24 * 60 * 60
# hackathon-works only (owner, Dec 2026): the GlenTech hackathon build has no AI allowance. Every AI endpoint keeps
# its ai_quota dependency, which then only signs the user in: no count, no X-AI-* headers, no 429. The tests turn
# it back on to keep the mechanism covered. Never carry this False to staging or main.
AI_LIMITS_ON = False

_lock = threading.Lock()
_windows: Dict[Tuple[int, str], List[float]] = {}  # (user_id, feature) -> [window_start, uses]


def _consume(user_id: int, feature: str, now: float) -> Tuple[bool, int, float]:
    """Counts one use if any are left. Returns (allowed, remaining, reset_at)."""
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


def begin_request_state():
    return _ai_state.set({"fallback": False})


def end_request_state(token) -> None:
    _ai_state.reset(token)


def note_ai_fallback() -> None:
    state = _ai_state.get()
    if state is not None:
        state["fallback"] = True


def _refund(user_id: int, feature: str) -> None:
    """Gives back the use a failed call took, so an outage or a rejected upload doesn't use up the day."""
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
    if not AI_LIMITS_ON:
        yield current_user
        return
    now = time.time()
    allowed, remaining, reset_at = _consume(current_user.id, feature, now)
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
        _refund(current_user.id, feature)
        raise
    else:
        state = _ai_state.get()
        if state and state.get("fallback"):
            _refund(current_user.id, feature)
