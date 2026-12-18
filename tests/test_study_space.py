"""The study space (hackathon-works): My Subjects, My Work, Focus Mode and paper scores. Each is one student's own:
nobody else can read or change it."""
from datetime import datetime, timedelta, timezone

from app.models import FocusSession
from conftest import bearer


def test_everything_needs_an_account(client):
    for method, path in (("GET", "/api/subjects/mine"), ("POST", "/api/subjects/mine"), ("GET", "/api/tasks"),
                         ("POST", "/api/tasks"), ("POST", "/api/focus"), ("GET", "/api/focus"),
                         ("GET", "/api/paper-scores"), ("POST", "/api/paper-scores")):
        assert client.request(method, path, json={}).status_code == 401, path


def test_the_catalog_is_the_cambridge_list(client):
    subjects = client.get("/api/subjects/catalog").json()
    assert len(subjects) == 106
    assert {"code": "5054", "name": "Physics", "level": "O"} in subjects


def test_adding_and_editing_my_subjects(client, make_user):
    _, token = make_user()
    h = bearer(token)
    res = client.post("/api/subjects/mine", json={"code": "5054", "exam_date": "2027-05-10", "current_grade": "B"},
                      headers=h)
    assert res.status_code == 201
    assert res.json()["name"] == "Physics" and res.json()["level"] == "O"
    assert client.post("/api/subjects/mine", json={"code": "5054"}, headers=h).status_code == 409
    assert client.post("/api/subjects/mine", json={"code": "9999"}, headers=h).status_code == 422
    assert client.post("/api/subjects/mine", json={"code": "4024", "current_grade": "F"}, headers=h).status_code == 422

    res = client.patch("/api/subjects/mine/5054", json={"current_grade": "A*", "exam_date": None}, headers=h)
    assert res.json()["current_grade"] == "A*" and res.json()["exam_date"] is None
    assert client.delete("/api/subjects/mine/5054", headers=h).status_code == 200
    assert client.get("/api/subjects/mine", headers=h).json() == []


def test_tasks_sort_by_due_date_and_tick_off(client, make_user):
    _, token = make_user()
    h = bearer(token)
    later = client.post("/api/tasks", json={"title": "Essay", "due_date": "2027-03-01"}, headers=h).json()
    soon = client.post("/api/tasks", json={"title": "Worksheet", "kind": "test", "due_date": "2027-01-05"},
                       headers=h).json()
    client.post("/api/tasks", json={"title": "Someday"}, headers=h)
    assert [t["title"] for t in client.get("/api/tasks", headers=h).json()] == ["Worksheet", "Essay", "Someday"]
    assert client.post("/api/tasks", json={"title": "   "}, headers=h).status_code == 422
    assert client.post("/api/tasks", json={"title": "x", "kind": "party"}, headers=h).status_code == 422

    done = client.patch(f"/api/tasks/{soon['id']}", json={"done": True}, headers=h).json()
    assert done["done"] and done["done_at"]
    assert [t["title"] for t in client.get("/api/tasks", headers=h).json()] == ["Essay", "Someday"]
    assert len(client.get("/api/tasks?include_done=true", headers=h).json()) == 3
    assert client.delete(f"/api/tasks/{later['id']}", headers=h).status_code == 200


def test_nobody_else_can_touch_my_things(client, make_user):
    _, mine = make_user()
    _, theirs = make_user()
    me, them = bearer(mine), bearer(theirs)
    client.post("/api/subjects/mine", json={"code": "5054"}, headers=me)
    task = client.post("/api/tasks", json={"title": "Mine"}, headers=me).json()
    score = client.post("/api/paper-scores", json={"paper_file": "5054_s23_qp_12.pdf", "marks": 30, "total": 40},
                        headers=me).json()
    focus = client.post("/api/focus", json={}, headers=me).json()

    assert client.get("/api/subjects/mine", headers=them).json() == []
    assert client.get("/api/tasks?include_done=true", headers=them).json() == []
    assert client.get("/api/paper-scores", headers=them).json() == []
    assert client.get("/api/focus", headers=them).json()["sessions"] == []
    assert client.patch("/api/subjects/mine/5054", json={"current_grade": "U"}, headers=them).status_code == 404
    assert client.patch(f"/api/tasks/{task['id']}", json={"done": True}, headers=them).status_code == 404
    assert client.delete(f"/api/tasks/{task['id']}", headers=them).status_code == 404
    assert client.delete(f"/api/paper-scores/{score['id']}", headers=them).status_code == 404
    assert client.post(f"/api/focus/{focus['id']}/finish", json={"minutes": 5}, headers=them).status_code == 404
    assert client.post("/api/focus", json={"task_id": task["id"]}, headers=them).status_code == 404
    assert len(client.get("/api/tasks", headers=me).json()) == 1


def test_focus_minutes_never_exceed_the_time_that_passed(client, make_user, db):
    _, token = make_user()
    h = bearer(token)
    focus = client.post("/api/focus", json={"planned_minutes": 25}, headers=h).json()
    # Claiming 25 minutes straight away counts as 0, and a sitting under a minute isn't logged at all.
    first = client.post(f"/api/focus/{focus['id']}/finish", json={"minutes": 25}, headers=h).json()
    assert first["minutes"] == 0 and first["logged"] is False
    assert client.post(f"/api/focus/{focus['id']}/finish", json={"minutes": 25}, headers=h).status_code == 404

    second = client.post("/api/focus", json={}, headers=h).json()
    row = db.get(FocusSession, second["id"])
    row.started_at = datetime.now(timezone.utc) - timedelta(minutes=30)
    db.commit()
    done = client.post(f"/api/focus/{second['id']}/finish", json={"minutes": 25}, headers=h).json()
    assert done["minutes"] == 25 and done["logged"] is True
    assert client.post(f"/api/focus/{second['id']}/finish", json={"minutes": 25}, headers=h).status_code == 409
    summary = client.get("/api/focus", headers=h).json()
    assert summary["total_minutes"] == 25 and summary["finished"] == 1 and len(summary["sessions"]) == 1


def test_paper_scores_take_only_question_paper_files(client, make_user):
    _, token = make_user()
    h = bearer(token)
    res = client.post("/api/paper-scores", json={"paper_file": "5054_s23_qp_12.pdf", "marks": 30, "total": 40},
                      headers=h)
    assert res.status_code == 201
    assert res.json()["component"] == "12" and res.json()["session"] == "s23" and res.json()["percent"] == 75.0
    for bad in ({"paper_file": "5054_s23_ms_12.pdf", "marks": 1, "total": 40},
                {"paper_file": "9999_s23_qp_12.pdf", "marks": 1, "total": 40},
                {"paper_file": "5054_s23_qp_12.pdf", "marks": 41, "total": 40}):
        assert client.post("/api/paper-scores", json=bad, headers=h).status_code == 422, bad
    assert len(client.get("/api/paper-scores?subject=5054", headers=h).json()) == 1
    assert client.get("/api/paper-scores?subject=4024", headers=h).json() == []


def test_focus_page_is_served(client):
    r = client.get("/focus")
    assert r.status_code == 200 and "<title>Focus Mode" in r.text and 'id="tab-focus"' in r.text


def test_no_ai_allowance_on_the_hackathon_branch(client, make_user, monkeypatch):
    import app.main as main
    from app.services import ai_quota_service
    assert ai_quota_service.AI_LIMITS_ON is False
    monkeypatch.setattr(main, "chat_with_llm", lambda *a, **k: "Hello.")
    _, token = make_user()
    for _ in range(ai_quota_service.AI_DAILY_LIMIT + 2):
        res = client.post("/api/chat", json={"message": "Hi"}, headers=bearer(token))
        assert res.status_code == 200 and "X-AI-Remaining" not in res.headers
    assert client.post("/api/chat", json={"message": "Hi"}).status_code == 401   # still needs an account
