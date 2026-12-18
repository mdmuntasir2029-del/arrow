"""The AI daily allowance (ai_quota_service): AI_DAILY_LIMIT uses per account, per feature, given back on failure.
Multiple-choice marking never uses it."""
import json

import pytest

from app import main
from app.models import MockQuestion
from app.services import ai_quota_service, llama_service
from conftest import bearer

CHECK_BODY = {"question_text": "What is the SI unit of force?", "correct_answer": "The newton",
              "student_answer": "Newton"}


@pytest.fixture
def fake_answer_check(monkeypatch):
    calls = []

    def check(*args):
        calls.append(args)
        return {"verdict": "Correct", "feedback": "Yes."}
    monkeypatch.setattr(main, "check_short_answer", check)
    return calls


def _check(client, token):
    return client.post("/api/notes/check-answer", json=CHECK_BODY, headers=bearer(token))


@pytest.fixture(autouse=True)
def limits_on(monkeypatch):
    """The hackathon branch switches the allowance off; these tests keep the mechanism itself covered."""
    monkeypatch.setattr(ai_quota_service, "AI_LIMITS_ON", True)


def test_ai_endpoints_need_an_account(client, fake_answer_check):
    assert client.post("/api/notes/check-answer", json=CHECK_BODY).status_code == 401
    assert fake_answer_check == []


def test_the_daily_allowance_is_enforced(client, make_user, fake_answer_check):
    _, token = make_user()
    limit = ai_quota_service.AI_DAILY_LIMIT
    for used in range(1, limit + 1):
        res = _check(client, token)
        assert res.status_code == 200
        assert res.headers["X-AI-Limit"] == str(limit)
        assert res.headers["X-AI-Remaining"] == str(limit - used)
        assert int(res.headers["X-AI-Reset"]) > 0

    res = _check(client, token)
    assert res.status_code == 429
    assert res.headers["X-AI-Remaining"] == "0"
    assert int(res.headers["Retry-After"]) > 0
    assert f"all {limit}" in res.json()["detail"]
    assert len(fake_answer_check) == limit  # the AI wasn't called for the refused request


def test_the_allowance_is_per_account_and_per_feature(client, make_user, fake_answer_check, monkeypatch):
    monkeypatch.setattr(main, "chat_with_llm", lambda *a, **k: "Hello.")
    _, first = make_user()
    _, second = make_user()
    for _ in range(ai_quota_service.AI_DAILY_LIMIT):
        _check(client, first)
    assert _check(client, first).status_code == 429
    assert _check(client, second).status_code == 200  # another account
    chat = client.post("/api/chat", json={"message": "Hi"}, headers=bearer(first))
    assert chat.status_code == 200  # another feature
    assert chat.headers["X-AI-Remaining"] == str(ai_quota_service.AI_DAILY_LIMIT - 1)


def test_a_failed_ai_call_gives_its_use_back(client, make_user, monkeypatch):
    def broken(*args):
        raise RuntimeError("the AI is down")
    monkeypatch.setattr(main, "check_short_answer", broken)
    _, token = make_user()
    assert _check(client, token).status_code == 500

    monkeypatch.setattr(main, "check_short_answer", lambda *a: {"verdict": "Correct", "feedback": "Yes."})
    res = _check(client, token)
    assert res.status_code == 200
    assert res.headers["X-AI-Remaining"] == str(ai_quota_service.AI_DAILY_LIMIT - 1)


def _questions(db, question_type):
    return (db.query(MockQuestion)
            .filter(MockQuestion.subject_code == "5054", MockQuestion.kind == "topical",
                    MockQuestion.question_type == question_type)
            .limit(3).all())


def test_multiple_choice_marking_does_not_use_the_allowance(client, make_user, db):
    user, token = make_user()
    questions = _questions(db, "MCQ")
    assert questions, "the seed should include Physics 5054 multiple-choice questions"
    answers = {str(q.id): q.correct_answer for q in questions}
    res = client.post("/api/mocktests/submit", json={"subject_code": "5054", "answers": answers},
                      headers=bearer(token))
    assert res.status_code == 200
    assert "X-AI-Limit" not in res.headers
    assert (user.id, "mock_marking") not in ai_quota_service._windows
    assert not any(r["marked_by_ai"] for r in res.json()["results"])   # no AI notice for code-marked answers


def test_written_answers_use_the_allowance(client, make_user, db, monkeypatch):
    user, token = make_user()
    question = MockQuestion(subject_code="5054", kind="topical", question_type="Structured", topic="Motion",
                            question_text="Define acceleration.", correct_answer="Rate of change of velocity.",
                            marks=2)
    db.add(question)
    db.commit()
    graded = {"results": [{"id": question.id, "marks_awarded": 2, "feedback": "Good."}]}
    monkeypatch.setattr(llama_service, "ask_json", lambda *a, **k: json.loads(json.dumps(graded)))
    try:
        res = client.post("/api/mocktests/submit",
                          json={"subject_code": "5054", "answers": {str(question.id): "Change in velocity per second"}},
                          headers=bearer(token))
        assert res.status_code == 200
        assert res.headers["X-AI-Remaining"] == str(ai_quota_service.AI_DAILY_LIMIT - 1)
        assert ai_quota_service._windows[(user.id, "mock_marking")][1] == 1
        assert res.json()["results"][0]["marked_by_ai"] is True   # the page shows the AI notice
    finally:
        db.delete(question)
        db.commit()
