"""
Demo data for the GlenTech hackathon (hackathon-works only): one fictional O Level student, "Ayaan Karim (sample
student)", with four weeks of history, and optionally a fictional parent linked to him. Follows Part 2 of the
fit-gap doc: Physics 5054, Chemistry 5070 and Mathematics D 4024; strong in Measurement and Algebra, weak in
Moments, Pressure and Mole calculations, improving over the four weeks.

Every date is worked out from today, so the data never goes stale. Practice results are made by the real
submit_mock_test (multiple choice, marked in code: no AI), so their shape is what the app itself saves. The AI
features shown in the demo still run live; nothing here is an AI answer.

It runs only where ARROW_ENV=demo, never in Railway's production environment:
    ARROW_ENV=demo python -m app.demo_seed --email <student> [--guardian-email <parent>] [--reset]   (from backend/)
On the hackathon environment, main.py's startup runs it once when DEMO_STUDENT_EMAIL is set.
--reset deletes only that student's study rows (and the demo parent link) and writes them again.
"""
import argparse
import json
import os
import secrets
import sys
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (FocusSession, GuardianLink, MockQuestion, PaperScore, SavedResult, StudentSubject, Task,
                        User)
from app.schemas import MockSubmitRequest

STUDENT_NAME = "Ayaan Karim (sample student)"
# The hackathon allows sample data only: the demo accounts carry sample addresses (no real inbox) and are signed in
# to with one click (POST /api/auth/demo), so no code is ever emailed to them.
SAMPLE_STUDENT_EMAIL = "ayaan@sample.arrow"
SAMPLE_GUARDIAN_EMAIL = "nadia@sample.arrow"
GUARDIAN_NAME = "Nadia Karim (sample parent)"
SEED_SOURCE = "demo-seed"


class NotDemo(RuntimeError):
    pass


def check_demo_env() -> None:
    if os.getenv("ARROW_ENV") != "demo":
        raise NotDemo("The demo seed runs only where ARROW_ENV=demo.")
    if (os.getenv("RAILWAY_ENVIRONMENT_NAME") or "").lower() == "production":
        raise NotDemo("The demo seed never runs in Railway's production environment.")


def demo_on() -> bool:
    """The hackathon demo environment: sample accounts only, one-click sign-in, no sign-up."""
    return (os.getenv("ARROW_ENV") == "demo" and bool(os.getenv("DEMO_STUDENT_EMAIL"))
            and (os.getenv("RAILWAY_ENVIRONMENT_NAME") or "").lower() != "production")


def demo_emails() -> dict:
    return {"student": (os.getenv("DEMO_STUDENT_EMAIL") or "").strip().lower(),
            "guardian": (os.getenv("DEMO_GUARDIAN_EMAIL") or "").strip().lower()}


def is_demo_account(user) -> bool:
    return demo_on() and bool(user) and (user.email or "").lower() in {e for e in demo_emails().values() if e}


def _at(today: date, days_ago: int, hour: int = 17) -> datetime:
    return datetime.combine(today - timedelta(days=days_ago), time(hour, 0), tzinfo=timezone.utc)


# ── Practice questions for the weak and strong topics outside the bank (written and checked for this demo) ──
# (question, options A-D, key, explanation)
_ITEMS = {
    ("5054", "Moments"): [
        ("A uniform metre rule is balanced at its 50 cm mark. A 2.0 N weight hangs at the 20 cm mark. Where must a 3.0 N weight hang to balance the rule?",
         ("60 cm mark", "70 cm mark", "80 cm mark", "30 cm mark"), "B", "2.0 N × 30 cm = 60 N cm, so 3.0 N must act 20 cm from the pivot: the 70 cm mark."),
        ("The moment of a force about a pivot is",
         ("the force × the perpendicular distance from the pivot to the line of the force", "the force × the distance moved",
          "the force ÷ the distance from the pivot", "the mass × the distance from the pivot"), "A", "Moment = force × perpendicular distance from the pivot."),
        ("A force of 40 N acts at right angles to the end of a spanner 0.25 m long. What is the moment of the force about the nut?",
         ("0.16 N m", "10 N m", "40 N m", "160 N m"), "B", "40 N × 0.25 m = 10 N m."),
        ("An object is in equilibrium. Which statement is correct?",
         ("The resultant force and the resultant moment on it are both zero.", "Only the resultant force on it is zero.",
          "The clockwise moments are greater than the anticlockwise moments.", "Its weight acts through the pivot."), "A", "Equilibrium needs no resultant force and no resultant moment."),
        ("A child of weight 300 N sits 2.0 m from the pivot of a see-saw. How far from the pivot must a child of weight 400 N sit on the other side to balance it?",
         ("1.5 m", "2.7 m", "0.67 m", "2.0 m"), "A", "300 N × 2.0 m = 600 N m; 600 N m ÷ 400 N = 1.5 m."),
        ("Why is a door handle fixed far from the hinges?",
         ("The same force then gives a larger moment.", "The door is then lighter.", "The force needed is then larger.", "The hinges then carry no force."), "A", "A larger distance from the pivot gives a larger moment for the same force."),
    ],
    ("5054", "Pressure"): [
        ("A force of 200 N acts on an area of 0.50 m². What is the pressure?",
         ("100 Pa", "400 Pa", "200.5 Pa", "0.0025 Pa"), "B", "Pressure = force ÷ area = 200 N ÷ 0.50 m² = 400 Pa."),
        ("Which expression gives the change in pressure at a depth h in a liquid of density ρ?",
         ("ρgh", "ρ ÷ gh", "gh ÷ ρ", "ρg ÷ h"), "A", "Δp = ρgh."),
        ("Water has a density of 1000 kg/m³ and g = 10 N/kg. What is the pressure due to the water at a depth of 5.0 m?",
         ("500 Pa", "5000 Pa", "50 000 Pa", "500 000 Pa"), "C", "ρgh = 1000 × 10 × 5.0 = 50 000 Pa."),
        ("Why do tractors have wide tyres?",
         ("To reduce the pressure on soft ground", "To increase the pressure on soft ground", "To reduce the tractor's weight", "To increase friction with the air"), "A", "A larger area spreads the same weight, so the pressure is lower."),
        ("A block of weight 60 N rests on its smallest face, which measures 0.10 m by 0.20 m. What pressure does it exert?",
         ("300 Pa", "1200 Pa", "3000 Pa", "6000 Pa"), "C", "Area = 0.020 m²; 60 N ÷ 0.020 m² = 3000 Pa."),
        ("One pascal is the same as",
         ("1 N/m²", "1 N m", "1 N/m", "1 kg/m³"), "A", "Pressure is force per area: 1 Pa = 1 N/m²."),
    ],
    ("5070", "Mole calculations"): [
        ("What is the relative molecular mass, Mr, of carbon dioxide, CO₂? (C = 12, O = 16)",
         ("28", "44", "40", "56"), "B", "12 + 2 × 16 = 44."),
        ("How many moles are there in 8.0 g of oxygen gas, O₂? (O = 16)",
         ("0.25 mol", "0.50 mol", "2.0 mol", "4.0 mol"), "A", "Mr of O₂ = 32; 8.0 ÷ 32 = 0.25 mol."),
        ("What is the mass of 0.20 mol of sodium hydroxide, NaOH? (Na = 23, O = 16, H = 1)",
         ("4.0 g", "8.0 g", "20 g", "200 g"), "B", "Mr = 40; 0.20 × 40 = 8.0 g."),
        ("One mole of any gas occupies 24 dm³ at room temperature and pressure. What volume do 2.0 mol occupy?",
         ("12 dm³", "24 dm³", "48 dm³", "96 dm³"), "C", "2.0 × 24 = 48 dm³."),
        ("0.50 mol of a solute is dissolved to make 250 cm³ of solution. What is its concentration?",
         ("0.125 mol/dm³", "2.0 mol/dm³", "0.50 mol/dm³", "125 mol/dm³"), "B", "250 cm³ = 0.250 dm³; 0.50 ÷ 0.250 = 2.0 mol/dm³."),
        ("CaCO₃ → CaO + CO₂. What mass of calcium oxide forms from 50 g of calcium carbonate? (Ca = 40, C = 12, O = 16)",
         ("22 g", "28 g", "50 g", "56 g"), "B", "Mr CaCO₃ = 100, so 0.50 mol; 0.50 mol of CaO (Mr 56) = 28 g."),
    ],
    ("4024", "Algebra"): [
        ("Solve 3x − 7 = 11.", ("x = 6", "x = 4", "x = 18", "x = 1.5"), "A", "3x = 18, so x = 6."),
        ("Expand and simplify (x + 3)(x − 2).", ("x² + x − 6", "x² − x − 6", "x² + 5x − 6", "x² − 6"), "A", "x² − 2x + 3x − 6 = x² + x − 6."),
        ("Factorise x² − 9.", ("(x − 3)(x + 3)", "(x − 3)²", "(x − 9)(x + 1)", "(x + 9)(x − 1)"), "A", "A difference of two squares."),
        ("Make r the subject of A = πr².", ("r = √(A ÷ π)", "r = A ÷ π", "r = √A ÷ π", "r = A ÷ 2π"), "A", "r² = A ÷ π, so r = √(A ÷ π)."),
        ("Solve x + y = 10 and x − y = 4.", ("x = 7, y = 3", "x = 3, y = 7", "x = 6, y = 4", "x = 5, y = 5"), "A", "Adding gives 2x = 14, so x = 7 and y = 3."),
    ],
}

# (days ago, subject, [(topic, number of questions, number right)], hard)
_ATTEMPTS = [
    (26, "5054", [("Measurement", 8, 6)], False),
    (24, "4024", [("Algebra", 5, 4)], False),
    (21, "5054", [("Moments", 6, 2), ("Pressure", 5, 2)], False),
    (17, "5070", [("Mole calculations", 6, 2)], False),
    (12, "5054", [("Measurement", 10, 9)], False),
    (10, "4024", [("Algebra", 5, 5)], False),
    (7, "5054", [("Pressure", 6, 3)], False),
    (5, "5070", [("Mole calculations", 5, 3)], False),
    (3, "5054", [("Moments", 6, 4)], True),
]

# Complete past papers, rising: (days ago, file, marks, total). 5054 ones get a grade from the thresholds.
_PAPERS = [
    (26, "5054_w23_qp_12.pdf", 17, 40),   # C
    (22, "5070_s24_qp_12.pdf", 21, 40),
    (19, "5054_s24_qp_22.pdf", 30, 80),   # C
    (15, "5054_s24_qp_12.pdf", 22, 40),   # C
    (10, "5054_w24_qp_12.pdf", 24, 40),   # C, close to B
    (8, "5070_w24_qp_11.pdf", 24, 40),
    (5, "5054_s25_qp_22.pdf", 41, 80),    # B
    (2, "5054_w25_qp_12.pdf", 27, 40),    # B
]

# (title, kind, subject, due in days (negative: past), done days ago or None)
_TASKS = [
    ("Measurement worksheet", "homework", "5054", -20, 21),
    ("Algebra exercise 4B", "homework", "4024", -16, 17),
    ("Read Chemistry chapter 6: the mole", "revision", "5070", -9, 10),
    ("Physics quiz: Measurement", "test", "5054", -6, 6),
    ("Moments worksheet", "homework", "5054", -2, None),
    ("Mole calculations practice set", "homework", "5070", -1, None),
    ("Pressure questions, textbook page 112", "homework", "5054", 1, None),
    ("Simultaneous equations exercise", "homework", "4024", 3, None),
    ("Chemistry class test: stoichiometry", "test", "5070", 5, None),
    ("Chemistry practical write-up", "homework", "5070", 12, None),
    ("Revise Pressure and Moments", "revision", "5054", 14, None),
    ("Mathematics D mock exam, Paper 1", "exam", "4024", 21, None),
]

# (days ago, subject, minutes). Chemistry has none in the last 7 days, so the plan has a reason to bring it up.
_FOCUS = [
    (27, "5054", 25), (26, "4024", 30), (24, "5070", 20), (23, "5054", 45), (21, "5070", 25), (20, "4024", 15),
    (18, "5054", 30), (17, "5070", 35), (15, "4024", 25), (14, "5054", 50), (12, "5070", 30), (11, "5054", 25),
    (9, "5070", 40), (6, "4024", 30), (5, "5054", 45), (4, "4024", 20), (2, "5054", 30), (1, "4024", 25),
]

# (code, level, name, exam in days, grade now, target)
_SUBJECTS = [
    ("5054", "O", "Physics", 150, "B", "A"),   # B: in step with the latest full paper and the B-to-A range
    ("5070", "O", "Chemistry", 155, "C", "B"),
    ("4024", "O", "Mathematics D", 160, "B", "A"),
]


def _user(db: Session, email: str, name: str, role: str, password: str = None) -> User:
    from app.services.auth_service import hash_password
    email = email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user:   # the demo account under its old address: move it to the sample one
        user = db.query(User).filter(User.name == name).order_by(User.id).first()
        if user:
            user.email = email
    if user:   # the seed's name and role, and no address: the demo shows sample data only
        user.role, user.name, user.country, user.city = role, name, None, None
        db.commit()
        return user
    # No password given: a random one nobody knows. The demo signs in with one click instead.
    user = User(name=name, email=email, password_hash=hash_password(password or secrets.token_urlsafe(24)),
                email_verified=True, role=role)
    db.add(user)
    db.commit()
    return user


def _clear(db: Session, student: User) -> None:
    uid = student.id
    for model in (StudentSubject, Task, FocusSession, PaperScore):
        db.query(model).filter(model.user_id == uid).delete(synchronize_session=False)
    db.query(SavedResult).filter(SavedResult.user_id == uid,
                                 SavedResult.kind.in_(("mock_result", "study_plan"))).delete(synchronize_session=False)
    db.query(MockQuestion).filter(MockQuestion.owner_user_id == uid,
                                  MockQuestion.source == SEED_SOURCE).delete(synchronize_session=False)
    db.query(GuardianLink).filter(GuardianLink.student_id == uid).delete(synchronize_session=False)
    db.commit()


def _questions(db: Session, student: User, code: str, topic: str, n: int, offset: int):
    if (code, topic) not in _ITEMS:   # the real bank (5054 Measurement)
        rows = (db.query(MockQuestion).filter(MockQuestion.kind == "topical", MockQuestion.subject_code == code,
                                              MockQuestion.topic == topic, MockQuestion.question_type == "MCQ")
                .order_by(MockQuestion.id).all())
        return rows[offset:offset + n]
    rows = (db.query(MockQuestion).filter(MockQuestion.owner_user_id == student.id, MockQuestion.source == SEED_SOURCE,
                                          MockQuestion.subject_code == code, MockQuestion.topic == topic)
            .order_by(MockQuestion.id).all())
    if not rows:
        for text, options, key, why in _ITEMS[(code, topic)]:
            db.add(MockQuestion(subject_code=code, kind="weakness", owner_user_id=student.id, chapter="", topic=topic,
                                paper="", question_type="MCQ", question_text=text,
                                options_json=json.dumps(dict(zip("ABCD", options))), correct_answer=key,
                                explanation=why, marks=1, difficulty=2, source=SEED_SOURCE))
        db.commit()
        return _questions(db, student, code, topic, n, offset)
    return [rows[(offset + i) % len(rows)] for i in range(n)]


def seed(db: Session, email: str, guardian_email: str = None, reset: bool = False, password: str = None,
         today: date = None) -> dict:
    """Seeds the demo student (and parent). Without reset, a student who already has subjects is left alone."""
    from app.services.mock_test_service import submit_mock_test
    from app.services.results_service import save_result
    check_demo_env()
    today = today or date.today()
    student = _user(db, email, STUDENT_NAME, "student", password)
    if reset:
        _clear(db, student)
    elif db.query(StudentSubject).filter(StudentSubject.user_id == student.id).count():
        return {"student_id": student.id, "seeded": False}

    for code, level, name, exam_in, grade, target in _SUBJECTS:
        db.add(StudentSubject(user_id=student.id, code=code, level=level, name=name,
                              exam_date=today + timedelta(days=exam_in), current_grade=grade, target_grade=target))
    for title, kind, code, due_in, done_ago in _TASKS:
        db.add(Task(user_id=student.id, title=title, kind=kind, subject_code=code, due_date=today + timedelta(days=due_in),
                    done=done_ago is not None, done_at=_at(today, done_ago) if done_ago is not None else None,
                    created_at=_at(today, max(27, (done_ago or 0) + 3))))
    for ago, code, minutes in _FOCUS:
        start = _at(today, ago, 16)
        db.add(FocusSession(user_id=student.id, subject_code=code, planned_minutes=minutes, minutes=minutes,
                            started_at=start, finished_at=start + timedelta(minutes=minutes)))
    for ago, file, marks, total in _PAPERS:
        code, sess, _, comp = file[:-4].split("_")
        db.add(PaperScore(user_id=student.id, subject_code=code, paper_file=file, component=comp, session=sess,
                          marks=marks, total=total, sat_on=today - timedelta(days=ago), source="logged"))
    db.commit()

    used = {}
    for ago, code, parts, hard in _ATTEMPTS:
        answers = {}
        for topic, n, right in parts:
            qs = _questions(db, student, code, topic, n, used.get((code, topic), 0))
            used[(code, topic)] = used.get((code, topic), 0) + n
            for i, q in enumerate(qs):
                wrong = next(letter for letter in "ABCD" if letter != q.correct_answer)
                answers[str(q.id)] = q.correct_answer if i < right else wrong
        result = submit_mock_test(MockSubmitRequest(subject_code=code, answers=answers, hard=hard), db)
        row = save_result(db, student.id, "mock_result", result.model_dump(exclude={"saved_result_id"}))
        row.created_at = _at(today, ago, 18)
        db.commit()

    guardian = None
    if guardian_email:
        guardian = _user(db, guardian_email, GUARDIAN_NAME, "guardian", None)
        db.add(GuardianLink(guardian_id=guardian.id, student_id=student.id))
        db.commit()
    return {"student_id": student.id, "guardian_id": guardian.id if guardian else None, "seeded": True}


def reset_now() -> None:
    """The hourly reset: the demo student and parent back to the seed, whatever visitors changed."""
    from app.core.database import SessionLocal
    db = SessionLocal()
    try:
        out = seed(db, os.getenv("DEMO_STUDENT_EMAIL"), os.getenv("DEMO_GUARDIAN_EMAIL") or None, reset=True)
        print(f"Demo reset: done (student {out['student_id']}).")
    except Exception as e:
        db.rollback()
        print(f"Demo reset failed: {e}")
    finally:
        db.close()


def hourly_reset_on() -> bool:
    return demo_on() and (os.getenv("DEMO_HOURLY_RESET") or "").strip().lower() == "on"


def seed_on_startup() -> None:
    """main.py's startup: on the demo environment, seed DEMO_STUDENT_EMAIL once (or afresh with DEMO_SEED_RESET=on)."""
    email = os.getenv("DEMO_STUDENT_EMAIL")
    if not email or os.getenv("ARROW_ENV") != "demo":
        return
    from app.core.database import SessionLocal
    db = SessionLocal()
    try:
        out = seed(db, email, os.getenv("DEMO_GUARDIAN_EMAIL") or None, reset=os.getenv("DEMO_SEED_RESET") == "on")
        print(f"Demo seed: {'written' if out['seeded'] else 'already there'} (student {out['student_id']}).")
    except NotDemo as e:
        print(f"Demo seed skipped: {e}")
    except Exception as e:   # never stop the app over demo data
        db.rollback()
        print(f"Demo seed failed: {e}")
    finally:
        db.close()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--email", required=True, help="the demo student's address (a real inbox you control)")
    ap.add_argument("--guardian-email", help="a fictional parent's address, linked to the student")
    ap.add_argument("--password", help="only when the account is new; otherwise use Forgot password")
    ap.add_argument("--reset", action="store_true", help="delete the student's study rows and write them again")
    args = ap.parse_args(argv)
    try:
        check_demo_env()
    except NotDemo as e:
        print(e, file=sys.stderr)
        return 2
    from app.core.database import SessionLocal
    from app.seed import seed_database
    seed_database()
    db = SessionLocal()
    try:
        print(seed(db, args.email, args.guardian_email, reset=args.reset, password=args.password))
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
