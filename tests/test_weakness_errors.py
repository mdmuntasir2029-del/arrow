"""A weak-topic test that fails for every topic logs one error naming the cause, so an outage is visible."""
import logging

from conftest import bearer

START = {"subject_code": "5054", "mode": "topical", "topic": "Measurement", "kind": "topical"}


def test_a_weak_topic_test_that_fails_everywhere_logs_one_error_with_the_cause(client, make_user, monkeypatch, caplog):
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
