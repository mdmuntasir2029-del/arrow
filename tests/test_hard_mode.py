"""Hard Mode: harder questions (difficulty 2-3, filled up from 1 with a note), less time, and results marked hard."""
from app.data.mock_questions_physics_5054_measurement import QUESTIONS
from app.models import MockQuestion
from app.services import mock_test_service
from conftest import bearer

START = {"subject_code": "5054", "mode": "topical", "topic": "Measurement", "kind": "topical"}


def test_every_question_is_tagged():
    assert len(QUESTIONS) == 99
    assert all(q.get("difficulty") in (1, 2, 3) for q in QUESTIONS)
    assert sum(q["difficulty"] >= 2 for q in QUESTIONS) >= mock_test_service.HARD_MIN


def test_seed_carries_the_tags(client, db):
    rows = db.query(MockQuestion).filter(MockQuestion.kind == "topical", MockQuestion.subject_code == "5054").all()
    assert len(rows) == 99 and {r.difficulty for r in rows} == {1, 2, 3}


def test_hard_test_draws_harder_questions_with_less_time(client, make_user, db):
    _, token = make_user()
    h = bearer(token)
    hard = client.post("/api/mocktests/start", json={**START, "hard": True}, headers=h).json()
    ids = [q["id"] for q in hard["questions"]]
    levels = {r.id: r.difficulty for r in db.query(MockQuestion).filter(MockQuestion.id.in_(ids)).all()}
    assert hard["hard"] is True and hard["note"] is None
    assert 10 <= len(ids) <= 20 and all(levels[i] >= 2 for i in ids)
    assert hard["duration_seconds"] == max(300, hard["max_score"] * 60)
    assert all("correct_answer" not in q for q in hard["questions"])      # no answer key in a test
    normal = client.post("/api/mocktests/start", json=START, headers=h).json()
    assert normal["hard"] is False and len(normal["questions"]) == 99


def test_too_few_hard_questions_tops_up_and_says_so(db):
    rows = [MockQuestion(id=i, difficulty=3 if i <= 4 else 1, marks=1) for i in range(1, 30)]
    picked, note = mock_test_service._hard_pick(rows)
    assert len(picked) == 10 and sum(q.difficulty >= 2 for q in picked) == 4
    assert note == "Only 4 harder questions here so far, so 6 everyday ones fill the test."


def test_hard_results_are_recorded_and_reach_progress(client, make_user):
    _, token = make_user()
    h = bearer(token)
    test = client.post("/api/mocktests/start", json={**START, "hard": True}, headers=h).json()
    answers = {str(q["id"]): "A" for q in test["questions"]}
    done = client.post("/api/mocktests/submit", json={"subject_code": "5054", "answers": answers, "hard": True}, headers=h).json()
    assert done["hard"] is True
    practice = client.get("/api/progress", headers=h).json()["practice"]
    assert practice[-1]["hard"] is True


def test_hard_weak_topic_test_asks_for_harder_questions(client, make_user, monkeypatch):
    from app.services import llama_service
    _, token = make_user()
    h = bearer(token)
    deck = client.post("/api/mocktests/start", json=START, headers=h).json()["questions"][:8]
    client.post("/api/mocktests/submit", json={"subject_code": "5054", "answers": {str(q["id"]): "Z" for q in deck}}, headers=h)
    prompts = []

    def fake(system, user, max_tokens=0):
        prompts.append(user)
        return {"questions": [{"question_text": "Q?", "options": {"A": "1", "B": "2", "C": "3", "D": "4"},
                               "correct_answer": "A", "explanation": "Because."}]}
    monkeypatch.setattr(llama_service, "ask_json", fake)
    test = client.post("/api/mocktests/weakness-test", json={"subject_code": "5054", "hard": True}, headers=h).json()
    assert test["hard"] is True and "two or more steps" in prompts[0]
    assert test["duration_seconds"] == 300


def test_a_weak_topic_test_that_fails_everywhere_logs_one_error_with_the_cause(client, make_user, monkeypatch, caplog):
    import logging
    from app.services import llama_service
    _, token = make_user()
    h = bearer(token)
    deck = client.post("/api/mocktests/start", json=START, headers=h).json()["questions"][:8]
    client.post("/api/mocktests/submit", json={"subject_code": "5054", "answers": {str(q["id"]): "Z" for q in deck}}, headers=h)

    def retired(system, user, max_tokens=0):
        raise RuntimeError("model_not_found")
    monkeypatch.setattr(llama_service, "ask_json", retired)
    with caplog.at_level(logging.WARNING):
        res = client.post("/api/mocktests/weakness-test", json={"subject_code": "5054"}, headers=h)
    assert res.status_code == 400
    errors = [r for r in caplog.records if r.levelno == logging.ERROR]
    assert len(errors) == 1 and "model_not_found" in errors[0].getMessage()
