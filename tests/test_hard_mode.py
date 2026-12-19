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

    def fake(system, user, max_tokens=0, **kw):
        if system == mock_test_service._WEAKNESS_CHECK_PROMPT:
            return {"checks": [{"index": 0, "answer": "A", "valid": True}]}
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

    def retired(system, user, max_tokens=0, **kw):
        raise RuntimeError("model_not_found")
    monkeypatch.setattr(llama_service, "ask_json", retired)
    with caplog.at_level(logging.WARNING):
        res = client.post("/api/mocktests/weakness-test", json={"subject_code": "5054"}, headers=h)
    assert res.status_code == 400
    errors = [r for r in caplog.records if r.levelno == logging.ERROR]
    assert len(errors) == 1 and "model_not_found" in errors[0].getMessage()


def _weak_user(client, make_user):
    _, token = make_user()
    h = bearer(token)
    deck = client.post("/api/mocktests/start", json=START, headers=h).json()["questions"][:8]
    client.post("/api/mocktests/submit", json={"subject_code": "5054", "answers": {str(q["id"]): "Z" for q in deck}}, headers=h)
    return h


def _q(text, key="A"):
    return {"question_text": text, "options": {"A": "1", "B": "2", "C": "3", "D": "4"}, "correct_answer": key,
            "explanation": "Because."}


def test_only_questions_the_independent_check_agrees_with_are_shown(client, make_user, monkeypatch):
    from app.services import llama_service
    h = _weak_user(client, make_user)
    calls = []

    def fake(system, user, max_tokens=0, reasoning_effort="low"):
        calls.append((system, reasoning_effort))
        if system == mock_test_service._WEAKNESS_CHECK_PROMPT:
            assert "Answer" not in user and "Because" not in user      # the checker never sees the key
            return {"checks": [{"index": 0, "answer": "A", "valid": True},     # agrees: kept
                               {"index": 1, "answer": "C", "valid": True},     # different answer: dropped
                               {"index": 2, "answer": "A", "valid": False, "problem": "no correct option"},
                               {"index": 3, "answer": "B", "valid": True}]}    # agrees with key B: kept
        assert "no angular acceleration" in user                            # the 5054 syllabus limits are sent
        return {"questions": [_q("Good one?"), _q("Wrong key?"), _q("Broken?"), _q("Also good?", "B")]}
    monkeypatch.setattr(llama_service, "ask_json", fake)
    test = client.post("/api/mocktests/weakness-test", json={"subject_code": "5054"}, headers=h).json()
    assert [q["question_text"] for q in test["questions"]] == ["Good one?", "Also good?"]
    assert all(effort == "medium" for _, effort in calls)


def test_too_few_survivors_means_one_more_round_and_never_a_failed_question(client, make_user, monkeypatch):
    from app.services import llama_service
    h = _weak_user(client, make_user)
    rounds = []

    def fake(system, user, max_tokens=0, reasoning_effort="low"):
        if system == mock_test_service._WEAKNESS_CHECK_PROMPT:
            return {"checks": [{"index": 0, "answer": "A", "valid": len(rounds) == 2}]}
        rounds.append(1)
        return {"questions": [_q(f"Round {len(rounds)}?")]}
    monkeypatch.setattr(llama_service, "ask_json", fake)
    test = client.post("/api/mocktests/weakness-test", json={"subject_code": "5054"}, headers=h).json()
    assert len(rounds) == 2
    assert [q["question_text"] for q in test["questions"]] == ["Round 2?"]


def test_the_right_letter_varies_and_marking_follows_the_shuffle(client, make_user, monkeypatch):
    # The writer put every right answer at A; after the shuffle the letters vary, the key still points at the
    # option text the checker agreed with, and answering by those letters scores full marks.
    from app.services import llama_service
    h = _weak_user(client, make_user)

    def fake(system, user, max_tokens=0, reasoning_effort="low"):
        if system == mock_test_service._WEAKNESS_CHECK_PROMPT:
            return {"checks": [{"index": i, "answer": "A", "valid": True} for i in range(4)]}
        return {"questions": [{"question_text": f"Q{n} {user[-40:]}?", "options": {"A": "right", "B": "w1", "C": "w2",
                                                                              "D": "w3"},
                               "correct_answer": "A", "explanation": "Option A is right."} for n in range(4)]}
    monkeypatch.setattr(llama_service, "ask_json", fake)
    letters = set()
    for _ in range(3):
        test = client.post("/api/mocktests/weakness-test", json={"subject_code": "5054"}, headers=h).json()
        answers = {}
        for q in test["questions"]:
            right = next(k for k, v in q["options"].items() if v == "right")
            letters.add(right)
            answers[str(q["id"])] = right
        marked = client.post("/api/mocktests/submit", json={"subject_code": "5054", "answers": answers}, headers=h).json()
        assert marked["score"] == marked["max_score"] == len(test["questions"])
    assert len(letters) > 1
