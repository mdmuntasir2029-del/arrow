"""The hackathon demo seed (app/demo_seed.py): refuses anywhere but a demo environment, tells the story Part 2 of
the fit-gap doc asks for, and resets only its own student's rows."""
from datetime import date

import pytest

from app import demo_seed
from app.models import FocusSession, GuardianLink, PaperScore, SavedResult, StudentSubject, Task, User
from app.services.auth_service import create_token
from app.services.mock_test_service import get_performance_summary
from conftest import bearer

EMAIL = "ayaan.demo@example.com"


@pytest.fixture
def demo_env(monkeypatch):
    monkeypatch.setenv("ARROW_ENV", "demo")
    monkeypatch.delenv("RAILWAY_ENVIRONMENT_NAME", raising=False)


def test_refuses_outside_a_demo_environment(db, monkeypatch):
    monkeypatch.delenv("ARROW_ENV", raising=False)
    with pytest.raises(demo_seed.NotDemo):
        demo_seed.seed(db, EMAIL)
    monkeypatch.setenv("ARROW_ENV", "demo")
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_NAME", "production")
    with pytest.raises(demo_seed.NotDemo):
        demo_seed.seed(db, EMAIL)
    assert demo_seed.main(["--email", EMAIL]) == 2
    assert db.query(User).filter(User.email == EMAIL).first() is None


def test_the_demo_story(client, db, demo_env):
    out = demo_seed.seed(db, EMAIL, "parent.demo@example.com", reset=True)
    uid = out["student_id"]
    student = db.get(User, uid)
    assert student.name == "Ayaan Karim (sample student)" and student.city is None and student.country is None and student.email_verified
    assert db.query(StudentSubject).filter(StudentSubject.user_id == uid).count() == 3
    tasks = db.query(Task).filter(Task.user_id == uid).all()
    today = date.today()
    assert len(tasks) == 12 and sum(t.done for t in tasks) == 4
    assert sum((not t.done) and t.due_date < today for t in tasks) == 2
    assert 15 <= db.query(FocusSession).filter(FocusSession.user_id == uid).count() <= 20
    assert db.query(GuardianLink).filter(GuardianLink.student_id == uid).count() == 1

    weak = {t.topic: t for t in get_performance_summary(db, uid).topics}
    for topic in ("Moments", "Pressure", "Mole calculations"):
        assert weak[topic].attempts >= 5 and weak[topic].accuracy_pct < 70
    for topic in ("Measurement", "Algebra"):
        assert weak[topic].accuracy_pct >= 80

    progress = client.get("/api/progress", headers=bearer(create_token(uid))).json()
    physics = next(t for t in progress["tracker"] if t["code"] == "5054")
    grades = [p["grade"] for p in progress["papers"] if p["subject_code"] == "5054"]
    assert grades[0] == "C" and grades[-1] == "B"
    assert physics["predicted"]["ready"]
    assert any(p["hard"] for p in progress["practice"])


def test_seeds_once_and_resets_only_its_student(db, demo_env, make_user):
    other, _ = make_user()
    first = demo_seed.seed(db, EMAIL, reset=True)
    assert demo_seed.seed(db, EMAIL)["seeded"] is False          # already there: left alone
    again = demo_seed.seed(db, EMAIL, reset=True)
    assert again["seeded"] and again["student_id"] == first["student_id"]
    uid = first["student_id"]
    assert db.query(StudentSubject).filter(StudentSubject.user_id == uid).count() == 3
    assert db.query(PaperScore).filter(PaperScore.user_id == uid).count() == len(demo_seed._PAPERS)
    assert db.query(SavedResult).filter(SavedResult.user_id == uid, SavedResult.kind == "mock_result").count() == len(demo_seed._ATTEMPTS)
    assert db.get(User, other.id) is not None
