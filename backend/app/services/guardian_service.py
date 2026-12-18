"""
The read-only parent or teacher view (hackathon-works, Dec 2026).

A student makes an 8-character invite code (valid 7 days, used once) and passes it on themselves, so no email is
sent. A guardian account enters it and gets a GuardianLink. Every read of a student goes through `_linked_student`,
which answers 404 unless a link row exists, so a guardian with no link, or a removed one, can't tell whether the
student exists. A guardian sees scores, grades, topic strength, tasks (titles and dates, never their notes) and
focus minutes: never uploads, chat, notes or Scripted scans.
"""
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import FocusSession, GuardianInvite, GuardianLink, Task, User
from app.services import progress_service

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"   # no 0/O, 1/I: read aloud or copied by hand
CODE_LENGTH = 8
CODE_DAYS = 7
MAX_LINKS = 40          # a teacher's class; also caps what one guardian account can read
UPCOMING_DAYS = 7


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    """SQLite hands back naive datetimes; Postgres aware ones. Compare them as UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def is_guardian(user: User) -> bool:
    return (user.role or "student") == "guardian"


def _need_student(user: User):
    if is_guardian(user):
        raise HTTPException(403, "Only a student account can share its progress.")


def _need_guardian(user: User):
    if not is_guardian(user):
        raise HTTPException(403, "Only a parent or teacher account can add a student.")


def normalise_code(code: str) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())


def make_invite(db: Session, student: User) -> Dict:
    """A new code; earlier unused codes stop working, so only the latest one shared is live."""
    _need_student(student)
    now = _now()
    db.query(GuardianInvite).filter(GuardianInvite.student_id == student.id,
                                    GuardianInvite.used_at.is_(None)).delete(synchronize_session=False)
    while True:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        if not db.query(GuardianInvite).filter(GuardianInvite.code == code).first():
            break
    invite = GuardianInvite(student_id=student.id, code=code, expires_at=now + timedelta(days=CODE_DAYS))
    db.add(invite)
    db.commit()
    return {"code": code, "expires_at": invite.expires_at.isoformat()}


def link(db: Session, guardian: User, code: str) -> Dict:
    _need_guardian(guardian)
    code = normalise_code(code)
    invite = db.query(GuardianInvite).filter(GuardianInvite.code == code).first() if len(code) == CODE_LENGTH else None
    if not invite or invite.used_at is not None or _aware(invite.expires_at) < _now():
        raise HTTPException(400, "That code doesn't work. Codes last 7 days and work once: ask the student for a new one.")
    if invite.student_id == guardian.id:
        raise HTTPException(400, "That code is your own.")
    student = db.get(User, invite.student_id)
    if not student:
        raise HTTPException(400, "That code doesn't work. Ask the student for a new one.")
    existing = db.query(GuardianLink).filter(GuardianLink.guardian_id == guardian.id,
                                             GuardianLink.student_id == student.id).first()
    if not existing:
        if db.query(GuardianLink).filter(GuardianLink.guardian_id == guardian.id).count() >= MAX_LINKS:
            raise HTTPException(400, f"An account can follow up to {MAX_LINKS} students.")
        existing = GuardianLink(guardian_id=guardian.id, student_id=student.id)
        db.add(existing)
    invite.used_at = _now()
    db.commit()
    db.refresh(existing)
    return {"link_id": existing.id, "student_id": student.id, "name": student.name}


def list_students(db: Session, guardian: User) -> List[Dict]:
    _need_guardian(guardian)
    rows = (db.query(GuardianLink, User).join(User, User.id == GuardianLink.student_id)
            .filter(GuardianLink.guardian_id == guardian.id).order_by(User.name).all())
    return [{"link_id": l.id, "student_id": u.id, "name": u.name,
             "since": l.created_at.isoformat() if l.created_at else None} for l, u in rows]


def list_guardians(db: Session, student: User) -> Dict:
    """What the student sees under Share my progress: who can read it, and the live code if there is one."""
    rows = (db.query(GuardianLink, User).join(User, User.id == GuardianLink.guardian_id)
            .filter(GuardianLink.student_id == student.id).order_by(GuardianLink.created_at).all())
    now = _now()
    live = [i for i in db.query(GuardianInvite).filter(GuardianInvite.student_id == student.id,
                                                        GuardianInvite.used_at.is_(None)).all()
            if _aware(i.expires_at) >= now]
    live.sort(key=lambda i: _aware(i.expires_at), reverse=True)
    return {"guardians": [{"link_id": l.id, "name": u.name, "email": u.email,
                           "since": l.created_at.isoformat() if l.created_at else None} for l, u in rows],
            "invite": ({"code": live[0].code, "expires_at": _aware(live[0].expires_at).isoformat()} if live else None)}


def remove_link(db: Session, user: User, link_id: int) -> None:
    """Either side can end a link: the student (from Share my progress) or the guardian (from My students)."""
    row = db.get(GuardianLink, link_id)
    if not row or user.id not in (row.student_id, row.guardian_id):
        raise HTTPException(404, "Not found.")
    db.delete(row)
    db.commit()


def _linked_student(db: Session, guardian: User, student_id: int) -> User:
    _need_guardian(guardian)
    row = db.query(GuardianLink).filter(GuardianLink.guardian_id == guardian.id,
                                        GuardianLink.student_id == student_id).first()
    student = db.get(User, student_id) if row else None
    if not student:
        raise HTTPException(404, "Not found.")
    return student


def student_view(db: Session, guardian: User, student_id: int, today: date) -> Dict:
    student = _linked_student(db, guardian, student_id)
    progress = progress_service.build(db, student.id, today)
    week_start = today - timedelta(days=today.weekday())

    open_tasks = (db.query(Task).filter(Task.user_id == student.id, Task.done.is_(False), Task.due_date.isnot(None))
                  .order_by(Task.due_date).all())
    as_row = lambda t: {"title": t.title, "kind": t.kind, "subject_code": t.subject_code,
                        "due_date": t.due_date.isoformat()}
    overdue = [as_row(t) for t in open_tasks if t.due_date < today]
    upcoming = [as_row(t) for t in open_tasks if today <= t.due_date <= today + timedelta(days=UPCOMING_DAYS)]
    done_week = sum(1 for t in db.query(Task).filter(Task.user_id == student.id, Task.done.is_(True),
                                                     Task.done_at.isnot(None)).all()
                    if progress_service._as_date(t.done_at) >= week_start)
    focus_week = sum(f.minutes or 0 for f in db.query(FocusSession).filter(
        FocusSession.user_id == student.id, FocusSession.finished_at.isnot(None)).all()
        if f.started_at and progress_service._as_date(f.started_at) >= week_start)

    recent = sorted(
        [{"kind": "paper", "subject_code": p["subject_code"], "label": p.get("paper_file") or p["subject_code"],
          "percent": round(100 * p["marks"] / p["total"], 1) if p.get("total") else None,
          "grade": p.get("grade"), "on": p.get("sat_on")} for p in progress["papers"]]
        + [{"kind": "practice", "subject_code": p["subject_code"], "label": "Practice test" + (" (Hard Mode)" if p["hard"] else ""),
            "percent": p["percent"], "grade": None, "on": p["on"]} for p in progress["practice"]],
        key=lambda r: r["on"] or "", reverse=True)[:8]

    return {"student": {"id": student.id, "name": student.name},
            "subjects": progress["tracker"], "topics": progress["topics"],
            "overdue": overdue, "upcoming": upcoming, "tasks_done_this_week": done_week,
            "focus_minutes_this_week": focus_week, "recent": recent,
            "weeks": progress["weeks"], "papers": progress["papers"], "practice": progress["practice"],
            "has_data": progress["has_data"]}
