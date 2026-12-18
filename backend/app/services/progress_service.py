"""
Everything the Progress page draws, in one call (GET /api/progress): scores over time, topic strength, focus
minutes per subject per week, tasks done per week, and the Grade Tracker. One student's own rows only.
"""
import json
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import FocusSession, PaperScore, SavedResult, StudentSubject, Task
from app.services import grade_service
from app.services.mock_test_service import get_performance_summary
from app.services.study_service import catalog_entry, list_scores

WEEKS = 8
PRACTICE_LIMIT = 200


def _as_date(value) -> date:
    if isinstance(value, datetime):
        return value.date()
    return value


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _weeks(today: date) -> List[date]:
    this = _week_start(today)
    return [this - timedelta(weeks=i) for i in range(WEEKS - 1, -1, -1)]


def _name(code: str) -> str:
    entry = catalog_entry(code) if code else None
    return entry[1] if entry else (code or "No subject")


def build(db: Session, user_id: int, today: date) -> Dict:
    subjects = db.query(StudentSubject).filter(StudentSubject.user_id == user_id).order_by(StudentSubject.id).all()
    weeks = _weeks(today)
    week_keys = [w.isoformat() for w in weeks]
    first_week = weeks[0]

    # Scores over time: complete papers (with a grade where Arrow has thresholds) and practice results.
    papers = list_scores(db, user_id)
    practice = []
    for row in (db.query(SavedResult)
                .filter(SavedResult.user_id == user_id, SavedResult.kind == "mock_result")
                .order_by(SavedResult.created_at.desc()).limit(PRACTICE_LIMIT).all()):
        try:
            p = json.loads(row.payload_json)
        except (TypeError, ValueError):
            continue
        if not p.get("max_score"):
            continue
        practice.append({"subject_code": p.get("subject_code") or "", "percent": round(float(p.get("percentage") or 0), 1),
                         "score": p.get("score"), "max_score": p.get("max_score"), "hard": bool(p.get("hard")),
                         "on": _as_date(row.created_at).isoformat() if row.created_at else None})
    practice.reverse()

    # Topic strength: the existing performance summary, weakest first.
    summary = get_performance_summary(db, user_id)
    topics = [{"topic": t.topic, "subject_code": t.subject_code, "attempts": t.attempts,
               "accuracy_pct": t.accuracy_pct} for t in summary.topics][:12]

    # Focus minutes per subject per week.
    focus: Dict[str, Dict[str, int]] = {}
    for f in db.query(FocusSession).filter(FocusSession.user_id == user_id, FocusSession.finished_at.isnot(None)).all():
        day = _as_date(f.started_at)
        if not day or day < first_week:
            continue
        key = _week_start(day).isoformat()
        code = f.subject_code or ""
        focus.setdefault(code, {k: 0 for k in week_keys})
        if key in focus[code]:
            focus[code][key] += f.minutes or 0
    focus_series = [{"subject_code": c, "name": _name(c), "minutes": [m[k] for k in week_keys]}
                    for c, m in sorted(focus.items())]

    # Tasks done per week.
    done = {k: 0 for k in week_keys}
    for t in db.query(Task).filter(Task.user_id == user_id, Task.done.is_(True), Task.done_at.isnot(None)).all():
        key = _week_start(_as_date(t.done_at)).isoformat()
        if key in done:
            done[key] += 1

    # The Grade Tracker: per subject, the grade typed in, the scores, and a predicted range where Arrow holds
    # thresholds and there are enough complete papers.
    tracker = []
    for s in subjects:
        mine = [p for p in papers if p["subject_code"] == s.code]
        graded = [p for p in mine if p.get("grade")]
        entry = {"code": s.code, "name": s.name, "level": s.level, "current_grade": s.current_grade,
                 "target_grade": s.target_grade, "exam_date": s.exam_date.isoformat() if s.exam_date else None,
                 "papers": len(mine), "latest": mine[-1] if mine else None,
                 "practice": len([p for p in practice if p["subject_code"] == s.code])}
        if grade_service.has_thresholds(s.code):
            points = [(date.fromisoformat(p["sat_on"]), p["grade_point"]) for p in graded if p.get("sat_on")]
            entry["predicted"] = grade_service.predicted_range(points, s.exam_date, today)
        else:
            entry["predicted"] = None
        tracker.append(entry)

    return {"weeks": week_keys, "papers": papers, "practice": practice, "topics": topics,
            "focus": focus_series, "tasks_done": [done[k] for k in week_keys], "tracker": tracker,
            "has_data": bool(papers or practice or topics or focus_series or any(done.values()))}
