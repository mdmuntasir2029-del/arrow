"""
Today's study plan.

Code decides what matters; the AI only arranges and explains it:

1. Gather (code): open tasks overdue or due within 7 days, exams within 60 days, weak topics (at least
   WEAK_MIN_ANSWERS answers, under WEAK_BELOW_PCT% of the marks) and focus minutes per subject this week.
2. Rank (code): each candidate scores on urgency, weakness and neglect; the top MAX_CANDIDATES go forward,
   each with its reason in words ("due tomorrow", "52% over 12 answers").
3. Arrange (AI): Claude Haiku gets only those candidates and the time budget, and returns ordered blocks
   (candidate id, minutes, one sentence of advice).
4. Check (code): unknown or repeated ids are dropped and the total is capped at the budget. What each block
   links to comes from the candidate, never from the AI.
5. Fall back (code): if the AI fails or returns nothing usable, the plan is built from the ranking and says so,
   and the day's use is given back (note_ai_fallback).

The plan is saved in saved_results as kind "study_plan", one per day.
"""
import json
import logging
import os
import re
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models import FocusSession, SavedResult, StudentSubject, Task
from app.services.ai_quota_service import note_ai_fallback
from app.services.mock_test_service import WEAK_BELOW_PCT, WEAK_MIN_ANSWERS, get_performance_summary
from app.services.results_service import replace_result, save_result
from app.services.study_service import catalog_entry

logger = logging.getLogger(__name__)

KIND = "study_plan"
BUDGETS = (30, 60, 90, 120)
MAX_CANDIDATES = 8
TASK_WINDOW_DAYS = 7
EXAM_WINDOW_DAYS = 60
MIN_BLOCK = 10
MODEL = "claude-haiku-4-5-20251001"

_TASK_KIND_WORDS = {"homework": "Homework", "test": "Test", "exam": "Exam", "revision": "Revision"}
# A test or exam task matters more than homework due the same day.
_TASK_KIND_WEIGHT = {"exam": 15, "test": 10, "homework": 0, "revision": -5}


# ── Words ──

def _days_words(n: int) -> str:
    if n < -1:
        return f"{-n} days overdue"
    if n == -1:
        return "1 day overdue"
    if n == 0:
        return "due today"
    if n == 1:
        return "due tomorrow"
    return f"due in {n} days"


def _subject_name(code: Optional[str]) -> str:
    if not code:
        return ""
    entry = catalog_entry(code)
    return entry[1] if entry else code


# ── 1. Gather and 2. Rank ──

def gather_candidates(db: Session, user_id: int, today: date) -> List[Dict]:
    """Every candidate for today's plan, ranked, best first (not yet cut to MAX_CANDIDATES)."""
    subjects = db.query(StudentSubject).filter(StudentSubject.user_id == user_id).all()
    levels = {s.code: s.level for s in subjects}

    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    minutes_by_subject: Dict[str, int] = {}
    for f in (db.query(FocusSession)
              .filter(FocusSession.user_id == user_id, FocusSession.finished_at.isnot(None))
              .all()):
        started = f.started_at
        if started is not None and started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        if started is None or started < week_ago or not f.subject_code:
            continue
        minutes_by_subject[f.subject_code] = minutes_by_subject.get(f.subject_code, 0) + (f.minutes or 0)

    def neglected(code: Optional[str]) -> bool:
        return bool(code) and code in levels and minutes_by_subject.get(code, 0) == 0

    out: List[Dict] = []

    # Tasks: overdue or due within the week.
    horizon = today + timedelta(days=TASK_WINDOW_DAYS)
    tasks = (db.query(Task)
             .filter(Task.user_id == user_id, Task.done.is_(False), Task.due_date.isnot(None),
                     Task.due_date <= horizon)
             .all())
    for t in tasks:
        days = (t.due_date - today).days
        score = 100 - 10 * max(days, 0) + 5 * min(-days, 4) + _TASK_KIND_WEIGHT.get(t.kind, 0)
        reasons = [_days_words(days)]
        if neglected(t.subject_code):
            score += 8
            reasons.append("no study time on this subject this week")
        out.append({
            "id": f"t{t.id}", "kind": "task", "title": t.title,
            "detail": _TASK_KIND_WORDS.get(t.kind, "Task"),
            "subject_code": t.subject_code, "subject_name": _subject_name(t.subject_code),
            "score": score, "reason": ", ".join(reasons),
            "action": {"type": "task", "task_id": t.id, "subject_code": t.subject_code},
        })

    # Weak topics, on the same rule as the weak-topic test.
    summary = get_performance_summary(db, user_id)
    for i, topic in enumerate(summary.topics):
        if topic.attempts < WEAK_MIN_ANSWERS or topic.accuracy_pct >= WEAK_BELOW_PCT:
            continue
        code = topic.subject_code or None
        score = 40 + (WEAK_BELOW_PCT - topic.accuracy_pct) + min(topic.wrong_count, 10)
        reasons = [f"{round(topic.accuracy_pct)}% over {topic.attempts} answers"]
        if neglected(code):
            score += 8
            reasons.append("no study time on this subject this week")
        out.append({
            "id": f"w{i + 1}", "kind": "weak", "title": topic.topic,
            "detail": "Weak topic", "subject_code": code, "subject_name": _subject_name(code),
            "score": score, "reason": ", ".join(reasons),
            "action": {"type": "weak", "subject_code": code, "topic": topic.topic},
        })

    # Subjects: an exam coming up, or no study time this week.
    for s in subjects:
        days = (s.exam_date - today).days if s.exam_date else None
        exam_soon = days is not None and 0 <= days <= EXAM_WINDOW_DAYS
        quiet = neglected(s.code)
        if not exam_soon and not quiet:
            continue
        reasons, score = [], 0
        if exam_soon:
            score += 30 + (EXAM_WINDOW_DAYS - days)
            reasons.append("exam today" if days == 0 else "exam tomorrow" if days == 1 else f"exam in {days} days")
        if quiet:
            score += 20
            reasons.append("no study time logged this week")
        out.append({
            "id": f"s{s.code}", "kind": "paper" if exam_soon else "revise",
            "title": s.name, "detail": "Past paper practice" if exam_soon else "Revision",
            "subject_code": s.code, "subject_name": s.name,
            "score": score, "reason": ", ".join(reasons),
            "action": {"type": "paper", "subject_code": s.code, "level": s.level},
        })

    out.sort(key=lambda c: (-c["score"], c["id"]))
    return out


# ── 3. Arrange (AI) and 4. Check ──

_SYSTEM_PROMPT = (
    "You arrange a Cambridge O Level or A Level student's study time for today. You are given a numbered list "
    "of things to work on, already chosen and ranked by Arrow, each with the reason it matters, and the minutes "
    "the student has. Put them in a sensible order for one sitting and give each block its minutes and one short "
    "sentence of practical advice for that block. Use only ids from the list, each at most once. You may leave "
    "items out if the time is short. The minutes must add up to no more than the time available, and each block "
    f"needs at least {MIN_BLOCK} minutes. Write plainly to the student as 'you'. Don't invent tasks, topics, "
    "dates or marks.\n\n"
    'Return ONLY JSON, no markdown fences: {"blocks":[{"id":"...","minutes":20,"advice":"..."}]}'
)


def _ask_ai(candidates: List[Dict], minutes: int) -> Optional[str]:
    """The raw reply from Haiku, or None when there's no key or the call failed."""
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        return None
    lines = [f"Time available: {minutes} minutes.", "", "Items (best first):"]
    for c in candidates:
        subject = f" ({c['subject_name']})" if c.get("subject_name") and c["kind"] in ("task", "weak") else ""
        lines.append(f"- id {c['id']}: {c['detail']}: {c['title']}{subject}. Why: {c['reason']}.")
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=key)
        resp = client.messages.create(
            model=MODEL, max_tokens=800, system=_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": "\n".join(lines)}],
        )
        return resp.content[0].text
    except Exception:
        logger.exception("Planner: the AI call failed")
        return None


def check_blocks(raw: Optional[str], candidates: List[Dict], minutes: int) -> List[Dict]:
    """The AI's blocks that survive the checks: known ids, each once, at least MIN_BLOCK minutes, the total
    within the budget. Advice is trimmed to one plain sentence's worth."""
    if not raw:
        return []
    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    try:
        start, end = text.index("{"), text.rindex("}") + 1
        data = json.loads(text[start:end])
    except (ValueError, TypeError):
        return []
    by_id = {c["id"]: c for c in candidates}
    blocks, seen, total = [], set(), 0
    for b in data.get("blocks") or []:
        if not isinstance(b, dict):
            continue
        cid = str(b.get("id", "")).strip()
        if cid not in by_id or cid in seen:
            continue
        try:
            mins = int(round(float(b.get("minutes", 0))))
        except (TypeError, ValueError):
            continue
        mins = max(MIN_BLOCK, mins)
        if total + mins > minutes:
            mins = minutes - total
            if mins < MIN_BLOCK:
                break
        advice = " ".join(str(b.get("advice") or "").split())[:240]
        seen.add(cid)
        total += mins
        blocks.append(_block(by_id[cid], mins, advice))
    return blocks


def _block(c: Dict, minutes: int, advice: str) -> Dict:
    keep = ("id", "kind", "title", "detail", "subject_code", "subject_name", "reason", "action")
    return {**{k: c.get(k) for k in keep}, "minutes": minutes, "advice": advice}


# ── 5. Fall back ──

_FALLBACK_MINUTES = {"task": 25, "weak": 20, "paper": 30, "revise": 20}
_FALLBACK_ADVICE = {
    "task": "Finish what you can, then note where you got stuck to ask about.",
    "weak": "Do a short set of questions on this topic and read the explanation for each one you miss.",
    "paper": "Do one timed section of a past paper, then mark it with the mark scheme.",
    "revise": "Go over your notes for one topic, then test yourself on it without looking.",
}


def ranked_blocks(candidates: List[Dict], minutes: int) -> List[Dict]:
    """A plan built in code from the ranking alone: best first, each block its usual length, within the budget."""
    blocks, total = [], 0
    for c in candidates:
        left = minutes - total
        if left < MIN_BLOCK:
            break
        mins = min(_FALLBACK_MINUTES.get(c["kind"], 20), left)
        blocks.append(_block(c, mins, _FALLBACK_ADVICE.get(c["kind"], "")))
        total += mins
    # Time left over goes to the first block rather than being lost.
    if blocks and total < minutes:
        blocks[0]["minutes"] += minutes - total
    return blocks


# ── The plan ──

def make_plan(db: Session, user_id: int, minutes: int, day: date) -> Dict:
    ranked = gather_candidates(db, user_id, day)
    candidates = ranked[:MAX_CANDIDATES]
    plan = {
        "day": day.isoformat(), "minutes": minutes,
        "made_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "candidate_count": len(ranked), "blocks": [], "source": "none", "note": "",
    }
    if not candidates:
        # Nothing to rank, so the AI isn't asked; the use is given back.
        note_ai_fallback()
        plan["note"] = ("Nothing is due this week, no exam is close and no topic looks weak yet. Add your work in "
                        "My Work and exam dates in My Subjects, and the plan fills in.")
    else:
        blocks = check_blocks(_ask_ai(candidates, minutes), candidates, minutes)
        if blocks:
            plan["blocks"], plan["source"] = blocks, "ai"
        else:
            note_ai_fallback()
            plan["blocks"], plan["source"] = ranked_blocks(candidates, minutes), "ranked"
            plan["note"] = "Arrow's AI couldn't arrange this plan, so these are your top items in ranked order."
    plan["total_minutes"] = sum(b["minutes"] for b in plan["blocks"])
    _save(db, user_id, plan)
    return plan


def _todays_row(db: Session, user_id: int, day: date) -> Optional[SavedResult]:
    for row in (db.query(SavedResult)
                .filter(SavedResult.user_id == user_id, SavedResult.kind == KIND)
                .order_by(SavedResult.created_at.desc())
                .limit(5)
                .all()):
        try:
            if json.loads(row.payload_json).get("day") == day.isoformat():
                return row
        except (TypeError, ValueError):
            continue
    return None


def _save(db: Session, user_id: int, plan: Dict) -> None:
    row = _todays_row(db, user_id, date.fromisoformat(plan["day"]))
    if row:
        replace_result(db, row, plan)
    else:
        save_result(db, user_id, KIND, plan)


def get_plan(db: Session, user_id: int, day: date) -> Optional[Dict]:
    row = _todays_row(db, user_id, day)
    return json.loads(row.payload_json) if row else None


def resolve_day(value: Optional[str]) -> date:
    """The student's own date (their device's), trusted only within a day of the server's, since time zones
    differ by at most that much."""
    server = datetime.now(timezone.utc).date()
    try:
        d = date.fromisoformat(value) if value else server
    except ValueError:
        return server
    return d if abs((d - server).days) <= 1 else server
