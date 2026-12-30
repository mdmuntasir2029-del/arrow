"""
AI usage and tool activity, for the admin panel's Usage card.

What is recorded, and nothing more:
- every AI call (ai_usage): when, whose account, which feature, provider and model, whether it worked, and its
  token counts. Never a prompt, an answer, a chat message, a photo or a file name; the table has no column for
  one. Counts a call didn't report (a failure, a timeout) are stored as unknown (null), never as zero.
- which signed-in account used which tool on which day (daily_activity), noted by Arrow's own endpoints, with
  how many answers were marked.

Recording never gets in a tool's way. The AI services call `claude_create` / `groq_create` in place of the client
method; those note the call in the request's state and re-raise the client's own errors untouched. The request
middleware (main.py) writes the notes after the endpoint has answered, on a session of its own; a failure there
is logged as a warning and the student's response is unaffected. Calls made in worker threads (weak-topic
questions) share the request's state, so nothing in a thread touches the database.
"""
import logging
import os
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Optional

from sqlalchemy import func

from app.ai_prices import call_cost
from app.core.database import SessionLocal
from app.models import ActivityLog, AiAllowance, AiUsage, DailyActivity, User

logger = logging.getLogger(__name__)

# What the Usage card calls each feature (the allowance's feature names). Kept here, in an admin-only answer,
# so the public app.js never names the hidden advice tools.
FEATURE_LABELS = {
    "chat": "Arrow AI chat", "scripted": "Scripted", "notes_quiz": "Notes → Questions: writing questions",
    "notes_answer_check": "Notes → Questions: checking answers", "mock_marking": "Test Yourself: written answers",
    "weakness_test": "Test Yourself: weak-topic tests", "grades_overview": "Grades overview",
    "advisor": "O and A Level Advisors", "university_check": "University Checker",
    "scholarship_match": "Scholarship Finder", "transcript": "Result-sheet reading",
    "admin_import": "Admin question import", "other": "Other",
}

KEEP_DAYS = 365          # ai_usage, daily_activity and activity_logs rows older than this are deleted, daily
MARKING_TOOLS = ("scripted", "test_yourself", "notes")   # tools whose `answers` are answers marked


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _state() -> Optional[dict]:
    from app.services.ai_quota_service import _ai_state
    return _ai_state.get()


def _int(value) -> Optional[int]:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


# ── Recording AI calls ───────────────────────────────────────────────────────

def _anthropic_tokens(usage) -> dict:
    """Messages API usage: input_tokens leaves out cache reads and writes, which come as their own counts."""
    if usage is None:
        return {}
    return {"input_tokens": _int(getattr(usage, "input_tokens", None)),
            "cache_read_tokens": _int(getattr(usage, "cache_read_input_tokens", None)) or 0,
            "cache_write_tokens": _int(getattr(usage, "cache_creation_input_tokens", None)) or 0,
            "output_tokens": _int(getattr(usage, "output_tokens", None))}


def _groq_tokens(usage) -> dict:
    """Chat completions usage: prompt_tokens includes cached tokens (prompt_tokens_details.cached_tokens), which
    are priced lower, so they're split out. completion_tokens includes reasoning tokens."""
    if usage is None:
        return {}
    prompt = _int(getattr(usage, "prompt_tokens", None))
    details = getattr(usage, "prompt_tokens_details", None)
    cached = _int(getattr(details, "cached_tokens", None)) or 0 if details is not None else 0
    return {"input_tokens": None if prompt is None else max(prompt - cached, 0),
            "cache_read_tokens": cached, "cache_write_tokens": 0,
            "output_tokens": _int(getattr(usage, "completion_tokens", None))}


def _note_call(provider: str, model: str, ok: bool, tokens: dict) -> None:
    try:
        state = _state()
        row = {"created_at": _now(), "provider": provider, "model": str(model or "unknown")[:80], "ok": ok,
               "input_tokens": None, "cache_read_tokens": None, "cache_write_tokens": None, "output_tokens": None}
        if tokens.get("input_tokens") is not None and tokens.get("output_tokens") is not None:
            row.update(tokens)
        if state is None:          # outside a request (a script): write it now
            row.update(feature="other", user_id=None)
            _write([row], [])
            return
        state.setdefault("calls", []).append(row)
    except Exception:
        logger.warning("Could not note an AI call for the Usage card", exc_info=True)


def claude_create(client, **kwargs):
    """client.messages.create(**kwargs), noted for the Usage card. The client's errors pass through unchanged."""
    try:
        response = client.messages.create(**kwargs)
    except Exception:
        _note_call("anthropic", kwargs.get("model"), False, {})
        raise
    _note_call("anthropic", kwargs.get("model"), True, _anthropic_tokens(getattr(response, "usage", None)))
    return response


def claude_stream_final(client, **kwargs):
    """client.messages.stream(**kwargs).get_final_message(), noted for the Usage card (the admin's import)."""
    try:
        with client.messages.stream(**kwargs) as stream:
            response = stream.get_final_message()
    except Exception:
        _note_call("anthropic", kwargs.get("model"), False, {})
        raise
    _note_call("anthropic", kwargs.get("model"), True, _anthropic_tokens(getattr(response, "usage", None)))
    return response


def groq_create(client, **kwargs):
    """client.chat.completions.create(**kwargs), noted for the Usage card."""
    try:
        response = client.chat.completions.create(**kwargs)
    except Exception:
        _note_call("groq", kwargs.get("model"), False, {})
        raise
    _note_call("groq", kwargs.get("model"), True, _groq_tokens(getattr(response, "usage", None)))
    return response


# ── Recording tool activity ──────────────────────────────────────────────────

def note_activity(user, tool: str, answers: int = 0) -> None:
    """Notes that a signed-in account used `tool` today (and marked `answers` answers). Never raises."""
    try:
        if user is None or getattr(user, "id", None) is None:
            return
        state = _state()
        entry = (user.id, _now().date(), tool, 1, max(int(answers or 0), 0))
        if state is None:
            _write([], [entry])
        else:
            state.setdefault("activity", []).append(entry)
    except Exception:
        logger.warning("Could not note tool activity for the Usage card", exc_info=True)


def _feature_for(state: dict) -> str:
    if state.get("feature"):
        return state["feature"]
    path = state.get("path") or ""
    return "admin_import" if path.startswith("/admin/") else "other"


def flush(state: Optional[dict]) -> None:
    """Writes what a request noted. Called by the middleware after the endpoint answered; never raises."""
    if not state or not (state.get("calls") or state.get("activity")):
        return
    try:
        feature, user_id = _feature_for(state), state.get("user_id")
        calls = [{**c, "feature": feature, "user_id": user_id} for c in state.get("calls", [])]
        _write(calls, state.get("activity", []))
    except Exception:
        logger.warning("Could not record AI usage or tool activity; the request itself was unaffected",
                       exc_info=True)


def _write(calls: list, activity: Iterable[tuple]) -> None:
    merged = defaultdict(lambda: [0, 0])
    for user_id, day, tool, uses, answers in activity:
        merged[(user_id, day, tool)][0] += uses
        merged[(user_id, day, tool)][1] += answers
    db = SessionLocal()
    try:
        if calls:
            db.bulk_insert_mappings(AiUsage, calls)
        if merged:
            insert = _dialect_insert(db)
            for (user_id, day, tool), (uses, answers) in merged.items():
                stmt = insert(DailyActivity).values(user_id=user_id, day=day, tool=tool, uses=uses, answers=answers)
                stmt = stmt.on_conflict_do_update(
                    index_elements=["user_id", "day", "tool"],
                    set_={"uses": DailyActivity.uses + stmt.excluded.uses,
                          "answers": DailyActivity.answers + stmt.excluded.answers})
                db.execute(stmt)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _dialect_insert(db):
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    else:
        from sqlalchemy.dialects.sqlite import insert
    return insert


# ── Keeping 12 months ────────────────────────────────────────────────────────

def purge_old(now: Optional[datetime] = None) -> dict:
    """Deletes AI usage, tool days and page and tool events (activity_logs) older than KEEP_DAYS, and allowance
    windows that ended over a day ago. Run daily by main.py's cleanup loop (and once at start)."""
    now = now or _now()
    cutoff = now - timedelta(days=KEEP_DAYS)
    db = SessionLocal()
    try:
        usage = db.query(AiUsage).filter(AiUsage.created_at < cutoff).delete(synchronize_session=False)
        activity = db.query(DailyActivity).filter(DailyActivity.day < cutoff.date()).delete(synchronize_session=False)
        # activity_logs.created_at is timezone-aware on Postgres, so it's compared with an aware UTC time.
        events = (db.query(ActivityLog).filter(ActivityLog.created_at < cutoff.replace(tzinfo=timezone.utc))
                  .delete(synchronize_session=False))
        stale = now.replace(tzinfo=timezone.utc).timestamp() - 2 * 24 * 3600
        allowance = db.query(AiAllowance).filter(AiAllowance.window_start < stale).delete(synchronize_session=False)
        db.commit()
        return {"usage": usage, "activity": activity, "events": events, "allowance": allowance}
    finally:
        db.close()


# ── The Usage card ───────────────────────────────────────────────────────────

def excluded_emails(*lists: Iterable[str]) -> set:
    """Owner, staff and test addresses: the given lists plus USAGE_EXCLUDED_EMAILS (comma-separated, set on
    Railway)."""
    out = {e.strip().lower() for lst in lists for e in lst if e and e.strip()}
    out |= {e.strip().lower() for e in os.getenv("USAGE_EXCLUDED_EMAILS", "").split(",") if e.strip()}
    return out


def _round(x: Optional[float]) -> Optional[float]:
    return None if x is None else round(x, 4)


def _summarise(rows: list) -> dict:
    """Totals for a list of ai_usage rows: calls, failures, tokens, cost, and calls whose cost can't be known."""
    total = {"calls": 0, "failed": 0, "unknown_tokens": 0, "unpriced": 0,
             "input_tokens": 0, "output_tokens": 0, "cached_tokens": 0, "cost": 0.0}
    for r in rows:
        total["calls"] += 1
        total["failed"] += 0 if r.ok else 1
        if r.input_tokens is None or r.output_tokens is None:
            total["unknown_tokens"] += 1
            continue
        total["input_tokens"] += r.input_tokens
        total["output_tokens"] += r.output_tokens
        total["cached_tokens"] += (r.cache_read_tokens or 0) + (r.cache_write_tokens or 0)
        cost = call_cost(r.model, r.created_at, r.input_tokens, r.cache_read_tokens, r.cache_write_tokens,
                         r.output_tokens)
        if cost is None:
            total["unpriced"] += 1
        else:
            total["cost"] += cost
    total["cost"] = _round(total["cost"])
    return total


def _grouped(rows: list, key) -> list:
    groups = defaultdict(list)
    for r in rows:
        groups[key(r)].append(r)
    out = [{"name": name, "label": FEATURE_LABELS.get(name, name), **_summarise(group)}
           for name, group in groups.items()]
    return sorted(out, key=lambda g: (-(g["cost"] or 0), -g["calls"], g["name"]))


def usage_report(db, excluded: set, now: Optional[datetime] = None) -> dict:
    """Everything the Usage card shows. Totals only: no student is named or listed."""
    now = now or _now()
    today = now.date()
    excluded_ids = {uid for (uid,) in db.query(User.id).filter(func.lower(User.email).in_(excluded))} if excluded else set()

    month_start = datetime(now.year, now.month, 1)
    since = min(now - timedelta(days=30), month_start)
    rows = db.query(AiUsage).filter(AiUsage.created_at >= since).all()

    def counted(r) -> bool:   # a student's call: not an excluded account's, not the admin's question import
        return r.user_id not in excluded_ids and r.feature != "admin_import"

    periods = {}
    for days in (7, 30):
        start = now - timedelta(days=days)
        part = [r for r in rows if r.created_at >= start and counted(r)]
        periods[str(days)] = {**_summarise(part),
                              "by_feature": _grouped(part, lambda r: r.feature),
                              "by_model": _grouped(part, lambda r: r.model)}
    everyone_30 = [r for r in rows if r.created_at >= now - timedelta(days=30)]
    everyone_month = [r for r in rows if r.created_at >= month_start]

    # Active users: any tool, any use, in the 7 days up to and including today (UTC).
    week_start = today - timedelta(days=6)
    activity = (db.query(DailyActivity.user_id, DailyActivity.day, DailyActivity.tool, DailyActivity.answers)
                .filter(DailyActivity.day >= today - timedelta(days=45)).all())
    activity = [a for a in activity if a.user_id not in excluded_ids]
    active_users = {a.user_id for a in activity if a.day >= week_start}

    answers = {t: 0 for t in MARKING_TOOLS}
    for a in activity:
        if a.day >= week_start and a.tool in answers:
            answers[a.tool] += a.answers

    # Activation and week 1 return, for accounts whose first week is over (joined 8 to 37 days ago) and that
    # joined after recording began, so an account isn't counted as idle for days nobody was recording.
    first = db.query(func.min(DailyActivity.day)).scalar()
    cohort, activated, returned = 0, 0, 0
    if first is not None:
        by_user = defaultdict(list)
        for a in activity:
            by_user[a.user_id].append(a)
        joined = (db.query(User.id, User.created_at)
                  .filter(User.created_at.isnot(None)).all())
        for uid, created in joined:
            if uid in excluded_ids:
                continue
            day0 = created.date()
            if day0 < first or not (today - timedelta(days=37) <= day0 <= today - timedelta(days=8)):
                continue
            cohort += 1
            mine = by_user.get(uid, [])
            if any(a.answers > 0 and a.tool in MARKING_TOOLS and day0 <= a.day <= day0 + timedelta(days=7) for a in mine):
                activated += 1
            if any(day0 + timedelta(days=1) <= a.day <= day0 + timedelta(days=7) for a in mine):
                returned += 1

    week = periods["7"]
    recorded_since = db.query(func.min(AiUsage.created_at)).scalar()
    return {
        "generated_at": now.isoformat() + "Z",
        "recording_since": min([d for d in (first, recorded_since.date() if recorded_since else None) if d],
                               default=None),
        "excluded_accounts": len(excluded_ids),
        "headline": {
            "weekly_active_users": len(active_users),
            "activated": {"count": activated, "of": cohort},
            "week1_return": {"count": returned, "of": cohort},
            "answers_marked": {"total": sum(answers.values()), **answers},
            "ai_cost_per_active_user": {
                "cost": _round(week["cost"] / len(active_users)) if active_users else None,
                "total_cost": week["cost"], "active_users": len(active_users),
                "uncosted_calls": week["unknown_tokens"] + week["unpriced"],
            },
        },
        "periods": periods,
        "all_accounts": {
            "last_30_days": _summarise(everyone_30),
            "this_month": {**_summarise(everyone_month), "month": month_start.strftime("%B %Y")},
        },
    }
