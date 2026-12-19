"""Hackathon demo, sample accounts only (the GlenTech rules allow no real names, passwords or photos): one-click
sign-in to the sample student and parent, no sign-up, the sample accounts can't be changed, an hourly reset back to
the seed, and the chat assistant reading the student's own data."""
import pytest

from app import demo_seed, main
from app.models import Task, User
from conftest import bearer

STUDENT, PARENT = demo_seed.SAMPLE_STUDENT_EMAIL, demo_seed.SAMPLE_GUARDIAN_EMAIL


@pytest.fixture
def demo(db, monkeypatch):
    monkeypatch.setenv("ARROW_ENV", "demo")
    monkeypatch.delenv("RAILWAY_ENVIRONMENT_NAME", raising=False)
    monkeypatch.setenv("DEMO_STUDENT_EMAIL", STUDENT)
    monkeypatch.setenv("DEMO_GUARDIAN_EMAIL", PARENT)
    return demo_seed.seed(db, STUDENT, PARENT, reset=True)


def _sign_in(client, who):
    res = client.post("/api/auth/demo", json={"who": who})
    assert res.status_code == 200, res.text
    return res.json()


def test_one_click_signs_in_to_the_sample_student_and_parent(client, demo):
    s = _sign_in(client, "student")
    assert s["email"] == STUDENT and s["role"] == "student" and "sample student" in s["name"]
    assert client.get("/api/auth/me", headers=bearer(s["token"])).json()["email"] == STUDENT
    g = _sign_in(client, "guardian")
    assert g["email"] == PARENT and g["role"] == "guardian"
    students = client.get("/api/guardian/students", headers=bearer(g["token"])).json()
    assert demo["student_id"] in [x["student_id"] for x in (students.get("students") if isinstance(students, dict) else students)]
    assert client.post("/api/auth/demo", json={"who": "admin"}).status_code == 422


def test_no_one_click_sign_in_outside_the_demo(client, db, monkeypatch):
    monkeypatch.delenv("ARROW_ENV", raising=False)
    assert client.post("/api/auth/demo", json={"who": "student"}).status_code == 404
    monkeypatch.setenv("ARROW_ENV", "demo")
    monkeypatch.setenv("DEMO_STUDENT_EMAIL", STUDENT)
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_NAME", "production")
    assert client.post("/api/auth/demo", json={"who": "student"}).status_code == 404


def test_the_demo_has_no_sign_up_and_its_pages_say_so(client, demo, outbox):
    res = client.post("/api/auth/register", json={"name": "Real Name", "email": "real@example.com",
                                                  "password": "Passw0rd!long", "role": "student"})
    assert res.status_code == 403
    assert '<html data-demo="on"' in client.get("/sign-in").text


def test_the_sample_accounts_cant_be_changed(client, demo):
    tok = _sign_in(client, "student")["token"]
    assert client.put("/api/auth/profile", json={"name": "Someone Real"}, headers=bearer(tok)).status_code == 403
    assert client.request("DELETE", "/api/auth/account", json={"password": "x"}, headers=bearer(tok)).status_code == 403


def test_an_old_demo_address_moves_to_the_sample_one(db, demo):
    student = db.query(User).filter(User.email == STUDENT).one()
    student.email, student.city = "someone.real@gmail.com", "Dhaka"
    db.commit()
    out = demo_seed.seed(db, STUDENT, PARENT)
    db.refresh(student)
    assert out["student_id"] == student.id and student.email == STUDENT and student.city is None


def test_the_reset_puts_the_seed_back(client, db, demo):
    tok = _sign_in(client, "student")["token"]
    db.add(Task(user_id=demo["student_id"], title="Added by a visitor", kind="homework"))
    db.commit()
    demo_seed.reset_now()
    db.expire_all()
    titles = [t.title for t in db.query(Task).filter(Task.user_id == demo["student_id"]).all()]
    assert "Added by a visitor" not in titles and len(titles) == len(demo_seed._TASKS)
    g = _sign_in(client, "guardian")["token"]
    assert client.get(f"/api/guardian/students/{demo['student_id']}/progress", headers=bearer(g)).status_code == 200


def test_the_chat_reads_the_students_own_data(client, demo, monkeypatch):
    seen = {}

    def fake(message, history, **kw):
        seen.update(kw)
        return "ok"
    monkeypatch.setattr(main, "chat_with_llm", fake)
    tok = _sign_in(client, "student")["token"]
    assert client.post("/api/chat", json={"message": "What is my predicted grade?"}, headers=bearer(tok)).status_code == 200
    ctx = seen["student_context"]
    assert "estimated range B to A" in ctx and "not a Cambridge prediction" in ctx
    assert ctx.index("Pressure") < ctx.index("Measurement") and "Moments worksheet" in ctx
    g = _sign_in(client, "guardian")["token"]
    client.post("/api/chat", json={"message": "hi"}, headers=bearer(g))
    assert seen["student_context"] == ""


def test_the_chat_names_only_tools_this_build_shows():
    from app.services import chat_service
    assert "Subject Analytics" not in chat_service._LIVE_SYSTEM_PROMPT and "Advisor" not in chat_service._LIVE_SYSTEM_PROMPT
