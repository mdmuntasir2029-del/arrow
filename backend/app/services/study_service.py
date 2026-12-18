"""The study space (hackathon-works, Dec 2026): a student's subjects, their work (homework, tests, exams, revision),
Focus Mode sittings and the marks they log for complete past papers. Every read and write is scoped to one user."""
import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.data.cambridge_subjects import CAMBRIDGE_SUBJECTS
from app.models import FocusSession, PaperScore, StudentSubject, Task

MAX_SUBJECTS = 15
MAX_OPEN_TASKS = 300
# A question paper's file name as PapaCambridge has it: 5054_s23_qp_12.pdf (variant-less papers are qp_1).
PAPER_FILE_RE = re.compile(r"^(\d{4})_([msw]\d{2})_qp_(\d{1,2})\.pdf$")


def catalog_entry(code: str) -> Optional[tuple]:
    """(level, name) for a Cambridge code Arrow knows, else None."""
    for level, subjects in CAMBRIDGE_SUBJECTS.items():
        if code in subjects:
            return level, subjects[code]
    return None


def catalog() -> list:
    return [{"code": code, "name": name, "level": level}
            for level, subjects in CAMBRIDGE_SUBJECTS.items() for code, name in subjects.items()]


def _iso(v):
    return v.isoformat() if v else None


# ── My Subjects ──────────────────────────────────────────────────────────────

def subject_dict(s: StudentSubject) -> dict:
    days = (s.exam_date - date.today()).days if s.exam_date else None
    return {"code": s.code, "name": s.name, "level": s.level, "exam_date": _iso(s.exam_date),
            "days_to_exam": days, "current_grade": s.current_grade, "target_grade": s.target_grade}


def list_subjects(db: Session, user_id: int) -> list:
    rows = db.query(StudentSubject).filter(StudentSubject.user_id == user_id).all()
    # Nearest exam first; subjects without a date after them, by name.
    rows.sort(key=lambda s: (s.exam_date is None, s.exam_date or date.max, s.name))
    return [subject_dict(s) for s in rows]


def _get_subject(db: Session, user_id: int, code: str) -> StudentSubject:
    row = db.query(StudentSubject).filter(StudentSubject.user_id == user_id, StudentSubject.code == code).first()
    if not row:
        raise HTTPException(404, "That subject isn't in your list.")
    return row


def add_subject(db: Session, user_id: int, data: dict) -> dict:
    entry = catalog_entry(data["code"])
    if not entry:
        raise HTTPException(422, "Arrow doesn't know that subject code. Pick a subject from the list.")
    q = db.query(StudentSubject).filter(StudentSubject.user_id == user_id)
    if q.filter(StudentSubject.code == data["code"]).first():
        raise HTTPException(409, "That subject is already in your list.")
    if q.count() >= MAX_SUBJECTS:
        raise HTTPException(400, f"You can keep up to {MAX_SUBJECTS} subjects.")
    level, name = entry
    row = StudentSubject(user_id=user_id, code=data["code"], level=level, name=name,
                         exam_date=data.get("exam_date"), current_grade=data.get("current_grade"),
                         target_grade=data.get("target_grade"))
    db.add(row)
    db.commit()
    return subject_dict(row)


def update_subject(db: Session, user_id: int, code: str, changes: dict) -> dict:
    row = _get_subject(db, user_id, code)
    for key in ("exam_date", "current_grade", "target_grade"):
        if key in changes:
            setattr(row, key, changes[key])
    db.commit()
    return subject_dict(row)


def remove_subject(db: Session, user_id: int, code: str) -> None:
    db.delete(_get_subject(db, user_id, code))
    db.commit()


# ── My Work ──────────────────────────────────────────────────────────────────

def task_dict(t: Task) -> dict:
    return {"id": t.id, "title": t.title, "kind": t.kind, "subject_code": t.subject_code,
            "due_date": _iso(t.due_date), "notes": t.notes or "", "done": bool(t.done),
            "done_at": _iso(t.done_at), "created_at": _iso(t.created_at)}


def list_tasks(db: Session, user_id: int, include_done: bool = False) -> list:
    q = db.query(Task).filter(Task.user_id == user_id)
    if not include_done:
        q = q.filter(Task.done.is_(False))
    rows = q.all()
    rows.sort(key=lambda t: (bool(t.done), t.due_date is None, t.due_date or date.max, t.id))
    return [task_dict(t) for t in rows]


def _get_task(db: Session, user_id: int, task_id: int) -> Task:
    row = db.query(Task).filter(Task.user_id == user_id, Task.id == task_id).first()
    if not row:
        raise HTTPException(404, "That task wasn't found.")
    return row


def add_task(db: Session, user_id: int, data: dict) -> dict:
    open_count = db.query(Task).filter(Task.user_id == user_id, Task.done.is_(False)).count()
    if open_count >= MAX_OPEN_TASKS:
        raise HTTPException(400, "That's a lot of open work. Tick some off or delete old tasks first.")
    row = Task(user_id=user_id, title=data["title"], kind=data.get("kind") or "homework",
               subject_code=data.get("subject_code"), due_date=data.get("due_date"), notes=data.get("notes") or "")
    db.add(row)
    db.commit()
    return task_dict(row)


def update_task(db: Session, user_id: int, task_id: int, changes: dict) -> dict:
    row = _get_task(db, user_id, task_id)
    for key in ("title", "kind", "subject_code", "due_date", "notes"):
        if key in changes:
            value = changes[key]
            if key == "title":
                value = (value or "").strip()
                if not value:
                    raise HTTPException(422, "Give the task a name.")
            if key in ("kind", "notes") and value is None:
                continue
            setattr(row, key, value)
    if "done" in changes and changes["done"] is not None:
        row.done = bool(changes["done"])
        row.done_at = datetime.now(timezone.utc) if row.done else None
    db.commit()
    return task_dict(row)


def remove_task(db: Session, user_id: int, task_id: int) -> None:
    db.delete(_get_task(db, user_id, task_id))
    db.commit()


# ── Focus Mode ───────────────────────────────────────────────────────────────

def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def focus_dict(f: FocusSession) -> dict:
    return {"id": f.id, "subject_code": f.subject_code, "task_id": f.task_id,
            "planned_minutes": f.planned_minutes, "minutes": f.minutes,
            "started_at": _iso(f.started_at), "finished_at": _iso(f.finished_at)}


def start_focus(db: Session, user_id: int, data: dict) -> dict:
    if data.get("task_id") is not None:
        _get_task(db, user_id, data["task_id"])   # only one's own task
    row = FocusSession(user_id=user_id, subject_code=data.get("subject_code"), task_id=data.get("task_id"),
                       planned_minutes=data.get("planned_minutes") or 25,
                       started_at=datetime.now(timezone.utc))
    db.add(row)
    db.commit()
    return focus_dict(row)


def finish_focus(db: Session, user_id: int, session_id: int, claimed: int) -> dict:
    row = db.query(FocusSession).filter(FocusSession.user_id == user_id, FocusSession.id == session_id).first()
    if not row:
        raise HTTPException(404, "That focus session wasn't found.")
    if row.finished_at:
        raise HTTPException(409, "That focus session has already finished.")
    now = datetime.now(timezone.utc)
    elapsed = int((now - _aware(row.started_at)).total_seconds() // 60)
    # Minutes are what the student says they focused, never more than the time that actually passed.
    minutes = max(0, min(claimed, elapsed))
    if minutes < 1:
        # A sitting under a minute isn't logged: it would only add noise to Progress and the planner.
        db.delete(row)
        db.commit()
        return {"id": session_id, "minutes": 0, "logged": False}
    row.minutes = minutes
    row.finished_at = now
    db.commit()
    return {**focus_dict(row), "logged": True}


def list_focus(db: Session, user_id: int, days: int = 7) -> dict:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (db.query(FocusSession).filter(FocusSession.user_id == user_id, FocusSession.started_at >= since)
            .order_by(FocusSession.started_at.desc()).all())
    done = [r for r in rows if r.finished_at is not None]
    return {"sessions": [focus_dict(r) for r in rows],
            "total_minutes": sum(r.minutes or 0 for r in done),
            "finished": len(done)}


# ── Paper scores (only complete past papers; these feed the Grade Tracker) ───

def score_dict(p: PaperScore) -> dict:
    from app.services.grade_service import paper_grade   # thresholds for complete papers, where Arrow holds them
    g = paper_grade(p.subject_code, p.session, p.component, p.marks, p.total)
    return {"id": p.id, "subject_code": p.subject_code, "paper_file": p.paper_file, "component": p.component,
            "session": p.session, "marks": p.marks, "total": p.total,
            "percent": round(100 * p.marks / p.total, 1) if p.total else None,
            "grade": g["grade"] if g else None, "grade_point": g["point"] if g else None,
            "sat_on": _iso(p.sat_on), "source": p.source, "created_at": _iso(p.created_at)}


def list_scores(db: Session, user_id: int, subject_code: Optional[str] = None) -> list:
    q = db.query(PaperScore).filter(PaperScore.user_id == user_id)
    if subject_code:
        q = q.filter(PaperScore.subject_code == subject_code)
    rows = q.all()
    rows.sort(key=lambda p: (p.sat_on or (p.created_at.date() if p.created_at else date.min), p.id))
    return [score_dict(p) for p in rows]


def add_score(db: Session, user_id: int, data: dict) -> dict:
    m = PAPER_FILE_RE.match((data.get("paper_file") or "").strip().lower())
    if not m:
        raise HTTPException(422, "That isn't a question paper file name (like 5054_s23_qp_12.pdf).")
    code, session, component = m.group(1), m.group(2), m.group(3)
    if not catalog_entry(code):
        raise HTTPException(422, "Arrow doesn't know that subject code.")
    if data["marks"] > data["total"]:
        raise HTTPException(422, "Your mark can't be more than the paper's total.")
    if db.query(PaperScore).filter(PaperScore.user_id == user_id).count() >= 1000:
        raise HTTPException(400, "You've logged a great many scores. Delete some old ones first.")
    row = PaperScore(user_id=user_id, subject_code=code, paper_file=m.group(0), component=component,
                     session=session, marks=data["marks"], total=data["total"],
                     sat_on=data.get("sat_on") or date.today(), source=data.get("source") or "logged")
    db.add(row)
    db.commit()
    return score_dict(row)


def remove_score(db: Session, user_id: int, score_id: int) -> None:
    row = db.query(PaperScore).filter(PaperScore.user_id == user_id, PaperScore.id == score_id).first()
    if not row:
        raise HTTPException(404, "That score wasn't found.")
    db.delete(row)
    db.commit()
