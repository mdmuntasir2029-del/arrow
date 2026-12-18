"""Today's plan (planner_service): code ranks what to study, the AI only arranges it, and code checks the AI's
answer. Every AI call is mocked."""
import json
from datetime import date, datetime, timedelta, timezone

from app.models import FocusSession
from app.services import planner_service
from app.services.results_service import save_result
from conftest import bearer


def _today():
    return datetime.now(timezone.utc).date()


def _setup(client, h, *, exam_in=20, focus_on=None, db=None, user=None):
    """Physics with an exam soon, Maths with none, and three tasks: one overdue, one due tomorrow, one far off."""
    t = _today()
    client.post("/api/subjects/mine", json={"code": "5054", "exam_date": (t + timedelta(days=exam_in)).isoformat()},
                headers=h)
    client.post("/api/subjects/mine", json={"code": "4024"}, headers=h)
    ids = {}
    for name, days, kind in (("Overdue sheet", -2, "homework"), ("Forces test", 1, "test"), ("Far essay", 30, "homework")):
        ids[name] = client.post("/api/tasks", json={"title": name, "kind": kind, "subject_code": "5054",
                                                    "due_date": (t + timedelta(days=days)).isoformat()},
                                headers=h).json()["id"]
    if focus_on:
        now = datetime.now(timezone.utc)
        db.add(FocusSession(user_id=user.id, subject_code=focus_on, planned_minutes=25, minutes=25,
                            started_at=now - timedelta(hours=1), finished_at=now))
        db.commit()
    return ids


def _weak_history(db, user_id):
    """Six answers on Pressure at 2 out of 6: a weak topic by the 5-answer, under-70% rule."""
    results = [{"topic": "Pressure", "marks": 1, "marks_awarded": 1 if i < 2 else 0,
                "verdict": "Correct" if i < 2 else "Incorrect"} for i in range(6)]
    save_result(db, user_id, "mock_result", {"subject_code": "5054", "results": results})


def test_planner_needs_an_account(client):
    assert client.get("/api/planner/today").status_code == 401
    assert client.post("/api/planner/today", json={"minutes": 60}).status_code == 401


def test_ranking_puts_urgent_work_first_and_explains_it(client, make_user, db):
    user, token = make_user()
    h = bearer(token)
    ids = _setup(client, h, db=db, user=user, focus_on="5054")
    _weak_history(db, user.id)
    ranked = planner_service.gather_candidates(db, user.id, _today())
    by_id = {c["id"]: c for c in ranked}

    assert ranked[0]["id"] == f"t{ids['Overdue sheet']}"
    assert by_id[f"t{ids['Overdue sheet']}"]["reason"] == "2 days overdue"
    assert by_id[f"t{ids['Forces test']}"]["reason"] == "due tomorrow"
    assert f"t{ids['Far essay']}" not in by_id                     # outside the week
    assert by_id["s5054"]["reason"] == "exam in 20 days"            # studied this week, so not neglected
    assert by_id["s4024"]["reason"] == "no study time logged this week"
    weak = [c for c in ranked if c["kind"] == "weak"]
    assert weak and weak[0]["title"] == "Pressure" and weak[0]["reason"] == "33% over 6 answers"


def test_the_ai_arranges_and_code_checks(client, make_user, db, monkeypatch):
    user, token = make_user()
    h = bearer(token)
    ids = _setup(client, h)
    test_id = f"t{ids['Forces test']}"
    reply = json.dumps({"blocks": [
        {"id": test_id, "minutes": 40, "advice": "Go through the formulas first."},
        {"id": "t99999", "minutes": 20, "advice": "Not one of yours."},        # unknown: dropped
        {"id": test_id, "minutes": 10, "advice": "Again."},                    # repeated: dropped
        {"id": "s5054", "minutes": 50, "advice": "One timed section."},        # trimmed to the 20 left
    ]})
    monkeypatch.setattr(planner_service, "_ask_ai", lambda candidates, minutes: f"```json\n{reply}\n```")
    res = client.post("/api/planner/today", json={"minutes": 60, "day": _today().isoformat()}, headers=h)
    assert res.status_code == 200 and "X-AI-Remaining" not in res.headers   # no allowance on this branch
    plan = res.json()["plan"]
    assert plan["source"] == "ai" and plan["total_minutes"] == 60
    assert [(b["id"], b["minutes"]) for b in plan["blocks"]] == [(test_id, 40), ("s5054", 20)]
    assert plan["blocks"][0]["reason"] == "due tomorrow, no study time on this subject this week"
    assert plan["blocks"][0]["action"] == {"type": "task", "task_id": ids["Forces test"], "subject_code": "5054"}
    assert plan["blocks"][1]["action"]["type"] == "paper"

    # Saved: reading it back costs nothing, and a remake replaces it rather than adding a second plan.
    got = client.get(f"/api/planner/today?day={_today().isoformat()}", headers=h).json()["plan"]
    assert got["blocks"] == plan["blocks"]
    client.post("/api/planner/today", json={"minutes": 30, "day": _today().isoformat()}, headers=h)
    from app.models import SavedResult
    assert db.query(SavedResult).filter_by(user_id=user.id, kind="study_plan").count() == 1


def test_a_failed_ai_falls_back_to_the_ranking_and_gives_the_use_back(client, make_user, monkeypatch):
    _, token = make_user()
    h = bearer(token)
    _setup(client, h)
    for reply in (None, "Sorry, I can't help with that.", '{"blocks": [{"id": "nope", "minutes": 30}]}'):
        monkeypatch.setattr(planner_service, "_ask_ai", lambda c, m, r=reply: r)
        res = client.post("/api/planner/today", json={"minutes": 90}, headers=h)
        plan = res.json()["plan"]
        assert plan["source"] == "ranked" and plan["note"]
        assert plan["total_minutes"] == 90 and len(plan["blocks"]) >= 2
        assert all(b["advice"] for b in plan["blocks"])
    # Three fallbacks, three uses given back.
    monkeypatch.setattr(planner_service, "_ask_ai", lambda c, m: None)
    assert client.post("/api/planner/today", json={"minutes": 30}, headers=h).status_code == 200


def test_nothing_to_plan_skips_the_ai(client, make_user, monkeypatch):
    _, token = make_user()
    h = bearer(token)
    client.post("/api/subjects/mine", json={"code": "5054"}, headers=h)
    calls = []
    monkeypatch.setattr(planner_service, "_ask_ai", lambda c, m: calls.append(1))
    # A subject with no exam and no study time is still worth a revision block...
    assert client.post("/api/planner/today", json={"minutes": 30}, headers=h).json()["plan"]["blocks"]
    # ...but with no subjects at all there is nothing to rank.
    client.delete("/api/subjects/mine/5054", headers=h)
    calls.clear()
    plan = client.post("/api/planner/today", json={"minutes": 30}, headers=h).json()["plan"]
    assert plan["blocks"] == [] and plan["source"] == "none" and plan["note"] and not calls


def test_bad_budgets_and_days(client, make_user):
    _, token = make_user()
    h = bearer(token)
    assert client.post("/api/planner/today", json={"minutes": 45}, headers=h).status_code == 422
    assert planner_service.resolve_day("2001-01-01") == _today()
    assert planner_service.resolve_day("not a date") == _today()
    assert planner_service.resolve_day((_today() + timedelta(days=1)).isoformat()) == _today() + timedelta(days=1)


def test_one_students_plan_is_their_own(client, make_user, monkeypatch):
    monkeypatch.setattr(planner_service, "_ask_ai", lambda c, m: None)
    _, a = make_user()
    _, b = make_user()
    _setup(client, bearer(a))
    client.post("/api/planner/today", json={"minutes": 60}, headers=bearer(a))
    assert client.get("/api/planner/today", headers=bearer(b)).json()["plan"] is None
